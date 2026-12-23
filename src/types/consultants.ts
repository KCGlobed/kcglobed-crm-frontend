/** Channel Partners (backend apps.consultants, /api/v1/consultants): consultant leads, apart from the student leads. */

import type { CallProofFile, MessageTemplate, SavedText } from './models'

export type CpStageType = 'open' | 'won' | 'closed'
export type CpFollowUpView = 'today' | 'overdue' | 'upcoming' | 'completed'

export interface CpPerson {
  _id: string
  name: string
}

export interface CpSubStage {
  _id: string
  name: string
  isActive: boolean
  requiresRemark: boolean
  /** a document type key (CpMeta / documents types) that must be on the lead first */
  requiredDocument: string | null
  /** only users with Approve on Channel Partners › Leads may record it */
  needsApproval: boolean
  /** Is a student, not a consultant — the move to student Leads comes in phase 2 */
  movesToStudent: boolean
  /** Lead Stages list only: recorded on some lead (can be deactivated, not deleted) */
  used?: boolean
}

export interface CpStage {
  _id: string
  name: string
  type: CpStageType
  color: string | null
  order: number
  isActive: boolean
  /** a call logged here did not connect (Not Connected); enough in a row → Dropped */
  countsAsAttempt: boolean
  /** the stage opens only once this sub-stage was recorded (Documentation ← Countersigned by GCC School) */
  entrySubStage: string | null
  subStages: CpSubStage[]
  /** Lead Stages list only */
  leadCount?: number
  used?: boolean
}

export interface CpStageRef {
  _id: string
  name: string
  type: CpStageType
  color: string | null
}

export interface CpSource {
  _id: string
  name: string
  isActive: boolean
}

/** Channel Partners › Custom Fields: extra lead fields (their own table, never the student custom fields). */
export type CpCustomFieldKind = 'text' | 'number' | 'date' | 'select' | 'boolean'
export interface CpCustomField {
  _id: string
  /** how a lead stores its value; never changes, even when the label does */
  key: string
  label: string
  type: CpCustomFieldKind
  /** a Dropdown's choices */
  options: string[]
  isActive: boolean
  sortOrder: number
}
export interface CpCustomFieldType {
  value: CpCustomFieldKind
  label: string
}
export interface CpCustomFieldBody {
  label: string
  type: CpCustomFieldKind
  options?: string[]
}
/** a stored value: text, a number, an ISO date (YYYY-MM-DD), a Dropdown option or true / false */
export type CpCustomValue = string | number | boolean

export interface CpSettings {
  maxAttempts: number
  /** the sub-stage a lead goes to when the attempts run out */
  dropSubStage: string | null
  /** Support handover: a lead entering this stage goes to the Support team, in turn */
  supportStage?: string | null
  /** …this team; none = the handover is off */
  supportTeam?: string | null
  supportTeamName?: string | null
  supportEnabled?: boolean
}

/** Support handover: the caller's side of a handed-over lead (null before the handover). The sales side only views
 *  it and sees its records up to the handover; the support side works it and sees its records from the handover on. */
export type CpHandoverView = 'sales' | 'support' | 'both' | null

export interface CpMeta {
  /** active stages with their active sub-stages, in order */
  stages: CpStage[]
  sources: CpSource[]
  /** the partnership team in the caller's scope: who leads can be assigned to. `support`: in the Support team, who
   *  take handed-over leads only (Support handover) */
  owners: (CpPerson & { support?: boolean })[]
  businessTypes: string[]
  /** Additional Details dropdowns: Active / Inactive, Paid / FOC, A / B / C */
  partnerStatuses: string[]
  financeTypes: string[]
  partnerCategories: string[]
  /** Custom Fields switched on, in their order */
  customFields: CpCustomField[]
  customFieldTypes: CpCustomFieldType[]
  followUpTypes: { value: string; label: string }[]
  settings: CpSettings
  canApprove: boolean
}

export interface CpLead {
  _id: string
  leadNo: string
  name: string
  firmName: string | null
  mobile: string
  altMobile: string | null
  email: string | null
  city: string | null
  state: string | null
  businessType: string | null
  teamSize: number | null
  studentsPerYear: number | null
  website: string | null
  /** Additional Details (null = not set); Partner Current Status is not the stage's `status` */
  partnerStatus: string | null
  financeType: string | null
  partnerCategory: string | null
  /** Custom Fields: key → value (a key missing = not set) */
  customFields?: Record<string, CpCustomValue>
  source: CpSource | null
  stage: CpStageRef
  subStage: { _id: string; name: string } | null
  stageChangedAt: string | null
  status: CpStageType
  /** Onboarded: no more stage changes */
  locked: boolean
  nextFollowUpAt: string | null
  /** calls in a row that did not connect */
  attempts: number
  owner: CpPerson | null
  assignedAt: string | null
  /** Support handover: the support person working the lead since `handedOverAt` (the owner stays the sales owner) */
  supportOwner?: CpPerson | null
  handedOverAt?: string | null
  handedOverBy?: CpPerson | null
  /** the caller's side of it; `readOnly`: the sales side, which only views a handed-over lead */
  handoverView?: CpHandoverView
  readOnly?: boolean
  lastActivityAt: string | null
  createdVia: 'manual' | 'import'
  createdBy: CpPerson | null
  createdAt: string
  updatedAt: string
  /** Communication phase 2: the channels the consultant opted out of (STOP, the email's Unsubscribe link) */
  optedOut?: Record<'sms' | 'email' | 'whatsapp', boolean>
}

export interface CpCall {
  _id: string
  connected: boolean
  remark: string | null
  calledAt: string
  calledBy: CpPerson | null
  stage: string | null
  subStage: string | null
  /** Log Call → "Call made": the duration entered and its proofs (calls logged before have none) */
  durationSeconds?: number | null
  screenshot?: CallProofFile | null
  recording?: CallProofFile | null
}

export interface CpLeadDetail extends CpLead {
  recentCalls: CpCall[]
  /** GCC portal login first sent (Onboarding › Partner login created / the button); null = not yet */
  credentialsSentAt?: string | null
  callCount: number
  /** the same mobile / email is on a student lead: flagged, never merged */
  studentDuplicate: { leadNo: string } | null
}

export interface CpLeadListParams {
  page?: number
  page_size?: number
  search?: string
  stage?: string
  subStage?: string
  source?: string
  status?: string
  /** 'me' | 'unassigned' | user id */
  owner?: string
  followUp?: 'overdue' | 'today' | 'none'
  createdFrom?: string
  createdTo?: string
  /** the leads behind a Target Manager number (a stage / sub-stage target) */
  target?: string
  /** Additional Details: a dropdown value (comma-separated for several), `none` = not set */
  partnerStatus?: string
  financeType?: string
  partnerCategory?: string
  /** Support handover: yes = handed over to Support, no = not */
  handover?: 'yes' | 'no'
  /** Filters: a JSON list of {field, op, value} conditions on any lead field (all must match) */
  filters?: string
  sort_by?: 'createdAt' | 'nextFollowUpAt' | 'lastActivityAt' | 'name' | 'leadNo'
  sort_order?: 'asc' | 'desc'
}

export interface CpStageCounts {
  byStage: Record<string, number>
  total: number
}

export interface CpDuplicateCheck {
  consultant: { _id: string; leadNo: string; name: string; stage: string; owner?: string } | null
  student: { leadNo: string } | null
}

export interface CpLogBody {
  /** false: a stage update without a call (default true) */
  call?: boolean
  stage: string
  subStage?: string | null
  remark?: string
  /** ISO; required for an Open stage, in the future */
  nextFollowUpAt?: string | null
  followUpType?: string
  followUpNotes?: string
  /** "Call made": the duration (required, 0 = did not connect), the screenshot (required) and the recording (optional),
   *  uploaded first */
  durationSeconds?: number
  screenshotIds?: string[]
  recordingId?: string | null
}

export interface CpFollowUp {
  _id: string
  type: string
  typeLabel: string
  dueAt: string
  status: 'open' | 'done' | 'cancelled'
  isOverdue: boolean
  notes: string | null
  outcome: string | null
  assignee: CpPerson
  completedAt: string | null
  completedBy: CpPerson | null
  createdBy: CpPerson | null
  createdAt: string
  lead: { _id: string; leadNo: string; name: string; firmName: string | null; mobile: string; stage: CpStageRef; subStage: string | null }
}

export type CpFollowUpSummary = Record<CpFollowUpView, number>

export interface CpNote {
  _id: string
  body: string
  createdBy: CpPerson | null
  createdAt: string
}

export interface CpDocument {
  _id: string
  type: string
  typeLabel: string
  fileName: string
  contentType: string
  size: number
  uploadedBy?: string
  uploadedAt: string
  deletedAt?: string
  deletedBy?: string
}

/** Partner Profile tab (the Admission Consultant & Teacher registration form); every value optional */
export interface CpProfileValues {
  firstName: string | null
  lastName: string | null
  mobile: string | null
  email: string | null
  altEmail: string | null
  address: string | null
  landmark: string | null
  city: string | null
  state: string | null
  pinCode: string | null
  country: string | null
  orgType: CpOrgType | null
  legalName: string | null
  tradeName: string | null
  officialEmail: string | null
  website: string | null
  officePhone: string | null
  gstNumber: string | null
  /** Company and Partnership only */
  panNumber: string | null
  tanNumber: string | null
  /** Company only */
  cinNumber: string | null
  regAddress: string | null
  regLandmark: string | null
  regCity: string | null
  regState: string | null
  regPinCode: string | null
  regCountry: string | null
}

export type CpOrgType = 'company' | 'partnership' | 'sole_proprietor'

export interface CpProfile {
  /** false: never saved; the values are the lead's own details pre-filled */
  saved: boolean
  values: CpProfileValues
  /** how many of the required authorised-person fields are filled, out of `required` */
  complete: number
  required: number
  updatedAt: string | null
  updatedBy: { _id: string; name: string } | null
  orgTypes: { value: CpOrgType; label: string }[]
}

/** Pricing Structure: the payout per admission by programme, and its terms (the partner's own, or the default) */
export interface CpPricingProgramme {
  programme: string
  qualification: string | null
  amount: number
}

export interface CpPricingValues {
  programmes: CpPricingProgramme[]
  applicableTo: string | null
  /** YYYY-MM-DD */
  effectiveFrom: string | null
  definedBy: string | null
  payoutBasis: string | null
  payoutDue: string | null
  taxes: string | null
}

export interface CpPricing extends CpPricingValues {
  currency: 'INR'
  /** true: this partner's own pricing; false: the default */
  custom: boolean
  canEdit: boolean
  updatedAt: string | null
  updatedBy: { _id: string; name: string } | null
}

export interface CpDocuments {
  documents: CpDocument[]
  types: { type: string; label: string }[]
  accept: string[]
  maxMb: number
}

export interface CpActivity {
  _id: string
  type: string
  title: string
  description: string | null
  data: Record<string, unknown> | null
  actorName: string | null
  createdAt: string
  /** Support handover: whose part of the lead it is (null before the handover and for the handover entry) */
  phase?: 'sales' | 'support' | null
}

export interface CpFieldChange {
  _id: string
  field: string
  label: string
  oldValue: string | null
  newValue: string | null
  changedBy: string | null
  changedAt: string
}

export interface CpImportResult {
  total: number
  created: number
  duplicates: { row: number; mobile: string; reason: string }[]
  invalid: { row: number; errors: string[] }[]
  /** added, and flagged: the same mobile / email is on a student lead */
  alsoInStudentLeads: number
  owner: string | null
}

/** Bulk Upload with column mapping: what the file's columns and values become (POST leads/import/preview). */
export type CpImportColumnStatus = 'mapped' | 'unmapped' | 'skipped'
export interface CpImportColumn {
  header: string
  /** the lead field it is mapped to */
  field: string | null
  status: CpImportColumnStatus
  filled: number
  distinct: number
  /** its distinct values (up to 50): the sample, and a new Dropdown's options */
  values: string[]
  /** the type a new custom field for it would most likely be */
  suggestedType?: CpCustomFieldKind
}
export interface CpImportField {
  key: string
  label: string
  required: boolean
  /** matched value by value (Source and the Additional Details dropdowns) */
  lookup: boolean
  hint: string | null
  /** a Custom Field (key custom.<key>) with its type and options */
  custom?: boolean
  type?: CpCustomFieldKind
  options?: string[]
}
export interface CpImportValue {
  text: string
  count: number
  /** the option with the same name, if any */
  match: string | null
  /** chosen on the page: `choice` is the option, null = leave empty */
  decided: boolean
  choice: string | null
}
export interface CpImportPreview {
  headers: string[]
  /** lead field → Excel column */
  mapping: Record<string, string>
  skipped: string[]
  columns: CpImportColumn[]
  unmapped: string[]
  fields: CpImportField[]
  /** per mapped lookup field: what a value can become */
  options: Record<string, { value: string; label: string }[]>
  values: Record<string, { items: CpImportValue[]; total: number; restEmpty: boolean }>
  /** per mapped lookup field: values with no match and no choice yet */
  unresolved: Record<string, number>
  totalRows: number
  rows: { row: number; values: Record<string, string>; errors: string[]; duplicate: string | null; alsoStudent: boolean }[]
}
/** The whole file checked with the page's choices; nothing added (POST leads/import/validate). */
export interface CpImportValidation extends Omit<CpImportResult, 'created'> {
  toAdd: number
}

export interface CpStageList {
  stages: CpStage[]
  settings: CpSettings
  documentTypes: Record<string, string>
  /** Settings → Support handover: the active teams */
  supportTeams?: CpPerson[]
}

export interface CpStageLogEntry {
  _id: string
  at: string
  actor: string
  action: string
  summary: string | null
  before: unknown
  after: unknown
}

// ---------------------------------------------------------------- Target Manager (phase 2)

/** stage: leads reaching a stage · sub_stage: leads reaching a sub-stage · calls: calls logged */
export type CpTargetMeasure = 'stage' | 'sub_stage' | 'calls'
export type CpTargetStatus = 'active' | 'completed' | 'cancelled' | 'expired'

/**
 * A partnership executive's goal between startAt and endAt. A stage / sub-stage target counts leads that reached that
 * point in the range while the assignee owned them and have not gone back to an earlier stage since; a calls target
 * counts the calls they logged.
 */
export interface CpTarget {
  _id: string
  assignee: CpPerson
  measure: CpTargetMeasure
  measureLabel: string
  /** the stage counted (a sub-stage target: the sub-stage's stage); null for calls */
  stage: CpPerson | null
  subStage: CpPerson | null
  /** "Meeting", "Countersigned by GCC School (MoU Process)", "Calls logged" */
  goalLabel: string
  targetCount: number
  /** live while active, frozen once closed */
  achieved: number
  /** achieved ÷ targetCount × 100, can exceed 100 */
  percent: number
  description: string | null
  startAt: string
  endAt: string
  status: CpTargetStatus
  closedAt: string | null
  assignedBy: CpPerson | null
  createdAt: string
  updatedAt: string
}

export interface CpTargetOptions {
  measures: { value: CpTargetMeasure; label: string }[]
  stages: { _id: string; name: string; type: CpStageType; subStages: { _id: string; name: string }[] }[]
  /** the partnership team the caller may assign to */
  assignees: CpPerson[]
  /** assignee id → goals already running ("calls", "stage:<id>", "sub_stage:<id>"): one active target per goal */
  busy: Record<string, string[]>
}

export interface CpTargetBody {
  assignee: string
  measure: CpTargetMeasure
  stage?: string | null
  subStage?: string | null
  targetCount: number
  description?: string
  startAt: string
  endAt: string
}

export interface CpTargetListParams {
  page?: number
  page_size?: number
  /** default active; 'all' for every status */
  status?: CpTargetStatus | 'all'
  assignee?: string
  measure?: CpTargetMeasure
  search?: string
}

/** Channel Partners › Communication: an SMS / email / WhatsApp sent to a consultant lead from its page, or (direction
 *  "in") the consultant's WhatsApp reply. */
export interface CpMessage {
  _id: string
  lead: string
  channel: 'sms' | 'email' | 'whatsapp'
  /** out: sent from the CRM; in: the consultant's WhatsApp reply (`to` is then their number) */
  direction?: 'in' | 'out'
  template?: string
  to: string
  subject?: string
  body: string
  /** sent | delivered | undelivered | failed | bounced; received (a reply) */
  status: string
  error?: string
  /** the failure in plain words (DND, wrong number …) */
  reason?: string
  /** email: the files that went with it */
  attachments?: string[]
  sentBy?: string
  sentAt?: string
  deliveredAt?: string
  /** WhatsApp: the consultant opened it */
  readAt?: string
  /** phase 3: a send for later (status scheduled until then); a bulk send's recipient */
  scheduledAt?: string
  campaign?: string
  createdAt: string
}

/** What the Send message window offers for one lead. */
export interface CpMessageOptions {
  /** Channel Partners and Both templates that can go out now, every channel */
  templates: MessageTemplate[]
  /** what a variable's "lead field" can be on a consultant lead */
  fields: { key: string; label: string }[]
  leadValues: Record<string, string | null>
  savedTexts: SavedText[]
  /** the lead's documents an email can carry */
  documents: { _id: string; name: string; type: string; typeLabel: string; size: number }[]
  /** where each channel would go; null = no valid mobile / email */
  to: Record<'sms' | 'email' | 'whatsapp', string | null>
  maxAttachmentMb: number
}

export interface CpMessagePreview {
  channel: 'sms' | 'email' | 'whatsapp'
  template: MessageTemplate
  to: string | null
  subject?: string | null
  body: string
  variableCount: number
  /** the consultant opted out of this channel: only a transactional message, once the sender confirms it */
  optedOut?: boolean
  warning?: string
}

export interface CpSendMessageBody {
  template: string
  channel: 'sms' | 'email' | 'whatsapp'
  variables?: string[]
  subject?: string
  body?: string
  /** email: ids of the lead's documents to attach */
  documents?: string[]
  /** an opted-out consultant: the sender confirmed it is a transactional message */
  sendAnyway?: boolean
  /** phase 3: send it later (ISO); not for an opted-out consultant */
  scheduledAt?: string
}

/** Phase 3: who a bulk send goes to — the ticked leads, or every lead the Partner Leads filters match. */
export type CpBulkAudience = { leadIds: string[] } | { selectAll: true; filters: Record<string, string> }

export interface CpBulkBody {
  name?: string
  channel: 'sms' | 'email' | 'whatsapp'
  template: string
  variables?: string[]
  audience: CpBulkAudience
  scheduledAt?: string
}

export interface CpBulkPreview {
  selected: number
  final: number
  excluded: { optedOut: number; invalid: number; duplicate: number }
  channel: 'sms' | 'email' | 'whatsapp'
  template: MessageTemplate
  sample: { to: string | null; leadNo: string; name: string; subject?: string | null; body: string } | null
}

/** A Channel Partners bulk send with where its messages stand. */
export interface CpCampaign {
  _id: string
  name: string
  channel: 'sms' | 'email' | 'whatsapp'
  template?: string
  /** scheduled | sending | done | cancelled */
  status: string
  scheduledAt?: string
  startedAt?: string
  finishedAt?: string
  counts: { selected?: number; final?: number; excluded?: { optedOut: number; invalid: number; duplicate: number } }
  createdBy?: string
  createdAt: string
  report: Record<string, number>
  /** the student report's columns; null = the channel cannot report it (N/A) */
  metrics: Record<string, number | null>
  stalled: boolean
  failures?: { leadId: string; lead: string; name: string; to: string; status: string; reason?: string; detail: string }[]
}

/** A stage automation: a template that goes out when a lead reaches a stage (and sub-stage), now or later. */
export interface CpAutomation {
  _id: string
  name: string
  channel: 'sms' | 'email' | 'whatsapp'
  template: { _id: string; name: string } | null
  stage: { _id: string; name: string }
  subStage: { _id: string; name: string } | null
  delayMinutes: number
  variables: string[]
  isActive: boolean
  sentCount: number
  lastSentAt?: string
  createdBy?: string
  updatedBy?: string
  updatedAt: string
}

export interface CpAutomationBody {
  name: string
  channel: 'sms' | 'email' | 'whatsapp'
  template: string
  stage: string
  subStage?: string | null
  delayMinutes: number
  variables?: string[]
  isActive: boolean
}

/** One message of a consultant lead's WhatsApp chat (both directions). */
export interface CpChatMessage {
  _id: string
  direction: 'in' | 'out'
  body: string
  status: string
  error?: string
  template?: string
  sentBy?: string
  sentAt: string
  deliveredAt?: string
  /** out: the consultant opened it (blue ticks) */
  readAt?: string
  reason?: string
  createdAt: string
}

/** The consultant lead's WhatsApp chat (Channel Partners › Communication phase 2). */
export interface CpWhatsAppChat {
  to: string | null
  optedOut: boolean
  /** typed replies are allowed until then (24 h after the consultant's last message); null = templates only */
  windowOpenUntil: string | null
  canSendText: boolean
  unread: number
  messages: CpChatMessage[]
}
