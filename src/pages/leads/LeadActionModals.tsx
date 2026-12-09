import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { toast } from 'sonner'
import { useAddLeadNoteMutation, useAssignLeadMutation, useBulkAssignMutation, useFilterFieldsQuery } from '../../services/leadsApi'
import {
  useListMessageTemplatesQuery,
  usePreviewLeadMessageMutation,
  useSendLeadMessageMutation,
} from '../../services/messagingApi'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { FormField, Input, Select, Textarea } from '../../components/ui/fields'
import { parseApiError } from '../../lib/utils'
import { EmailEditor } from '../../components/email/EmailEditor'
import { EmailPreview } from '../../components/email/EmailPreview'
import { AttachmentList } from '../../components/email/AttachmentList'
import { LEAD_FIELD_LABELS, dltMarkers, fillTemplateVariables, leadFieldOf, resolveDltVariables, variableErrors } from '../../lib/smsTemplate'
import { sendOptionLabel, waSendable } from '../../lib/whatsappFormat'
import { WhatsAppTemplateMessage } from '../../components/whatsapp/TemplatePreview'
import type { Lead, MessageAsset, MessagePreview } from '../../types/models'
import { DltVariableFields } from './DltVariableFields'
import { ownerLabel, useAssignableOwners } from './leadSelection'

const UNASSIGNED = '__unassigned__'

/** GL-13 single assign / reassign: new owner (anyone who can own leads) + reason. */
export function AssignLeadModal({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const assignable = useAssignableOwners()
  const { data: meta } = useFilterFieldsQuery()
  const [owner, setOwner] = useState('')
  const [reason, setReason] = useState('')
  const [assign, { isLoading }] = useAssignLeadMutation()
  // "Unassigned": the same server path as Leads → bulk Assign (open follow-ups cancelled, old owner told)
  const [bulkAssign, { isLoading: unassigning }] = useBulkAssignMutation()
  const unassign = owner === UNASSIGNED
  const reasons = meta?.data.assignReasons ?? ['New allocation', 'Workload', 'Leave', 'Language', 'Performance', 'Other']

  const onSave = async () => {
    try {
      if (unassign) {
        await bulkAssign({ leadIds: [lead._id], owners: [], unassign: true, reason }).unwrap()
        toast.success('Lead unassigned')
      } else {
        await assign({ id: lead._id, owner, reason }).unwrap()
        toast.success('Lead assigned')
      }
      onClose()
    } catch (err) {
      toast.error(parseApiError(err).message)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={lead.owner ? 'Reassign lead' : 'Assign lead'}
      description={lead.owner ? `Now with ${lead.owner.name}. Open follow-ups move to the new counsellor.` : 'From the Unassigned pool'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={onSave} loading={isLoading || unassigning} disabled={!owner || !reason}>
            {unassign ? 'Unassign' : 'Save'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <FormField
          label="Assign to"
          required
          hint={assignable.length ? undefined : 'Nobody can be assigned yet — users need View on the Leads module.'}
        >
          <Select value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option value="">Choose…</option>
            {/* always listed; a lead with no owner is already unassigned, so there it cannot be picked */}
            <option value={UNASSIGNED} disabled={!lead.owner}>
              {lead.owner ? 'Unassigned (remove owner)' : 'Unassigned (already unassigned)'}
            </option>
            {assignable
              .filter((u) => u._id !== lead.owner?._id)
              .map((u) => (
                <option key={u._id} value={u._id}>
                  {ownerLabel(u)}
                </option>
              ))}
          </Select>
        </FormField>
        <FormField label="Reason" required>
          <Select value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Choose…</option>
            {reasons.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </Select>
        </FormField>
        {unassign && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            The lead will have no owner. Its open follow-ups are cancelled, {lead.owner?.name ?? 'the owner'} is told, and a
            lead from a round-robin source goes back to the Unassigned pool.
          </p>
        )}
      </div>
    </Modal>
  )
}

/**
 * GL-22 per-lead send: template → preview with real values → (email: edit) → send.
 * SMS and WhatsApp templates carry variables ({#var#} markers / {{n}} parameters): each value is typed
 * here or picked from the lead's fields (name, lead ID, counsellor …), the preview fills them live,
 * and a review step shows the final text and number before the gateway is called.
 */
export function SendMessageModal({ lead, channel, onClose }: { lead: Lead; channel: 'sms' | 'email' | 'whatsapp'; onClose: () => void }) {
  const { data: templates } = useListMessageTemplatesQuery({ channel, active: true, useFor: 'leads' })
  const [preview, { isLoading: previewing }] = usePreviewLeadMessageMutation()
  const [send, { isLoading: sending }] = useSendLeadMessageMutation()
  const [template, setTemplate] = useState('')
  const [shown, setShown] = useState<MessagePreview | null>(null)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [previewingBody, setPreviewingBody] = useState(false) // email: show the rendered email instead of the editor
  const [attachments, setAttachments] = useState<MessageAsset[]>([]) // email: the template's files, changeable per send
  const [variables, setVariables] = useState<string[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [reviewing, setReviewing] = useState(false)
  // Schedule: the message waits on the server (Activity Log → Scheduled) and goes out at this time
  const [schedule, setSchedule] = useState(false)
  const [when, setWhen] = useState('')
  const scheduleReady = !schedule || !!when
  // Opted out of this channel: only a transactional message, sent now, once the sender ticks the confirmation
  const [sendAnyway, setSendAnyway] = useState(false)
  const optedOut = !!shown?.optedOut
  const confirmed = !optedOut || sendAnyway
  const whenText = when ? new Date(when).toLocaleString() : ''
  const label = channel === 'sms' ? 'SMS' : channel === 'whatsapp' ? 'WhatsApp' : 'Email'
  const templated = channel !== 'email' // SMS and WhatsApp: the approved text is fixed, values fill its markers
  // SMS: the template's DLT tags ({#num#}, {#urg#} …) in order, each with its own rule
  const tags = channel === 'sms' && shown ? dltMarkers(shown.body) : undefined
  const smsText = shown ? fillTemplateVariables(shown.body, resolveDltVariables(variables, shown.leadValues, tags), channel) : ''

  const choose = async (id: string) => {
    setTemplate(id)
    setShown(null)
    setVariables([])
    setErrors({})
    setReviewing(false)
    setSendAnyway(false)
    if (!id) return
    try {
      const res = await preview({ id: lead._id, template: id }).unwrap()
      setShown(res.data)
      setSubject(res.data.subject ?? '')
      setBody(res.data.body)
      setAttachments(res.data.template.attachments ?? [])
      setVariables(Array.from({ length: res.data.variableCount ?? 0 }, () => ''))
      if (res.data.optedOut) setSchedule(false)
    } catch (err) {
      toast.error(parseApiError(err).message)
    }
  }

  const setVariable = (i: number, value: string) => {
    setVariables((vs) => vs.map((v, j) => (j === i ? value : v)))
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== `variables.${i}`)))
  }

  /** SMS: check the typed values, then show the final text for confirmation. */
  const review = () => {
    const local: Record<string, string> = variableErrors(variables, shown?.body ?? '', channel)
    const resolved = resolveDltVariables(variables, shown?.leadValues, tags)
    variables.forEach((v, i) => {
      const field = leadFieldOf(v)
      if (field && !resolved[i])
        local[`variables.${i}`] = shown?.leadValues?.[field]
          ? `This lead's ${LEAD_FIELD_LABELS[field] ?? field} does not fit {#${tags?.[i] ?? 'var'}#}`
          : `This lead has no ${LEAD_FIELD_LABELS[field] ?? field}`
    })
    if (Object.keys(local).length) return setErrors(local)
    setReviewing(true)
  }

  const onSend = async () => {
    if (sending) return // a second click while the request is in flight must not send twice
    try {
      const res = await send({
        id: lead._id,
        body: {
          template,
          channel,
          ...(channel === 'email' ? { subject, body, attachments: attachments.map((a) => a._id) } : { variables: variables.map((v) => v.trim()) }),
          ...(schedule && when ? { scheduledAt: new Date(when).toISOString() } : {}),
          ...(optedOut ? { sendAnyway } : {}),
        },
      }).unwrap()
      if (res.data.status === 'failed') {
        toast.error(res.data.error ?? `${label} failed`)
        if (templated) return setReviewing(false) // keep the typed values so the send can be corrected
      } else toast.success(res.data.status === 'scheduled' ? `${label} scheduled for ${whenText}` : `${label} ${res.data.status}`)
      onClose()
    } catch (err) {
      const { message, errors: fe } = parseApiError(err)
      setErrors(fe)
      if (Object.keys(fe).length) setReviewing(false)
      toast.error(message)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size={channel === 'email' ? '2xl' : 'lg'}
      title={`Send ${label}`}
      description={`To ${channel === 'email' ? lead.email ?? 'no email' : lead.mobile ?? 'no mobile'}`}
      footer={
        templated && reviewing ? (
          <>
            <Button variant="outline" onClick={() => setReviewing(false)} disabled={sending}>
              Back
            </Button>
            <Button onClick={onSend} loading={sending} disabled={!shown || !shown.to || !scheduleReady || !confirmed}>
              {schedule ? 'Confirm & Schedule' : `Confirm & Send ${label}`}
            </Button>
          </>
        ) : templated ? (
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={review} disabled={!shown || !shown.to || previewing || !scheduleReady || !confirmed}>
              Review
            </Button>
          </>
        ) : (
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={onSend} loading={sending} disabled={!shown || !shown.to || !scheduleReady || !confirmed}>
              {schedule ? `Schedule ${label}` : `Send ${label}`}
            </Button>
          </>
        )
      }
    >
      <div className="space-y-3">
        <FormField
          label="Template"
          required
          hint={
            channel === 'sms'
              ? 'Only DLT-approved SMS templates can be sent'
              : channel === 'whatsapp'
                ? 'Only templates Meta approved are listed'
                : undefined
          }
        >
          <Select value={template} disabled={reviewing} onChange={(e) => choose(e.target.value)}>
            <option value="">Choose…</option>
            {templates?.data.filter(waSendable).map((t) => (
              <option key={t._id} value={t._id}>
                {channel === 'whatsapp' ? sendOptionLabel(t) : t.name}
              </option>
            ))}
          </Select>
        </FormField>
        {previewing && <p className="text-xs text-slate-500">Preparing preview…</p>}
        {shown?.warning && (
          <p className="flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <AlertTriangle className="h-3.5 w-3.5" /> {shown.warning}
          </p>
        )}
        {optedOut && shown?.to && (
          <label className="flex items-start gap-2 rounded-lg border border-amber-200 px-3 py-2 text-xs text-slate-700">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={sendAnyway}
              disabled={reviewing}
              onChange={(e) => setSendAnyway(e.target.checked)}
            />
            <span>
              This is a transactional message (fees, documents, an answer to their question), not marketing. Send it anyway.
              It goes out now; a lead who opted out cannot be scheduled.
            </span>
          </label>
        )}
        {shown && templated && !reviewing && (
          <DltVariableFields variables={variables} errors={errors} onChange={setVariable} customText={channel !== 'sms'} markers={tags} />
        )}
        {shown && templated && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="mb-1 text-[11px] text-slate-500">
              {reviewing ? 'Final message' : 'Preview'} · To {lead.mobile ?? 'no mobile'} ·{' '}
              {channel === 'whatsapp'
                ? `Template ${shown.template.waTemplateName ?? '?'} · ${shown.template.waLanguage ?? 'en'}`
                : `DLT ${shown.template.dltTemplateId} · Sender ${shown.template.senderId}`}{' '}
              · {smsText.length} chars
            </p>
            {channel === 'whatsapp' ? (
              <WhatsAppTemplateMessage template={shown.template} body={smsText} />
            ) : (
              <p className="whitespace-pre-wrap text-sm text-slate-800">{smsText}</p>
            )}
          </div>
        )}
        {shown && channel === 'sms' && (shown.template.dltType === 'explicit' || shown.template.dltType === 'promo') && (
          <p className="text-xs text-slate-500">
            {shown.template.dltType === 'explicit' ? 'Explicit (promotional)' : 'Promotional'} DLT template: operators deliver it between 10 am and 9 pm only, and not to DND numbers without consent.
          </p>
        )}
        {templated && reviewing && (
          <p className="text-xs text-slate-500">
            {schedule
              ? `Check the number and the text. Confirm & Schedule keeps it until ${whenText}; cancel it any time from Activity Log → Scheduled.`
              : `Check the number and the text. Confirm & Send hands it to ${channel === 'whatsapp' ? 'WhatsApp' : 'the SMS gateway'} right away.`}
          </p>
        )}
        {shown && channel === 'email' && (
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center gap-3 border-b border-slate-200 px-3 py-1.5 text-sm">
              <span className="w-16 shrink-0 text-slate-500">To</span>
              <span className="truncate text-slate-800">
                {[lead.firstName, lead.lastName].filter(Boolean).join(' ')} &lt;{lead.email ?? 'no email'}&gt;
              </span>
            </div>
            <div className="flex items-center gap-3 border-b border-slate-200 px-3 py-1.5 text-sm">
              <span className="w-16 shrink-0 text-slate-500">Subject</span>
              <input
                className="min-w-0 flex-1 border-0 bg-transparent p-0 text-sm text-slate-800 focus:outline-none focus:ring-0"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                maxLength={200}
                aria-label="Subject"
              />
            </div>
            <div className="border-b border-slate-200 px-3 py-1">
              <AttachmentList attachments={attachments} onChange={setAttachments} />
            </div>
            {previewingBody ? (
              <EmailPreview html={body} height="24rem" className="rounded-none border-0" />
            ) : (
              <EmailEditor frameless value={body} onChange={setBody} placeholders={shown.template.placeholders ?? []} height="24rem" savedTexts />
            )}
            <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500">
              <span>{previewingBody ? 'As the lead will see it.' : 'Edit the text, add images or a button; placeholders are already filled for this lead.'}</span>
              <button type="button" className="font-medium text-brand-600 hover:underline" onClick={() => setPreviewingBody((v) => !v)}>
                {previewingBody ? 'Back to editing' : 'Preview'}
              </button>
            </div>
          </div>
        )}
        {shown && !optedOut && !(templated && reviewing) && (
          <>
            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-1.5">
                <input type="radio" checked={!schedule} onChange={() => setSchedule(false)} /> Send Now
              </label>
              <label className="flex items-center gap-1.5">
                <input type="radio" checked={schedule} onChange={() => setSchedule(true)} /> Schedule
              </label>
            </div>
            {schedule && (
              <FormField
                label="Date & Time"
                required
                hint={
                  channel === 'sms' && (shown.template.dltType === 'explicit' || shown.template.dltType === 'promo')
                    ? 'Explicit / promotional DLT templates are delivered between 10 am and 9 pm only'
                    : 'Goes out from the server at this time; cancel it any time from Activity Log → Scheduled'
                }
              >
                <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
              </FormField>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}

/** Header "Add Note" (GL-35): up to 2,000 characters. */
export function AddNoteModal({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const [body, setBody] = useState('')
  const [add, { isLoading }] = useAddLeadNoteMutation()
  return (
    <Modal
      open
      onClose={onClose}
      title="Add Note"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={isLoading}
            disabled={!body.trim()}
            onClick={async () => {
              try {
                await add({ id: lead._id, body: body.trim() }).unwrap()
                toast.success('Note added')
                onClose()
              } catch (err) {
                toast.error(parseApiError(err).message)
              }
            }}
          >
            Save Note
          </Button>
        </>
      }
    >
      <Textarea rows={5} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="What happened on this lead?" />
      <p className="mt-1 text-right text-[11px] text-slate-400">{body.length} / 2,000</p>
    </Modal>
  )
}
