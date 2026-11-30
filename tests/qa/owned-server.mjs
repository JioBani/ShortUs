import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import { connect } from 'node:net';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { api, check, output, web } from './e2e-support.mjs';

const exec = promisify(execFile);
const workspace = fileURLToPath(new URL('../../', import.meta.url));
const main = fileURLToPath(new URL('../../apps/server/dist/main.js', import.meta.url));
const log = fileURLToPath(new URL('owned-server.log', output));

export async function startOwnedServer() {
  check(process.platform === 'win32', '강제 재시작 시나리오의 프로세스 검증은 Windows 전용');
  check(process.env.QA_OWNED_SERVER === '1', '격리 서버 실행 확인 환경 변수가 없음');
  const port = new URL(api).port;
  check(port && !['4310', '4311'].includes(port) && new URL(web).port !== port,
    '기존 서비스 포트와 분리된 QA API 주소가 필요함');
  check(process.env.DB_PORT && process.env.DB_PORT !== '55432', '격리된 QA PostgreSQL 포트가 필요함');
  const occupied = await new Promise(resolve => {
    const socket = connect(Number(port), '127.0.0.1');
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
  });
  check(!occupied, '격리 QA API 포트가 이미 사용 중');
  const sink = createWriteStream(log, { flags: 'a' });
  const child = spawn(process.execPath, [main], {
    cwd: workspace,
    env: { ...process.env, SERVER_PORT: port, APP_PROFILE: 'dev' },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.pipe(sink, { end: false });
  child.stderr.pipe(sink, { end: false });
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

async function snapshot() {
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
