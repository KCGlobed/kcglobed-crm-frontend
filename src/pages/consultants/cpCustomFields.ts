import { formatDate } from '../../lib/utils'
import type { CpCustomField, CpCustomFieldKind, CpCustomValue } from '../../types/consultants'

/** a Custom Field's name in the upload mapping and the list columns: custom.<key> */
export const CUSTOM_PREFIX = 'custom.'

export const CUSTOM_TYPE_LABEL: Record<CpCustomFieldKind, string> = {
  text: 'Text',
  number: 'Number',
  date: 'Date',
  select: 'Dropdown',
  boolean: 'Yes / No',
}

/** A stored value in words: Yes / No, a date as 05 Dec 2026, a number with separators; undefined when not set. */
export function showCustomValue(field: CpCustomField, value: CpCustomValue | null | undefined): string | undefined {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (field.type === 'date') return formatDate(String(value))
  if (field.type === 'number' && typeof value === 'number') return value.toLocaleString('en-IN')
  return String(value)
}

/** A stored value as the form's input text ('yes' / 'no' for Yes / No). */
export function customInputText(value: CpCustomValue | null | undefined): string {
  if (value === undefined || value === null) return ''
  if (typeof value === 'boolean') return value ? 'yes' : 'no'
  return String(value)
}

/** The form's text → what the API takes: null clears it; undefined = not a valid value (a number that is not one). */
export function customApiValue(field: CpCustomField, text: string): CpCustomValue | null | undefined {
  const t = text.trim()
  if (!t) return null
  if (field.type === 'number') {
    const n = Number(t.replace(/,/g, ''))
    return Number.isFinite(n) ? n : undefined
  }
  if (field.type === 'boolean') return t === 'yes'
  return t
}

/** A Dropdown's options typed one per line (or comma-separated): trimmed, blanks and repeats dropped. */
export function optionList(text: string): string[] {
  const out: string[] = []
  for (const raw of text.split(/\r?\n|,/)) {
    const o = raw.trim()
    if (o && !out.some((x) => x.toLowerCase() === o.toLowerCase())) out.push(o)
  }
  return out
}
