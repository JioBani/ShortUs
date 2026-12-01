import type { Section } from '@shortus/contract';

export function sentencesOf(sections: Section[]) {
  return sections.flatMap(({ index: section, text }) => text.normalize('NFC')
    .split(/(?<=[.?!…])\s+/).map(part => part.trim()).filter(Boolean)
    .map((text, index) => ({ id: `T${section}-${index + 1}`, section, text })));
}
