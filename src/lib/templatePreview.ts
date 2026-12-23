/**
 * A template's text split into plain text and its variables, each variable showing what fills it, so a
 * preview can mark them: "Hi [First name], …". Used by the workflow step panel.
 */
export type PreviewPart =
  | { kind: 'text'; text: string }
  /** a lead field: from a variable set to "{first_name}" (slot = its number from 0), or written into the body as {first_name} */
  | { kind: 'field'; label: string; slot?: number }
  /** a variable set to typed (or saved) text */
  | { kind: 'typed'; text: string; slot: number }
  /** a variable with no value yet: shows its marker */
  | { kind: 'missing'; marker: string; slot: number }

/** SMS: DLT markers ({#var#}, {#alp#} …) fill in order. WhatsApp: {{1}}, {{2}} … by number. Both: {field} tokens. */
const SMS_RE = /\{#[A-Za-z]+#\}|\{(\w+)\}/g
const WA_RE = /\{\{(\d+)\}\}|\{(\w+)\}/g
const FIELD_RE = /\{(\w+)\}/g

/** "{first_name}" → "first_name"; null for anything else */
const fieldOf = (value: string) => /^\{(\w+)\}$/.exec(value.trim())?.[1] ?? null

export function templatePreview(
  body: string,
  values: string[],
  channel: 'sms' | 'whatsapp' | 'email',
  /** a lead field's label ("first_name" → "First name"); undefined = not a known field */
  fieldLabel: (field: string) => string | undefined
): PreviewPart[] {
  const parts: PreviewPart[] = []
  const push = (part: PreviewPart) => {
    const last = parts[parts.length - 1]
    if (part.kind === 'text' && last?.kind === 'text') last.text += part.text
    else if (part.kind !== 'text' || part.text) parts.push(part)
  }
  const slotPart = (slot: number, marker: string): PreviewPart => {
    const value = (values[slot] ?? '').trim()
    if (!value) return { kind: 'missing', marker, slot }
    const field = fieldOf(value)
    if (field) return { kind: 'field', label: fieldLabel(field) ?? field, slot }
    return { kind: 'typed', text: value, slot }
  }
  const re = new RegExp(channel === 'whatsapp' ? WA_RE : channel === 'sms' ? SMS_RE : FIELD_RE)
  let smsSlot = 0
  let at = 0
  for (const m of body.matchAll(re)) {
    push({ kind: 'text', text: body.slice(at, m.index) })
    at = m.index + m[0].length
    const field = channel === 'whatsapp' ? m[2] : m[1]
    if (field !== undefined) {
      // a {field} token written into the template itself
      const label = fieldLabel(field)
      push(label ? { kind: 'field', label } : { kind: 'text', text: m[0] })
    } else if (channel === 'whatsapp') {
      push(slotPart(Number(m[1]) - 1, m[0]))
    } else {
      push(slotPart(smsSlot++, m[0]))
    }
  }
  push({ kind: 'text', text: body.slice(at) })
  return parts
}

const ENTITIES: Record<string, string> = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" }

/** An email body as readable text: line breaks kept where the HTML had them, tags dropped. */
export function emailText(html: string): string {
  return html
    .replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6])\b[^>]*>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '• ')
    .replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e])
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
