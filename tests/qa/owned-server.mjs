import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import { connect } from 'node:net';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { api, check, configuredKey, output } from './e2e-support.mjs';

const exec = promisify(execFile);
const workspace = process.env.QA_SERVER_CHECKOUT ?? fileURLToPath(new URL('../../', import.meta.url));
const main = resolve(workspace, 'apps/server/dist/main.js');
const log = process.env.QA_SERVER_LOG ?? fileURLToPath(new URL('owned-server.log', output));
const shortusDouble = fileURLToPath(new URL('./doubles/shortus.cjs', import.meta.url));
const controlled = fileURLToPath(new URL('./controlled-server.mjs', import.meta.url));

export async function startOwnedServer({ graceful = false } = {}) {
  check(['win32', 'linux'].includes(process.platform), '재시작 시험에서 쓰는 프로세스 조회를 지원하지 않는 환경');
  check(process.env.QA_OWNED_SERVER === '1', '격리 서버 실행 확인 환경 변수가 없음');
  const port = new URL(api).port;
  check(port && !['4310', '4311'].includes(port),
    '기존 서비스 포트와 분리된 QA API 주소가 필요함');
  check(process.env.DB_PORT && process.env.DB_PORT !== '55432', '격리된 QA PostgreSQL 포트가 필요함');
  const occupied = await new Promise(resolve => {
    const socket = connect(Number(port), '127.0.0.1');
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
  });
  check(!occupied, '격리 QA API 포트가 이미 사용 중');
  const sink = createWriteStream(log, { flags: 'a' });
  const key = await configuredKey();
  const doubleMode = process.env.QA_SHORTUS_MODE;
  const script = graceful ? controlled : main;
  const args = doubleMode ? ['--require', shortusDouble, script] : [script];
  const child = spawn(process.execPath, args, {
    cwd: workspace,
    env: {
      ...process.env,
      ...(doubleMode ? { SHORTUS_API_KEY: 'qa-fixture-key' } : {}),
      SERVER_PORT: port, APP_PROFILE: process.env.QA_SERVER_PROFILE ?? 'dev',
    },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe', ...(graceful ? ['ipc'] : [])],
  });
  for (const stream of [child.stdout, child.stderr]) {
    createInterface({ input: stream, crlfDelay: Infinity }).on('line', line => {
      sink.write((key ? line.replaceAll(key, '[QA REDACTED SHORTUS KEY]') : line) + '\n');
    });
  }
  child.on('close', () => sink.end());
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline && child.exitCode === null) {
    const response = await fetch(`${api}/health/integrations`).catch(() => null);
    if (response?.ok) return child;
    await delay(250);
  }
  await stopOwnedServer(child);
  throw new Error('격리된 QA 서버가 시작되지 않음');
}

export async function stopOwnedServer(child) {
  if (child && child.exitCode === null && child.signalCode === null) {
    const exited = once(child, 'exit');
    child.kill('SIGKILL');
    await exited;
  }
}

export async function closeOwnedServer(child) {
  check(child?.connected, '정상 종료 제어 채널을 찾을 수 없음');
  const exit = once(child, 'exit');
  child.send('qa-close');
  const result = await Promise.race([exit, delay(20_000, null, { ref: false })]);
  check(result?.[0] === 0, '앱이 정상 종료되지 않음');
}

async function snapshot() {
  if (process.platform === 'linux') {
    const { stdout } = await exec('ps', ['-eo', 'pid=,ppid=,stat=,lstart=,comm='],
      { maxBuffer: 1_048_576, env: {...process.env, LC_ALL: 'C'} });
    return stdout.split('\n').filter(Boolean).map(line => {
      const [, pid, parentPid, state, start, name] =
        line.match(/^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.{24})\s+(.+)$/u) ?? [];
      check(pid && parentPid && state && start && name, '실행 중인 QA 프로세스의 조회 결과를 해석할 수 없음');
      return { ProcessId:Number(pid), ParentProcessId:Number(parentPid), Name:name, CreationDate:start, state };
    }).filter(process => !process.state.startsWith('Z'));
  }
  const { stdout } = await exec('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-Command',
    'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CreationDate | ConvertTo-Json -Compress',
  ], { windowsHide: true, maxBuffer: 1_048_576 });
  return JSON.parse(stdout);
}

export async function descendants(pid) {
  const rows = await snapshot();
  const seen = new Set([pid]);
  const children = [];
  for (;;) {
    const current = rows.filter(row => seen.has(row.ParentProcessId) && !seen.has(row.ProcessId));
    if (!current.length) return children;
    current.forEach(row => seen.add(row.ProcessId));
    children.push(...current);
  }
}

export async function cleanupOrphans(children) {
  const current = await snapshot();
  const survivors = children.filter(child => current.some(row =>
    row.ProcessId === child.ProcessId && row.CreationDate === child.CreationDate));
  for (const child of [...survivors].reverse()) {
    try { process.kill(child.ProcessId, 'SIGKILL'); } catch {}
  }
  return survivors.map(child => ({ pid: child.ProcessId, name: child.Name }));
}
