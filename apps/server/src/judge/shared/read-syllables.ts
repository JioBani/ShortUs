import type { Section } from '@shortus/contract';
import { sentencesOf } from './sentences';

const digits = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
const units = ['', '십', '백', '천'];
const groups = ['', '만', '억', '조', '경', '해', '자', '양', '구', '간', '정', '재', '극'];
const nativeOnes = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'];
const nativeTens = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'];
const alphabet = '에이 비 씨 디 이 에프 지 에이치 아이 제이 케이 엘 엠 엔 오 피 큐 알 에스 티 유 브이 더블유 엑스 와이 지'.split(' ');
const nativeUnits = /^(개|명|시|살|가지|번|곳|잔|권|마리|대|달)(?=$|[^가-힣]|[이가을를은는에의와과도만로])/;
const number = /(?:(?<year>\d{4})년\s*)?(?<month>\d{1,2})월(?:\s*(?<day>\d{1,2})일)?|(?<hour>\d{1,2})시(?!간)(?:\s*(?<minute>\d{1,2})분|\s*(?<half>반))?|(?<amount>\d+(?:,\d{3})*(?:\.\d+)?)(?<large>[조억만천백])?(?<second>\s*[~∼–]\s*\d+(?:,\d{3})*(?:\.\d+)?)?(?<percent>\s*%)?/g;

function sino(value: string): string {
  const [whole, fraction] = value.replaceAll(',', '').split('.');
  const integer = whole.replace(/^0+/, '');
  if (integer.length > groups.length * 4) return Array.from(value.replaceAll(',', ''), char => char === '.' ? '점' : digits[+char] || '영').join('');
  let reading = '';
  for (let end = integer.length, group = 0; end > 0; end -= 4, group++) {
    const part = integer.slice(Math.max(0, end - 4), end);
    if (!+part) continue;
    const spoken = Array.from(part, (char, index) => {
      const unit = units[part.length - index - 1];
      return +char ? (+char === 1 && unit ? '' : digits[+char]) + unit : '';
    }).join('');
    reading = (+part === 1 && group === 1 ? '' : spoken) + groups[group] + reading;
  }
  return (reading || '영') + (fraction ? '점' + Array.from(fraction, d => digits[+d] || '영').join('') : '');
}

function native(value: string) {
  const n = +value;
  return n === 20 ? '스무' : nativeTens[Math.floor(n / 10)] + nativeOnes[n % 10];
}

export const hangulCount = (text: string) => (text.match(/[가-힣]/g) ?? []).length;

export function measureSentences(sections: Section[]) {
  const unresolved_readings: { span: string; section: number }[] = [];
  const sentences = sentencesOf(sections).map(({ id, section, text }) => {
    const reading = text.replace(number, (...args) => {
      const { year, month, day, hour, minute, half, amount, large, second, percent } = args.at(-1) as Record<string, string | undefined>;
      if (month) return (year ? sino(year) + '년' : '') + (+month === 6 ? '유' : +month === 10 ? '시' : sino(month)) + '월' + (day ? sino(day) + '일' : '');
      if (hour) {
        return (+hour > 0 ? native(hour) : '영') + '시' + (minute ? sino(minute) + '분' : half ? '반' : '');
      }
      const value = amount!;
      if (second) return sino(value) + (large ?? '') + '에서' + sino(second.replace(/^\s*[~∼–]\s*/, '')) + (percent ? '퍼센트' : '');
      const rest = text.slice(args.at(-3) + args[0].length).trimStart();
      const count = +value;
      if (large && count === 1) return large === '억' || large === '조' ? '일' + large : large;
      const spoken = !large && !percent && Number.isInteger(count) && count > 0 && count < 100 && nativeUnits.test(rest)
        ? native(value) : sino(value);
      return spoken + (large ?? '') + (percent ? '퍼센트' : '');
    }).replace(/\b[A-Z]{2,5}\b/g, acronym => Array.from(acronym, char => alphabet[char.charCodeAt(0) - 65]).join(''))
      .replace(/[A-Za-z]+/g, span => {
        unresolved_readings.push({ span, section });
        return '가'.repeat(span.length);
      });
    return { id, eojeol: text.split(/\s+/).length, syllables: hangulCount(reading) };
  });
  return { sentences, unresolved_readings };
}
