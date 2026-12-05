import type { TemplateUse } from '../types/models'

/** Templates → "Use for": who a template may be sent to. Every template made before the field is for student leads. */
export const TEMPLATE_USES: { value: TemplateUse; label: string }[] = [
  { value: 'leads', label: 'Student leads' },
  { value: 'partners', label: 'Channel Partners' },
  { value: 'both', label: 'Both' },
]

export function templateUseLabel(use?: TemplateUse): string {
  return TEMPLATE_USES.find((u) => u.value === (use ?? 'leads'))?.label ?? 'Student leads'
}

/** Placeholders only a Channel Partners template may carry: a consultant lead has them, a student lead does not. */
export const PARTNER_PLACEHOLDERS = ['firm_name']

/** The placeholders a template editor offers for this "Use for". */
export function placeholdersFor(use: TemplateUse, studentFields: string[]): string[] {
  return use === 'partners' ? [...studentFields, ...PARTNER_PLACEHOLDERS] : studentFields
}
