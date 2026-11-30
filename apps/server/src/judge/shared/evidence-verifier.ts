import type { JudgeInput } from '@shortus/contract';

const ignored = /[\p{P}\p{White_Space}]/u;

export function verifySourceQuote(body: string, quote: string | null) {
  if (!quote) return null;
  if (quote.trim() && body.includes(quote)) return quote;
  const chars = Array.from(body);
  const offsets: number[] = [];
  let normalized = '';
  for (const [index, char] of chars.entries()) {
    if (ignored.test(char)) continue;
    normalized += char;
    for (let i = 0; i < char.length; i++) offsets.push(index);
  }
  const needle = Array.from(quote).filter((char) => !ignored.test(char)).join('');
  const start = needle ? normalized.indexOf(needle) : -1;
  if (start < 0) return null;
  const end = offsets[start + needle.length - 1];
  return chars.slice(offsets[start], end + 1).join('');
}

export function verifyScriptSection(script: JudgeInput['script'], index: number) {
  return script.sections.find((section) => section.index === index) ?? null;
}
