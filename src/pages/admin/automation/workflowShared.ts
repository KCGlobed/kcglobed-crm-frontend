import { createContext } from 'react'
import type { Node } from '@xyflow/react'
import { Bell, Clock, GitFork, GraduationCap, Handshake, Mail, MessageCircle, MessageSquareText, Play, Send, TimerReset, UserCog, type LucideIcon } from 'lucide-react'
import type {
  FilterCondition,
  FilterField,
  FlowAudience,
  FlowBranch,
  FlowChannel,
  FlowEvent,
  FlowNodeStats,
  FlowNodeType,
  FlowNotification,
  FlowRecurrence,
  FlowRules,
  FlowSchedule,
  FlowSplitBranch,
  FlowStartTrigger,
  FlowStopRule,
  MessageTemplate,
} from '../../../types/models'

/** Automation → Workflows: what the list, the canvas page and its parts share. */
export const workflowPath = (id: string) => `/app/admin/automation/workflows/${id}`

/** A step on the canvas, as the editor keeps it until Save. Every step has every field; its `kind` says which count. */
export type StepData = {
  /** the server id once saved */
  id?: string
  kind: FlowNodeType
  /** Start: how leads come in */
  trigger: FlowStartTrigger
  events: FlowEvent[]
  /** Start on "Lead details updated": the lead fields it watches ([] = any field) */
  fields: string[]
  schedule: FlowSchedule
  nextRunAt?: string | null
  /** Start: who may come in at all (all must match) */
  conditions: FilterCondition[]
  /** Split: its branches in order, the first the lead matches wins (else Otherwise) */
  branches: FlowSplitBranch[]
  /** Wait for stage change: its time limit (amount × unit, 0 = none) counts from when the lead entered its stage */
  fromStageEntry: boolean
  /** Send */
  sms: { template: string; variables: string[] }
  whatsapp: { template: string; variables: string[] }
  email: { template: string }
  /** Send, counsellors only: a CRM notification (the bell) */
  notification: FlowNotification
  /** Wait: amount × unit minutes */
  amount: number
  unit: number
  /** Wait: then on to this time of day ('HH:MM'; '' = none), amount being whole days */
  atTime: string
  isActive: boolean
  stats?: FlowNodeStats | null
}
export type StepNode = Node<StepData, 'step'>

/** A link's data on the canvas: out of a Split or a Wait for stage change, the answer it follows */
export type LinkData = { branch: FlowBranch | null; outputs?: StepOutput[] }
const BRANCH_KEY = /^(moved|still|else|b([1-9]|1\d|20))$/
export const linkBranch = (data?: { branch?: unknown } | null): FlowBranch | null =>
  typeof data?.branch === 'string' && BRANCH_KEY.test(data.branch) ? data.branch : null

/** One answer of a step whose links say which answer they follow */
export interface StepOutput {
  key: FlowBranch
  /** "Branch 2", "Otherwise", "Changed", "No change" */
  label: string
  /** the colour of its link and label ('removed': a link following a Split branch that is gone) */
  tone: 'removed' | 'branch' | 'else' | 'moved' | 'still'
}

export const SPLIT_MAX_BRANCHES = 20

/**
 * The answers a step's links follow (none for a Start, Send or Wait): a Split's branches in order and Otherwise, a
 * Wait for stage change's Changed and No change.
 */
export function outputsOf(d: Pick<StepData, 'kind' | 'branches'>): StepOutput[] {
  if (d.kind === 'split')
    return [
      ...d.branches.map((b, i): StepOutput => ({ key: b.key, label: `Branch ${i + 1}`, tone: 'branch' })),
      { key: 'else', label: 'Otherwise', tone: 'else' },
    ]
  if (d.kind === 'wait_change')
    return [
      { key: 'moved', label: 'Changed', tone: 'moved' },
      { key: 'still', label: 'No change', tone: 'still' },
    ]
  return []
}

/** A new Split branch's key: the lowest of b1 … b20 not taken (the links keep naming their branch as others go) */
export function newBranchKey(branches: Pick<FlowSplitBranch, 'key'>[]): string | null {
  const taken = new Set(branches.map((b) => b.key))
  for (let i = 1; i <= SPLIT_MAX_BRANCHES; i++) if (!taken.has(`b${i}`)) return `b${i}`
  return null
}

/** The answer a link follows among its step's answers; one no longer there (a removed Split branch) says so */
export const answerOf = (branch: FlowBranch, outputs: StepOutput[]): Pick<StepOutput, 'label' | 'tone'> =>
  outputs.find((o) => o.key === branch) ?? { label: 'Removed branch', tone: 'removed' }

export const CHANNEL_LOOK: Record<FlowChannel, { label: string; icon: LucideIcon; tint: string }> = {
  sms: { label: 'SMS', icon: MessageSquareText, tint: 'text-brand-600' },
  whatsapp: { label: 'WhatsApp', icon: MessageCircle, tint: 'text-emerald-600' },
  email: { label: 'Email', icon: Mail, tint: 'text-pink-600' },
}
export const FLOW_CHANNELS: FlowChannel[] = ['sms', 'whatsapp', 'email']

/** How each kind of step looks: its name, icon and colour (the card's top bar and the + menu) */
export const KIND_LOOK: Record<FlowNodeType, { label: string; hint: string; icon: LucideIcon; color: string; tint: string }> = {
  start: { label: 'Start', hint: 'Which leads come in, and when', icon: Play, color: '#16a34a', tint: 'text-emerald-600' },
  send: { label: 'Send', hint: 'SMS, WhatsApp, email', icon: Send, color: '#4f46e5', tint: 'text-brand-600' },
  wait: { label: 'Wait', hint: 'Pause before the next step', icon: Clock, color: '#64748b', tint: 'text-slate-500' },
  split: { label: 'Split', hint: 'If / else: a branch per stage, sub-stage, any condition…', icon: GitFork, color: '#0891b2', tint: 'text-cyan-600' },
  wait_change: { label: 'Wait for stage change', hint: 'Until the stage changes, or time is up', icon: TimerReset, color: '#7c3aed', tint: 'text-violet-600' },
}
/** The kinds the + menu offers: a Start only ever comes first, so it is added from the top bar */
export const ADDABLE: FlowNodeType[] = ['split', 'send', 'wait', 'wait_change']
/** The audiences whose people have a stage to wait on: student and partner leads (a counsellor has none) */
export const STAGE_AUDIENCES: FlowAudience[] = ['leads', 'partners']
/** What the + menu offers for this audience */
export const addableFor = (audience: FlowAudience): FlowNodeType[] =>
  STAGE_AUDIENCES.includes(audience) ? ADDABLE : ADDABLE.filter((k) => k !== 'wait_change')

/** Who a workflow is for: picked on its Start, it decides the conditions, templates and events on offer */
export const AUDIENCE_LOOK: Record<FlowAudience, { label: string; noun: string; hint: string; icon: LucideIcon }> = {
  leads: { label: 'Students', noun: 'lead', hint: 'Student leads', icon: GraduationCap },
  partners: { label: 'Partners', noun: 'partner', hint: 'Channel Partner leads', icon: Handshake },
  counsellors: { label: 'Counsellors', noun: 'counsellor', hint: 'CRM users: counsellors, managers…', icon: UserCog },
}
/** The audiences a new workflow can be for: counsellor workflows are not offered for now */
export const FLOW_AUDIENCES: FlowAudience[] = ['leads', 'partners']

export const EVENT_LABELS: Record<FlowEvent, string> = {
  lead_created: 'A new lead comes in',
  stage_changed: 'A lead’s stage or sub-stage changes',
  re_enquired: 'A lead re-enquires',
  lead_assigned: 'A lead is assigned to a counsellor',
  lead_updated: 'A lead’s details are updated (name, mobile, email, course, source …)',
  partner_created: 'A new partner lead is added',
  partner_stage_changed: 'A partner lead’s stage changes',
}
/** The events a Start can listen to, per audience (a counsellor's: a student lead was assigned to them) */
export const AUDIENCE_EVENTS: Record<FlowAudience, FlowEvent[]> = {
  leads: ['lead_created', 'stage_changed', 're_enquired', 'lead_assigned', 'lead_updated'],
  partners: ['partner_created', 'partner_stage_changed'],
  counsellors: ['lead_assigned'],
}
export const FLOW_EVENTS: FlowEvent[] = AUDIENCE_EVENTS.leads
/** A counsellor's own event label: it is about the lead assigned to them */
export const eventLabel = (event: FlowEvent, audience: FlowAudience) =>
  audience === 'counsellors' && event === 'lead_assigned' ? 'A student lead is assigned to them' : EVENT_LABELS[event]
export const NOTIFICATION_LOOK = { label: 'Notification', icon: Bell, tint: 'text-amber-600' }
export const RECURRENCE_LABELS: Record<FlowRecurrence, string> = { once: 'Once', daily: 'Every day', weekly: 'Every week', monthly: 'Every month' }
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** A new step of `kind`, empty but for sensible defaults (a Start listens to new leads, a Wait waits a day) */
export function blankData(kind: FlowNodeType, audience: FlowAudience = 'leads'): StepData {
  return {
    kind,
    trigger: 'event',
    events: kind === 'start' ? [AUDIENCE_EVENTS[audience][0]] : [],
    fields: [],
    schedule: { recurrence: 'daily', at: null, weekdays: [], ends: 'never', endOn: null, endAfter: null },
    conditions: [],
    // a new Split has one branch to fill in; a Wait for stage change gives up after 2 days, counted from the step
    branches: kind === 'split' ? [{ key: 'b1', conditions: [], changed: [], sameStage: false, noWork: false }] : [],
    fromStageEntry: false,
    sms: { template: '', variables: [] },
    whatsapp: { template: '', variables: [] },
    email: { template: '' },
    notification: { title: '', text: '' },
    amount: kind === 'wait' ? 1 : kind === 'wait_change' ? 2 : 0,
    unit: kind === 'wait' || kind === 'wait_change' ? 1440 : 1,
    atTime: '',
    isActive: true,
  }
}

/** "10 min", "2 h", "1 day" */
export function delayLabel(minutes: number): string {
  if (minutes > 0 && minutes % 1440 === 0) return `${minutes / 1440} day${minutes === 1440 ? '' : 's'}`
  if (minutes > 0 && minutes % 60 === 0) return `${minutes / 60} h`
  return `${minutes} min`
}

/** A Wait's minutes as joinDelay stores them (whole amounts) */
export const waitMinutes = (d: Pick<StepData, 'amount' | 'unit'>) => Math.max(0, Math.round(Number(d.amount) || 0)) * d.unit

/** A Wait in a line: "1 day", "2 days, then at 11:00", "Today at 18:00 (or tomorrow)" */
export function waitLabel(d: Pick<StepData, 'amount' | 'unit' | 'atTime'>): string {
  if (!d.atTime) {
    const minutes = waitMinutes(d)
    return minutes ? delayLabel(minutes) : ''
  }
  const days = Math.max(0, Math.round(Number(d.amount) || 0))
  if (days === 0) return `Until ${d.atTime} (today, or tomorrow once it passed)`
  return `${days} day${days === 1 ? '' : 's'}, then at ${d.atTime}`
}

const shortDate = (iso: string) => {
  const day = new Date(`${iso.slice(0, 10)}T00:00:00`)
  return Number.isNaN(day.getTime()) ? iso : day.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** When a repeating schedule stops, in words: "", " · until 31 Jan 2027", " · 5 runs" */
export function scheduleEndText(s: FlowSchedule): string {
  if (s.recurrence === 'once') return ''
  if (s.ends === 'on' && s.endOn) return ` · until ${shortDate(s.endOn)}`
  if (s.ends === 'after' && s.endAfter) return ` · ${s.endAfter} run${s.endAfter === 1 ? '' : 's'}`
  return ''
}

/** A workflow's Rules as a new one gets them (the server's defaults) */
export const DEFAULT_RULES: FlowRules = {
  window: { enabled: false, from: '10:00', to: '20:00', days: [0, 1, 2, 3, 4, 5, 6] },
  outside: 'next',
  activeFrom: null,
  activeTill: null,
  repeat: 'every',
  dailyLimit: null,
  gapHours: 24,
  stopIf: [],
}
export const rulesOf = (rules?: Partial<FlowRules> | null): FlowRules => ({
  ...DEFAULT_RULES,
  ...(rules ?? {}),
  window: { ...DEFAULT_RULES.window, ...(rules?.window ?? {}) },
  stopIf: rules?.stopIf ?? [],
})

export const STOP_RULE_LABELS: Record<FlowStopRule, string> = {
  stage_changed: 'Their stage changes',
  won: 'They move to a Won stage (admission / onboarded)',
  opted_out: 'They opt out of any channel',
  replied: 'They reply on WhatsApp',
}
export const STOP_RULES = Object.keys(STOP_RULE_LABELS) as FlowStopRule[]

/** The Rules that differ from the defaults, each in a few words (the workflow panel's summary) */
export function rulesSummary(r: FlowRules): string[] {
  const out: string[] = []
  if (r.window.enabled) {
    const days = r.window.days.length === 7 ? 'every day' : r.window.days.map((d) => WEEKDAYS[d]).join(', ')
    out.push(`Sends ${r.window.from}–${r.window.to}, ${days}${r.outside === 'skip' ? ' (else skipped)' : ''}`)
  }
  if (r.activeFrom || r.activeTill)
    out.push(
      r.activeFrom && r.activeTill
        ? `Active ${shortDate(r.activeFrom)} – ${shortDate(r.activeTill)}`
        : r.activeFrom
          ? `Active from ${shortDate(r.activeFrom)}`
          : `Active till ${shortDate(r.activeTill!)}`,
    )
  if (r.repeat === 'once') out.push('Each one comes in only once')
  if (r.dailyLimit) out.push(`At most ${r.dailyLimit} message${r.dailyLimit === 1 ? '' : 's'} a day each`)
  if (r.gapHours !== 24) out.push(r.gapHours ? `Same step again after ${r.gapHours} h` : 'Same step may repeat any time')
  if (r.stopIf.length) out.push(`Stops if: ${r.stopIf.map((k) => STOP_RULE_SHORT[k]).join(', ')}`)
  return out
}
const STOP_RULE_SHORT: Record<FlowStopRule, string> = {
  stage_changed: 'stage changes',
  won: 'Won',
  opted_out: 'opt-out',
  replied: 'reply',
}

/** How a Start brings leads in, in a line: "New lead · Stage change", "Every day at 10:00", "Run now" */
export function startSummary(d: Pick<StepData, 'trigger' | 'events' | 'schedule'> & { fields?: string[] }, audience: FlowAudience = 'leads'): string {
  const everyone = `every live ${AUDIENCE_LOOK[audience].noun}`
  if (d.trigger === 'manual') return `When you press Run now: ${everyone}`
  if (d.trigger === 'schedule') {
    const at = d.schedule.at ? new Date(d.schedule.at) : null
    if (!at || Number.isNaN(at.getTime())) return 'On a schedule: pick the time'
    const time = at.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })
    const when =
      d.schedule.recurrence === 'once'
        ? `Once, ${at.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} ${time}`
        : d.schedule.recurrence === 'weekly'
          ? `Every ${d.schedule.weekdays.length ? d.schedule.weekdays.map((w) => WEEKDAYS[w]).join(', ') : 'week'} at ${time}`
          : d.schedule.recurrence === 'monthly'
            ? `Every month on day ${at.getDate()} at ${time}`
            : `Every day at ${time}`
    return `${when}${scheduleEndText(d.schedule)}: ${everyone}`
  }
  const short: Record<FlowEvent, string> = {
    lead_created: 'New lead',
    stage_changed: 'Stage change',
    re_enquired: 'Re-enquiry',
    lead_assigned: audience === 'counsellors' ? 'A lead is assigned to them' : 'Lead assigned',
    lead_updated: d.fields?.length ? `Details updated (${d.fields.map(fieldLabel).join(', ')})` : 'Details updated (any field)',
    partner_created: 'New partner lead',
    partner_stage_changed: 'Partner stage change',
  }
  const events = AUDIENCE_EVENTS[audience].filter((e) => d.events.includes(e))
  return events.length ? `When: ${events.map((e) => short[e]).join(' · ')}` : 'When: pick an event'
}

/** The lead fields a "Lead details updated" Start can watch, as the server names them (custom: customFields.<key>) */
export const LEAD_UPDATE_FIELD_LABELS: Record<string, string> = {
  firstName: 'First name',
  lastName: 'Last name',
  mobile: 'Mobile',
  altMobile: 'Alternate mobile',
  email: 'Email',
  city: 'City',
  state: 'State',
  country: 'Country',
  programInterest: 'Program / course',
  source: 'Lead source',
  cohort: 'Cohort',
  track: 'Track',
  status: 'Status',
  tags: 'Tags',
  consent: 'Consent',
  utm: 'UTM',
  referral: 'Referral',
}
export const fieldLabel = (key: string) => LEAD_UPDATE_FIELD_LABELS[key] ?? key.replace(/^customFields\./, '')

/**
 * The answer a new link gets: the first of the step's answers with no link yet (a Split: Branch 1, Branch 2 …,
 * Otherwise), else the first one again (it can be switched on the link)
 */
export function nextBranch(used: (FlowBranch | null)[], answers: FlowBranch[]): FlowBranch {
  return answers.find((a) => !used.includes(a)) ?? answers[0]
}

/** "Wait for stage change" in a line: "2 days with no change", "no time limit" */
export function waitChangeLabel(d: Pick<StepData, 'amount' | 'unit'>): string {
  const minutes = waitMinutes(d)
  return minutes ? `at most ${delayLabel(minutes)}` : 'no time limit'
}

/** A side of a step card, where its + buttons sit */
export type Side = 'top' | 'right' | 'bottom' | 'left'

/**
 * Links made from a card's + : the left + works on the steps *before* this one (the other step links into it),
 * the top, right and bottom + on the steps *after* it (it links into the other step).
 */
export const linksIn = (side: Side) => side === 'left'

/** What the canvas cards need besides their own data */
export interface WorkflowLookups {
  /** who the workflow is for */
  audience: FlowAudience
  templates: Record<FlowChannel, Map<string, MessageTemplate>>
  fields: FilterField[]
  /** server errors per step key, field keys relative to the step ("sms.variables.0", "conditions" …) */
  errors: Record<string, Record<string, string>>
  /** the + buttons show only when the user may edit */
  editable: boolean
  /** Rules → hours before one Send step may reach the same person again (0 = no check) */
  gapHours: number
  /** the step a link is being picked for (after "Connect to a step"), else null */
  linkingFrom: string | null
  /** + → a kind: a new step of that kind on that side, already linked */
  onAddStep: (from: string, side: Side, kind: FlowNodeType) => void
  /** + → Connect to a step: the next card clicked gets linked */
  onStartLink: (from: string, side: Side) => void
  /** the × on a link: removes that link (the steps stay) */
  onRemoveLink: (edgeId: string) => void
  /** the answer on a link out of a Split or a Wait for stage change: sets the answer it follows */
  onSetBranch: (edgeId: string, branch: FlowBranch) => void
  /** the bin on a card: removes that step and its links */
  onDeleteStep: (id: string) => void
}
export const WorkflowContext = createContext<WorkflowLookups>({
  audience: 'leads',
  templates: { sms: new Map(), whatsapp: new Map(), email: new Map() },
  fields: [],
  errors: {},
  editable: false,
  gapHours: 24,
  linkingFrom: null,
  onAddStep: () => {},
  onStartLink: () => {},
  onRemoveLink: () => {},
  onSetBranch: () => {},
  onDeleteStep: () => {},
})

type Point = { x: number; y: number }

/** The side of the card at `at` that faces the card at `toward` (the one the link between them should use). */
export function facingSide(at: Point, toward: Point): Side {
  const dx = toward.x - at.x
  const dy = toward.y - at.y
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left'
  return dy >= 0 ? 'bottom' : 'top'
}

/**
 * The link a + makes between the card it sits on (`from`, the + on `side`) and another card: it leaves `from`
 * from that very side and meets the other card on the side facing `from`. The left + links the other card into
 * `from`, the others link `from` into the other card. Handle ids are the side names (see StepCard).
 */
export function plusLink(from: { id: string; position: Point }, side: Side, other: { id: string; position: Point }) {
  const otherSide = facingSide(other.position, from.position)
  return linksIn(side)
    ? { source: other.id, target: from.id, sourceHandle: otherSide, targetHandle: side }
    : { source: from.id, target: other.id, sourceHandle: side, targetHandle: otherSide }
}

/** A saved link knows only its two steps: draw it between the sides of the two cards that face each other. */
export function facingHandles(source: Point, target: Point) {
  return { sourceHandle: facingSide(source, target), targetHandle: facingSide(target, source) }
}

/** The side panel's width: dragged by its left edge, remembered in the browser */
export const PANEL_MIN = 352
export const PANEL_DEFAULT = 416
const PANEL_MAX = 800
export const PANEL_WIDTH_KEY = 'workflow.panelWidth'

/** A panel width kept between PANEL_MIN and the smaller of 800 px and 60% of the window, so the canvas stays usable */
export function clampPanelWidth(width: number, viewport: number): number {
  const max = Math.max(PANEL_MIN, Math.min(PANEL_MAX, Math.round(viewport * 0.6)))
  if (!Number.isFinite(width)) return Math.min(PANEL_DEFAULT, max)
  return Math.round(Math.min(max, Math.max(PANEL_MIN, width)))
}

/** Card size and spacing on the canvas, for placing a step next to another without overlapping */
const STEP_GAP_X = 320
const STEP_GAP_Y = 260

/**
 * Where a new step added from `from`'s + on `side` goes: one card-width (or height) away on that side. When that
 * spot is taken it moves on, down for left / right (siblings stack in a column) and right for top / bottom.
 */
export function placeBeside(from: Point, side: Side, taken: Point[]) {
  const step = { top: { x: 0, y: -STEP_GAP_Y }, right: { x: STEP_GAP_X, y: 0 }, bottom: { x: 0, y: STEP_GAP_Y }, left: { x: -STEP_GAP_X, y: 0 } }[side]
  const shift = side === 'left' || side === 'right' ? { x: 0, y: STEP_GAP_Y } : { x: STEP_GAP_X, y: 0 }
  const free = (p: Point) => !taken.some((t) => Math.abs(t.x - p.x) < STEP_GAP_X - 20 && Math.abs(t.y - p.y) < STEP_GAP_Y - 20)
  let spot = { x: from.x + step.x, y: from.y + step.y }
  for (let i = 0; i < 50 && !free(spot); i++) spot = { x: spot.x + shift.x, y: spot.y + shift.y }
  return spot
}
