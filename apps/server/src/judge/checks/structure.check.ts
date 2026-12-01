import type { CheckOutcome, JudgeInput } from '@shortus/contract';
import { CodeCheck } from './code-check';

interface Limits {
  sections_min: number;
  sections_max?: number;
  chars_min: number;
  chars_max: number;
  roles: string[];
}

export class StructureCheck extends CodeCheck<Limits> {
  readonly id = 'C1';
  readonly name = '구조 규격';
  readonly reasonCodes = ['structure_invalid'];

  parseParams(raw: unknown): Limits {
    const p = raw as Limits | null;
    if (!p || ![p.sections_min, p.chars_min, p.chars_max].every(n => Number.isSafeInteger(n) && n > 0)
      || (p.sections_max !== undefined && (!Number.isSafeInteger(p.sections_max) || p.sections_max < p.sections_min))
      || p.chars_min > p.chars_max
      || !Array.isArray(p.roles) || !p.roles.length || !p.roles.every(r => typeof r === 'string' && r.trim())) {
      throw new Error('Invalid structure limits');
    }
    return p;
  }

  protected inspect({ script }: JudgeInput, limits: Limits): CheckOutcome {
    const section_count = script.sections.length;
    const invalid_roles = [];
    const empty_sections = [];
    const out_of_length = [];
    const issues: string[] = [];
    const evidence: CheckOutcome['evidence'] = [];
    const { sections_min: min, sections_max: max } = limits;
    if (section_count < min || (max !== undefined && section_count > max)) {
      const required = max === undefined ? `최소 ${min}개` : `허용 ${min}~${max}개`;
      issues.push(`섹션 수가 ${section_count}개입니다(${required}).`);
    }
    for (const { index: section, role, text } of script.sections) {
      const chars = text.trim().length;
      const start = issues.length;
      if (!limits.roles.includes(role)) {
        invalid_roles.push({ section, role });
        issues.push(`섹션 ${section}의 역할 ‘${role}’은 허용된 역할에 없습니다.`);
      }
      if (!chars) {
        empty_sections.push(section);
        issues.push(`섹션 ${section}의 대본이 비어 있습니다.`);
      } else if (chars < limits.chars_min || chars > limits.chars_max) {
        out_of_length.push({ section, chars });
        issues.push(`섹션 ${section}이 ${chars}자입니다(허용 ${limits.chars_min}~${limits.chars_max}자).`);
      }
      if (issues.length !== start) evidence.push({ kind: 'script', section, quote: null });
    }
    return {
      status: issues.length ? 'violation' : 'pass', provenance: 'code',
      reasonCode: issues.length ? 'structure_invalid' : null,
      summary: issues.join(' ') || `섹션 ${section_count}개의 역할과 글자 수가 규격에 맞습니다.`,
      evidence, value: { section_count, invalid_roles, empty_sections, out_of_length },
    };
  }
}
