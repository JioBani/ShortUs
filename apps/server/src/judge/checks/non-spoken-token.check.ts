import type { CheckOutcome, JudgeInput } from '@shortus/contract';
import { CodeCheck } from './code-check';

const patterns: [string, RegExp][] = [
  ['stage', /\[[^\]\n]{1,20}\]/g],
  ['stage_paren', /\([^)\n]{0,12}(전환|효과음|BGM|자막|화면)[^)\n]{0,12}\)/g],
  ['placeholder', /\{\{[^}]*\}\}|\{[A-Za-z_]+\}|<[^>\n]{1,30}>|\b(TODO|TBD|XXX)\b|○○|OOO/g],
  ['markdown', /\*\*|__|^#{1,6}\s|^\s*[-*]\s|\x60|\[[^\]]+\]\([^)]+\)/gm],
  ['url', /https?:\/\/\S+|www\.\S+/g],
];

interface TokenHit {
  pattern_id: string;
  text: string;
  section: number;
}

export class NonSpokenTokenCheck extends CodeCheck<undefined> {
  readonly id = 'C4';
  readonly name = '읽으면 안 되는 글자';
  readonly reasonCodes = ['non_spoken_token'];

  parseParams(raw: unknown) {
    if (raw !== undefined) throw new Error('C4 has no parameters');
    return undefined;
  }

  protected inspect({ script, source }: JudgeInput): CheckOutcome {
    const hits: TokenHit[] = [];
    const excluded_as_source_quote: TokenHit[] = [];
    for (const { index: section, text } of script.sections) {
      for (const [pattern_id, pattern] of patterns) {
        for (const [match] of text.matchAll(pattern)) {
          const destination = source?.body.includes(match) ? excluded_as_source_quote : hits;
          destination.push({ pattern_id, text: match, section });
        }
      }
    }
    const evidence = Array.from(new Map(hits.map(hit => [
      JSON.stringify([hit.section, hit.text]), { kind: 'script' as const, section: hit.section, quote: hit.text },
    ])).values());
    return {
      status: hits.length ? 'violation' : 'pass', provenance: 'code',
      reasonCode: hits.length ? 'non_spoken_token' : null,
      summary: hits.length ? `대본에 그대로 읽으면 안 되는 표기가 ${hits.length}개 있습니다.` : '낭독을 방해하는 표기가 없습니다.',
      evidence, value: { hits, excluded_as_source_quote },
    };
  }
}
