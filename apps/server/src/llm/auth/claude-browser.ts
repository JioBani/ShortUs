import { spawn } from 'node:child_process';
import { accessSync, constants, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, isAbsolute, join } from 'node:path';
import { killTree, resolveCli } from '../providers/cli-llm-provider';
import type { CliProfile } from './cli-profile';
import { ConnectFailure } from './codex-device';

function executable(path: string) {
  try { accessSync(path, constants.X_OK); return true; } catch { return false; }
}

export function wslBrowserAvailable(env: NodeJS.ProcessEnv) {
  try {
    if (!readFileSync('/proc/sys/fs/binfmt_misc/WSLInterop', 'utf8').startsWith('enabled')) return false;
  } catch {
    return false;
  }
  return Boolean(env.BROWSER && executable(env.BROWSER)) && (env.PATH ?? '').split(delimiter)
    .some(directory => isAbsolute(directory) && executable(join(directory, 'rundll32.exe')));
}

export async function claudeBrowserLogin(profile: CliProfile, id: string, signal: AbortSignal, waiting: () => void) {
  signal.throwIfAborted();
  const env = profile.environment('login', id);
  if (!wslBrowserAvailable(env)) {
    throw new ConnectFailure('browser_unavailable');
  }
  const cli = resolveCli('claude');
  if (!cli) throw new ConnectFailure('process_error');

  const cwd = await mkdtemp(join(tmpdir(), 'shortus-browser-login-'));
  try {
    signal.throwIfAborted();
    const child = spawn(cli.executable, [...cli.prefix, 'auth', 'login', '--claudeai'], {
      cwd, env, shell: false, detached: true,
      stdio: ['pipe', 'ignore', 'ignore'],
    });
    let termination: Promise<void> | undefined;
    const abort = () => {
      if (child.pid && child.exitCode === null && child.signalCode === null) termination ??= killTree(child.pid);
    };
    child.stdin.on('error', () => {});
    child.on('error', () => {});
    child.once('spawn', () => { if (!signal.aborted) waiting(); });
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    try {
      const code = await new Promise<number | null>(resolve => child.once('close', resolve));
      await termination;
      signal.throwIfAborted();
      if (code !== 0) throw new ConnectFailure('process_error');
    } finally {
      signal.removeEventListener('abort', abort);
    }
  } finally {
    await rm(cwd, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
}
