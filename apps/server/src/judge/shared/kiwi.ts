import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { JudgeInput } from '@shortus/contract';
import { serverDirectory } from '../../config';
import { lazyResource } from './resources';
import { sentencesOf } from './sentences';

const resourceDirectory = join(serverDirectory, 'resources');
const manifest: { files: string[] } = JSON.parse(readFileSync(join(resourceDirectory, 'kiwi-model.json'), 'utf8'));

export function kiwiResourceStatus() {
  const installed = manifest.files.every(file => existsSync(join(resourceDirectory, 'kiwi-model', file)));
  return { id: 'kiwi' as const, installed, setup_command: installed ? null : 'npm run setup:kiwi' };
}

const loadKiwi = lazyResource('kiwi-model', async directory => {
  const { KiwiBuilder } = await import('kiwi-nlp');
  const wasm = join(dirname(require.resolve('kiwi-nlp')), 'kiwi-wasm.wasm');
  const files = await Promise.all(manifest.files.map(async file => [file, await readFile(join(directory, file))] as const));
  const builder = await KiwiBuilder.create(wasm);
  return builder.build({ modelFiles: Object.fromEntries(files), modelType: 'cong' });
});

const loadGrades = lazyResource('nikl', async directory => {
  const data = JSON.parse(await readFile(join(directory, 'noun-grades.json'), 'utf8'));
  if (!data.grades || !Object.keys(data.grades).length) throw new Error('Missing vocabulary grades');
  return data.grades as Record<string, number[]>;
});

export async function analyzeScript(script: JudgeInput['script']) {
  const kiwi = await loadKiwi();
  return sentencesOf(script.sections).map(sentence => ({ ...sentence, tokens: kiwi.tokenize(sentence.text) }));
}

interface Noun { word: string; section: number; grades: number[] }

export async function gradeNouns(script: JudgeInput['script']): Promise<Noun[]> {
  const [analysis, grades] = await Promise.all([analyzeScript(script), loadGrades()]);
  return analysis.flatMap(({ section, tokens }) => tokens.filter(token => token.tag === 'NNG').map(token => {
    const word = token.str.normalize('NFC');
    return { word, section, grades: Object.hasOwn(grades, word) ? grades[word] : [] };
  }));
}

export async function topicWords(title: string | null) {
  if (title === null) return new Set<string>();
  const kiwi = await loadKiwi();
  return new Set(kiwi.tokenize(title).filter(token => token.tag === 'NNG').map(token => token.str));
}

export async function requireTermResources() {
  await Promise.all([loadKiwi(), loadGrades()]);
}

export async function termCandidates(script: JudgeInput['script']) {
  const nouns = await gradeNouns(script);
  const rare = nouns.filter(noun => !noun.grades.length || noun.grades[0] === 5);
  const acronyms = script.sections.flatMap(({ index, text }) =>
    Array.from(text.matchAll(/\b[A-Z]{2,5}\b/g), ([word]) => ({ word, section: index })));
  // 호출 ③의 실험 후보에는 원문 제목에서 나온 명사도 포함된다.
  const candidates = new Map<string, number>();
  for (const { word, section } of [...rare, ...acronyms].sort((a, b) => a.section - b.section)) {
    if (!candidates.has(word)) candidates.set(word, section);
  }
  return Array.from(candidates, ([word, section], index) => `K${index + 1}: ${word} (첫 등장 T${section})`);
}
