import type { Section } from '@shortus/contract';

export function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function toSections(raw: unknown): Section[] | null {
  const { sections } = asObject(raw);
  if (!Array.isArray(sections) || sections.length === 0) return null;
  const result: Section[] = [];
  for (const [index, item] of sections.entries()) {
    const { role, text } = asObject(item);
    if (typeof role !== 'string' || typeof text !== 'string' || !text.length) return null;
    result.push({ index: index + 1, role, text });
  }
  return result;
}
