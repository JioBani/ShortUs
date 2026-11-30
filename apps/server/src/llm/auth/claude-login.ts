import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadEnvironment } from '../../config';
import { killTree, resolveCli } from '../providers/cli-llm-provider';
import { CliProfile, ProfileStore } from './cli-profile';

async function main() {
  loadEnvironment();
  if (process.env.LLM_PROFILE === 'system') throw new Error('앱 전용 연결 모드에서 실행하세요.');
  const profile = new CliProfile('claude', 'app', new ProfileStore());
  const pending = profile.pending();
  const expiry = Date.parse(pending?.expires_at ?? '');
  if (!pending || expiry <= Date.now()) throw new Error('대시보드에서 연결을 먼저 시작하세요.');
  const cli = resolveCli('claude');
  if (!cli) throw new Error('먼저 npm run setup:claude를 실행하세요.');

  const cwd = await mkdtemp(join(tmpdir(), 'shortus-terminal-login-'));
  try {
    const child = spawn(cli.executable, [...cli.prefix, 'auth', 'login', '--claudeai'], {
      cwd, env: profile.environment('login', pending.id), stdio: 'inherit', shell: false,
      detached: process.platform !== 'win32',
    });
    let ending: Promise<void> | undefined;
    const stop = () => {
      if (child.pid && child.exitCode === null && child.signalCode === null) ending ??= killTree(child.pid);
    };
    let failures = 0;
    const monitor = setInterval(() => {
      try {
        if (profile.current() === pending.id) { clearInterval(monitor); return; }
        if (profile.pending()?.id !== pending.id || Date.now() >= expiry) stop();
        failures = 0;
      } catch {
        if (++failures >= 3 || Date.now() >= expiry) stop();
      }
    }, 1000);
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    try {
      const code = await new Promise<number | null>((resolveCode, reject) => {
        child.once('error', reject);
        child.once('close', resolveCode);
      });
      await ending;
      process.exitCode = code ?? 1;
    } finally {
      process.removeListener('SIGINT', stop);
      process.removeListener('SIGTERM', stop);
      clearInterval(monitor);
    }
  } finally {
    await rm(cwd, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error && /^(대시보드|먼저|앱 전용)/.test(error.message)
    ? error.message : 'Claude Code 연결 명령을 실행할 수 없습니다.';
  console.error(message);
  process.exitCode = 1;
});
