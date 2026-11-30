import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { killTree, resolveCli } from '../providers/cli-llm-provider';
import type { CliProfile } from './cli-profile';

export class ConnectFailure extends Error {
  constructor(readonly code: 'device_code_disabled' | 'rejected' | 'login_not_saved' | 'process_error') {
    super(code);
  }
}

function failure(error: unknown) {
  const message = typeof error === 'string' ? error : '';
  if (/device.{0,50}(enable|disabled|not permitted)|enable.{0,50}device/i.test(message)) {
    return new ConnectFailure('device_code_disabled');
  }
  if (/denied|rejected|declined/i.test(message)) return new ConnectFailure('rejected');
  return new ConnectFailure('process_error');
}

export async function codexDeviceLogin(
  profile: CliProfile, id: string, signal: AbortSignal,
  publish: (fields: { verification_url: string; user_code: string }) => void,
) {
  signal.throwIfAborted();
  const cli = resolveCli('codex');
  if (!cli) throw new ConnectFailure('process_error');
  const cwd = await mkdtemp(join(tmpdir(), 'shortus-login-'));
  let child: ReturnType<typeof spawn> | undefined;
  let exited: Promise<void> | undefined;
  let loginId: string | undefined;
  let cancelRpc: (() => Promise<unknown>) | undefined;
  try {
    signal.throwIfAborted();
    const running = spawn(cli.executable, [...cli.prefix,
      '-c', 'cli_auth_credentials_store="file"', '-c', 'mcp_servers={}', 'app-server',
    ], {
      cwd, env: profile.environment('login', id), shell: false, windowsHide: true, detached: process.platform !== 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    child = running;
    const requests = new Map<number, { resolve(value: unknown): void; reject(error: unknown): void }>();
    const completions = new Map<string, Record<string, unknown>>();
    let wake: (() => void) | undefined;
    let closed = false;
    let sequence = 0;
    const closedError = new ConnectFailure('process_error');
    const rejectRequests = () => {
      closed = true;
      for (const waiter of requests.values()) waiter.reject(closedError);
      requests.clear();
      wake?.();
    };
    exited = new Promise<void>(done => running.once('close', () => { rejectRequests(); done(); }));
    running.once('error', rejectRequests);
    running.stdin.on('error', rejectRequests);
    running.stderr.resume();
    createInterface({ input: running.stdout }).on('line', line => {
      let packet: { id?: number; method?: string; params?: Record<string, unknown>; result?: unknown; error?: { message?: unknown } };
      try { packet = JSON.parse(line); } catch { return; }
      if (!packet || typeof packet !== 'object') return;
      if (typeof packet.id === 'number') {
        const waiter = requests.get(packet.id);
        requests.delete(packet.id);
        if (packet.error) waiter?.reject(failure(packet.error.message));
        else waiter?.resolve(packet.result);
      } else if (packet.method === 'account/login/completed' && typeof packet.params?.loginId === 'string') {
        completions.set(packet.params.loginId, packet.params);
        wake?.();
      }
    });
    const send = (value: object) => running.stdin.write(JSON.stringify(value) + '\n');
    const request = (method: string, params: object) => new Promise<unknown>((resolve, reject) => {
      if (closed) { reject(closedError); return; }
      const rpcId = ++sequence;
      requests.set(rpcId, { resolve, reject });
      send({ id: rpcId, method, params });
    });
    const aborted = new Promise<never>((_, reject) => {
      if (signal.aborted) reject(signal.reason);
      else signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
    const call = (method: string, params: object) => Promise.race([request(method, params), aborted]);
    await call('initialize', { clientInfo: { name: 'shortus-judge', title: 'ShortUs Judge', version: '0.1.0' } });
    send({ method: 'initialized' });
    const result = await call('account/login/start', { type: 'chatgptDeviceCode' }) as Record<string, unknown> | null;
    if (typeof result?.loginId !== 'string' || typeof result.verificationUrl !== 'string' || typeof result.userCode !== 'string') {
      throw closedError;
    }
    loginId = result.loginId;
    cancelRpc = () => request('account/login/cancel', { loginId });
    let verification: URL;
    try { verification = new URL(result.verificationUrl); } catch { throw closedError; }
    if (verification.protocol !== 'https:' || verification.username || verification.password || !result.userCode) throw closedError;
    signal.throwIfAborted();
    publish({ verification_url: result.verificationUrl, user_code: result.userCode });
    while (!completions.has(loginId)) {
      if (closed) throw closedError;
      await Promise.race([new Promise<void>(resolve => { wake = resolve; }), aborted]);
    }
    const completed = completions.get(loginId)!;
    if (completed.success !== true) throw failure(completed.error);
  } finally {
    if (child?.pid) {
      if (signal.aborted && cancelRpc) await Promise.race([cancelRpc().catch(() => {}), delay(400)]);
      if (child.exitCode === null && child.signalCode === null) await killTree(child.pid);
    }
    await exited;
    await rm(cwd, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
}
