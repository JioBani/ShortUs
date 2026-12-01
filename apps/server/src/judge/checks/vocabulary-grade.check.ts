import type { JudgeInput } from '@shortus/contract';
import { gradeNouns, topicWords } from '../shared/kiwi';
import { MeasurementCheck } from './measurement-check';

export class VocabularyGradeCheck extends MeasurementCheck {
  readonly id = 'C7';
  readonly name = '어휘 등급';
  readonly reasonCodes = [];

  protected async inspect({ source, script }: JudgeInput) {
    const [nouns, topic] = await Promise.all([gradeNouns(script), topicWords(source?.title ?? null)]);
    const grade_dist: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    const unlisted = [];
    const grade5 = [];
    const ambiguous = [];
    let matched = 0;
    for (const { word, section, grades } of nouns) {
      const candidate = { word, section };
      if (grades.length) {
        matched++;
        grade_dist[grades[0]]++;
        if (grades.length > 1) ambiguous.push({ ...candidate, grades });
      }
      if (topic.has(word)) continue;
      if (!grades.length) unlisted.push(candidate);
      else if (grades[0] === 5) grade5.push(candidate);
    }
    const evidence = Array.from(new Map([...grade5, ...unlisted].map(({ word, section }) => [
      JSON.stringify([word, section]),
      { kind: 'script' as const, section, quote: script.sections.find(s => s.index === section)?.text.includes(word) ? word : null },
    ])).values());
    const distribution = Object.entries(grade_dist).map(([grade, count]) => `${grade}등급 ${count}개`).join(', ');
    const topicNote = topic.size ? '제목의 주제어를 제외하면 ' : '';
    return {
      status: nouns.length ? 'pass' as const : 'not_applicable' as const, provenance: 'code' as const, reasonCode: null,
      summary: nouns.length ? `일반명사 ${nouns.length}개 중 목록에 있는 것은 ${matched}개입니다(${distribution}). ${topicNote}미등록 ${unlisted.length}개, 5등급 ${grade5.length}개입니다.` : '등급을 셀 일반명사가 없습니다.',
      evidence, value: { nouns_total: nouns.length, matched, grade_dist, unlisted, grade5, ambiguous },
    };
  }
}
