/** DLT variable marker, exactly as a template is registered on the TRAI DLT portal; values are typed when sending. */
export const DLT_VAR = '{#var#}'

/** Any typed DLT marker: {#var#}, {#alp#} (text), {#urg#} (link), {#numeric#} … — same as the server's DLT_VAR_RE. */
const DLT_VAR_RE = /\{#[A-Za-z]+#\}/g

/** TRAI rule: one {#var#} value is at most 30 characters (the typed tags below have their own limits). */
export const DLT_VAR_MAX = 30

/** A saved text can fill any variable: as long as the longest tag (a {#urg#} / {#urn#} link). Server: SAVED_TEXT_MAX. */
export const SAVED_TEXT_MAX = 120

export type DltTag = 'var' | 'num' | 'alp' | 'urg' | 'urn' | 'cbn' | 'eml'

export interface DltVariable {
  tag: DltTag
  label: string
  purpose: string
  sample: string
  min: number
  max: number
  /** an example value for the input */
  placeholder: string
  inputMode?: 'numeric' | 'tel' | 'email' | 'url' | 'text'
}

/** The DLT portal's variable tags and their rules — the same table as the server's apps/messaging/dlt_vars.py. */
export const DLT_VARIABLES: Record<DltTag, DltVariable> = {
  var: { tag: 'var', label: 'Text', purpose: 'Any short text', sample: 'Dear {#var#}, thank you for registering.', min: 1, max: 30, placeholder: 'Text to send' },
  num: {
    tag: 'num',
    label: 'Number',
    purpose: 'Strictly numeric values such as OTPs, amounts, counts. No special characters.',
    sample: 'Your OTP for login is {#num#}. Do not share it with anyone.',
    min: 1,
    max: 40,
    placeholder: 'e.g. 482913',
    inputMode: 'numeric',
  },
  alp: {
    tag: 'alp',
    label: 'Alphanumeric',
    purpose: 'Mixed values like reference IDs, ticket numbers, booking IDs, address. No www / http / https.',
    sample: 'Your service request ID is {#alp#}.',
    min: 1,
    max: 40,
    placeholder: 'e.g. BK-2291',
  },
  urg: {
    tag: 'urg',
    label: 'Website URL',
    purpose: 'Website URLs such as tracking links or portals',
    sample: 'Track your order here: {#urg#}',
    min: 1,
    max: 120,
    placeholder: 'https://…',
    inputMode: 'url',
  },
  urn: {
    tag: 'urn',
    label: 'App link',
    purpose: 'OTT or mobile application download links',
    sample: 'Download our mobile app from {#urn#}',
    min: 1,
    max: 120,
    placeholder: 'https://…',
    inputMode: 'url',
  },
  cbn: {
    tag: 'cbn',
    label: 'Callback number',
    purpose: 'Callback or support contact numbers',
    sample: 'For assistance, call us at {#cbn#}.',
    min: 3,
    max: 14,
    placeholder: 'e.g. 18001234567',
    inputMode: 'tel',
  },
  eml: {
    tag: 'eml',
    label: 'Email',
    purpose: 'Email addresses mentioned in the SMS',
    sample: 'For support, write to us at {#eml#}',
    min: 1,
    max: 40,
    placeholder: 'e.g. help@gccschool.com',
    inputMode: 'email',
  },
}

/** "{#NUM#}" / "num" → its rule; an unknown tag ({#numeric#} …) follows {#var#}, as on the server. */
export function dltVariable(tag: string): DltVariable {
  const key = tag.replace(/[{}#]/g, '').toLowerCase()
  return DLT_VARIABLES[key as DltTag] ?? DLT_VARIABLES.var
}

/** The template's variable tags in order: "OTP {#num#} at {#urg#}" → ['num', 'urg']. */
export function dltMarkers(body: string | null | undefined): DltTag[] {
  return (body?.match(DLT_VAR_RE) ?? []).map((m) => dltVariable(m).tag)
}

const DIGITS = /^\d+$/
const PHONE = /^\+?\d+$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const LINK = /^(https?:\/\/|www\.)\S+$|^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+(\/\S*)?$/i
const WEB = /(https?:\/\/|www\.)/i

/** Why a typed value cannot fill a {#tag#} variable (undefined when it can) — the server's dlt_vars.value_error. */
export function dltValueError(tag: string, raw: string): string | undefined {
  const v = dltVariable(tag)
  const value = raw.trim()
  const name = `${v.label} ({#${v.tag}#})`
  if (value.length > v.max) return `${name} can be at most ${v.max} characters (DLT rule)`
  if (v.tag === 'num' && !DIGITS.test(value)) return `${name} must be digits only`
  if (v.tag === 'alp' && WEB.test(value)) return `${name} cannot contain www, http or https — use {#urg#} for a link`
  if ((v.tag === 'urg' || v.tag === 'urn') && !LINK.test(value)) return `${name} must be a web link, e.g. https://gccschool.com`
  if (v.tag === 'cbn' && !PHONE.test(value)) return `${name} must be a phone number (digits, an optional +)`
  if (v.tag === 'cbn' && value.length < v.min) return `${name} must be ${v.min}–${v.max} characters`
  if (v.tag === 'eml' && !EMAIL.test(value)) return `${name} must be an email address`
  return undefined
}

/** How many values the sender has to type for this SMS template. */
export function dltVariableCount(body: string): number {
  return (body.match(DLT_VAR_RE) ?? []).length
}

/**
 * Fills the DLT markers in order with the typed values. A blank value leaves its marker in
 * place, so the live preview shows what is still missing; the server applies the same rule.
 */
export function fillDltVariables(body: string, values: string[]): string {
  let i = 0
  return body.replace(DLT_VAR_RE, (marker) => (values[i++] ?? '').trim() || marker)
}

/** WhatsApp body parameter, as approved in WhatsApp Manager: {{1}}, {{2}} … */
const WA_VAR_RE = /\{\{(\d+)\}\}/g

/**
 * Fills a template's markers with the values: {#var#} in order (SMS) or {{n}} by number (WhatsApp).
 * A blank value keeps its marker, so the preview shows what is still missing.
 */
export function fillTemplateVariables(body: string, values: string[], channel: 'sms' | 'whatsapp' | 'email'): string {
  if (channel === 'whatsapp') return body.replace(WA_VAR_RE, (marker, n: string) => (values[Number(n) - 1] ?? '').trim() || marker)
  return fillDltVariables(body, values)
}

/**
 * Labels for the fixed lead fields a {#var#} value can name (the server's LEAD_FIELDS). The dropdown takes
 * the live list from /messaging/options, which also carries the custom lead fields; this is the fallback.
 */
export const LEAD_FIELD_LABELS: Record<string, string> = {
  first_name: 'First name',
  last_name: 'Last name',
  full_name: 'Full name',
  lead_id: 'Lead ID',
  mobile: 'Mobile',
  alt_mobile: 'Alternate mobile',
  email: 'Email',
  city: 'City',
  state: 'State',
  country: 'Country',
  program_interest: 'Program interest',
  cohort: 'Cohort',
  stage: 'Stage',
  sub_stage: 'Sub-stage',
  source: 'Source',
  first_source: 'First source',
  last_disposition: 'Last disposition',
  counsellor_name: 'Counsellor name',
  counsellor_mobile: 'Counsellor mobile',
  counsellor_email: 'Counsellor email',
  created_date: 'Created on (date)',
  lead_score: 'Lead score',
}

/** "{first_name}" → "first_name"; null for typed text. */
export function leadFieldOf(value: string): string | null {
  const m = /^\{(\w+)\}$/.exec(value.trim())
  return m ? m[1] : null
}

export function leadFieldToken(field: string): string {
  return `{${field}}`
}

/**
 * The values as they go out to one lead: a lead-field token becomes that lead's value, cut to the DLT
 * limit (the server applies the same rule); typed text stays as it is. A field the lead has no value
 * for comes back blank, so its marker stays in the preview and the server refuses the send.
 */
export function resolveDltVariables(values: string[], leadValues?: Record<string, string | null> | null, tags?: DltTag[]): string[] {
  return values.map((v, i) => {
    const field = leadFieldOf(v)
    if (!field) return v
    if (!tags) return (leadValues?.[field] ?? '').slice(0, DLT_VAR_MAX).trim()
    // an SMS tag: cut to its limit; a value that breaks its rule stays blank, so the marker shows (the server refuses it)
    const tag = tags[i] ?? 'var'
    const value = (leadValues?.[field] ?? '').slice(0, dltVariable(tag).max).trim()
    return value && dltValueError(tag, value) ? '' : value
  })
}

/**
 * The local check of the values typed for a template before sending: required, and for an SMS each typed value
 * against its tag's rule (a lead field is checked on the server for each lead). Keys: `variables.<i>`.
 */
export function variableErrors(values: string[], body: string, channel: 'sms' | 'whatsapp' | 'email'): Record<string, string> {
  const tags = channel === 'sms' ? dltMarkers(body) : null
  const errors: Record<string, string> = {}
  values.forEach((v, i) => {
    if (!v.trim()) errors[`variables.${i}`] = 'Required'
    else if (leadFieldOf(v)) return
    else if (tags) {
      const problem = dltValueError(tags[i] ?? 'var', v)
      if (problem) errors[`variables.${i}`] = problem
    } else if (v.trim().length > DLT_VAR_MAX) errors[`variables.${i}`] = `At most ${DLT_VAR_MAX} characters (DLT rule)`
  })
  return errors
}
