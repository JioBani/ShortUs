import type { JudgeInput } from '@shortus/contract';
import { sentencesOf } from '../shared/sentences';
import { MeasurementCheck } from './measurement-check';

function style(ending: string) {
  const suffix = /(니다|니까|시다)$/.exec(ending);
  if (/(습니다|습니까|십시오)$/.test(ending) || (suffix && ending.slice(0, suffix.index).normalize('NFD').endsWith('ᆸ'))) return 'hapsyo';
  if (/[요죠]$/.test(ending)) return 'haeyo';
  if (/[다해야지냐니자라]$/.test(ending)) return 'banmal';
  return 'other';
}

export class SpeechStyleCheck extends MeasurementCheck {
  readonly id = 'C6';
  readonly name = '말투와 종결형';
  readonly reasonCodes = [];

  protected inspect({ script }: JudgeInput) {
    const sections = script.sections.map(section => ({
      ...section,
      text: section.text.replace(/"[^"]*"|'[^']*'|“[^”]*”|‘[^’]*’|「[^」]*」/g, ''),
    }));
    const distribution = { hapsyo: 0, haeyo: 0, banmal: 0, other: 0 };
    const switches = [];
    let previous;
    for (const { id, text } of sentencesOf(sections)) {
      const current = style(text.replace(/[.?!…~\s]+$/, ''));
      distribution[current]++;
      if (previous && previous.style !== current) {
        switches.push({ from: previous.id, to: id, from_style: previous.style, to_style: current });
      }
      previous = { id, style: current };
    }
    return {
      status: previous ? 'pass' as const : 'not_applicable' as const, provenance: 'code' as const, reasonCode: null,
      summary: previous ? `합쇼체 ${distribution.hapsyo}문장, 해요체 ${distribution.haeyo}문장, 반말·해라체 ${distribution.banmal}문장, 기타 ${distribution.other}문장입니다.` : '말투를 셀 문장이 없습니다.',
      evidence: [], value: { distribution, switches },
    };
  }
}
