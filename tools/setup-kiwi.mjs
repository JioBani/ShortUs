import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { execFileSync } from 'node:child_process';

const resources = fileURLToPath(new URL('../apps/server/resources/', import.meta.url));
const { url, sha256, files } = JSON.parse(readFileSync(join(resources, 'kiwi-model.json'), 'utf8'));
const directory = join(resources, 'kiwi-model');
const complete = () => files.every(file => existsSync(join(directory, file)));

async function install() {
  if (complete()) return;
  const temporary = await mkdtemp(join(resources, '.kiwi-'));
  try {
    const archive = join(temporary, 'model.tgz');
    const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok || !response.body) throw new Error(`다운로드 응답 HTTP ${response.status}`);
    await pipeline(response.body, createWriteStream(archive));
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(archive)) hash.update(chunk);
    if (hash.digest('hex') !== sha256) throw new Error('다운로드 파일의 SHA-256이 다릅니다.');

    const unpacked = join(temporary, 'model');
    await mkdir(unpacked);
    execFileSync('tar', ['-xzf', archive, '--strip-components', '3', '-C', unpacked]);
    if (!files.every(file => existsSync(join(unpacked, file)))) throw new Error('다운로드에 필요한 모델 파일이 없습니다.');
    await mkdir(directory, { recursive: true });
    for (const file of files) await rename(join(unpacked, file), join(directory, file));
    console.log('Kiwi 0.25.0 CoNg 기본 모델을 설치했습니다.');
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

try {
  await install();
} catch (error) {
  console.warn(`형태소 자원을 설치하지 못했습니다. ${error.message}`);
  console.warn('다시 설치하려면 npm run setup:kiwi 를 실행하세요.');
  if (!process.argv.includes('--optional')) process.exitCode = 1;
}
