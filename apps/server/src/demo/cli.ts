import 'reflect-metadata';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadEnvironment, projectDirectory } from '../config';
import { makeDatabase } from '../db/database';
import { DemoRepository } from './demo.repository';

const seedDirectory = join(projectDirectory, 'demo/seed');

export async function runDemoCommand(demos: DemoRepository, directory: string, args: string[]) {
  const [action, id] = args;
  if (action === 'export') {
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id ?? '')) {
      throw new Error('내보낼 작업의 UUID가 필요합니다.');
    }

    const seed = await demos.export(id);
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, seed.job.id + '.json'), JSON.stringify(seed, null, 2) + '\n', { flag: 'wx' });
    return `예시 데이터 1건을 demo/seed/${seed.job.id}.json으로 내보냈습니다.`;
  }

  if (action === 'clear') return `예시 데이터 ${await demos.clear()}건을 지웠습니다.`;
  if (action !== 'load') throw new Error('예시 데이터 명령을 확인하세요.');

  const entries = await readdir(directory, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const names = entries.filter(entry => entry.isFile() && entry.name.endsWith('.json')).map(entry => entry.name).sort();
  let count = 0;
  for (const name of names) {
    try {
      const seed: unknown = JSON.parse(await readFile(join(directory, name), 'utf8'));
      if (await demos.load(seed)) count++;
    } catch {
      throw new Error(`예시 데이터 파일 ${name}을 적재할 수 없습니다.`);
    }
  }
  return `예시 데이터 ${count}건을 적재했습니다.`;
}

async function main() {
  loadEnvironment();
  const database = await makeDatabase().initialize();
  try {
    console.log(await runDemoCommand(new DemoRepository(database), seedDirectory, process.argv.slice(2)));
  } finally {
    await database.destroy();
  }
}

if (require.main === module) {
  void main().catch((error: unknown) => {
    const message = error instanceof Error && /^(예시 데이터|내보낼)/.test(error.message)
      ? error.message : '예시 데이터 명령에 실패했습니다. DB 상태와 파일을 확인하세요.';
    console.error(message);
    process.exitCode = 1;
  });
}
