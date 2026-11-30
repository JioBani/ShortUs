import { createApp } from './app';
import { join } from 'node:path';
import { loadEnvironment, projectDirectory, readPort } from './config';

async function main() {
  const { checkHost } = require(join(projectDirectory, 'tools/check-host.cjs')) as {
    checkHost(): { error?: string; warning?: string };
  };
  const { error, warning } = checkHost();
  if (error) {
    console.error(error);
    process.exitCode = 1;
    return;
  }
  if (warning) console.warn(warning);
  loadEnvironment();
  const port = readPort('SERVER_PORT', 4310);
  const app = await createApp();
  try {
    await app.listen(port, '127.0.0.1');
    app.enableShutdownHooks();
  } catch (error) {
    await app.close();
    throw error;
  }
}

void main().catch((error: unknown) => {
  const code = (error as { code?: string })?.code;
  console.error('판정 서버를 시작할 수 없습니다. PostgreSQL, 포트, 정책 설정을 확인하세요.',
    typeof code === 'string' && /^[A-Z0-9_]+$/.test(code) ? code : '');
  process.exitCode = 1;
});
