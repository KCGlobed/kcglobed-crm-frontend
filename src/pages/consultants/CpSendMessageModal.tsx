import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { toast } from 'sonner'
import { useCpMessageOptionsQuery, useCpPreviewMessageMutation, useCpSendMessageMutation } from '../../services/consultantsApi'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { Checkbox, FormField, Input, Select } from '../../components/ui/fields'
import { EmailEditor } from '../../components/email/EmailEditor'
import { EmailPreview } from '../../components/email/EmailPreview'
import { AttachmentList } from '../../components/email/AttachmentList'
import { WhatsAppTemplateMessage } from '../../components/whatsapp/TemplatePreview'
import { dltMarkers, fillTemplateVariables, leadFieldOf, resolveDltVariables, variableErrors } from '../../lib/smsTemplate'
import { sendOptionLabel } from '../../lib/whatsappFormat'
import { parseApiError } from '../../lib/utils'
import { DltVariableFields } from '../leads/DltVariableFields'
import type { CpLeadDetail, CpMessagePreview } from '../../types/consultants'

export type CpChannel = 'sms' | 'email' | 'whatsapp'
const LABELS: Record<CpChannel, string> = { sms: 'SMS', email: 'Email', whatsapp: 'WhatsApp' }

/**
 * Channel Partners › Communication: one SMS / email / WhatsApp to a consultant lead, with a template marked
 * "Use for: Channel Partners" or "Both". SMS and WhatsApp values are typed or picked from the lead's fields, then
 * reviewed; an email's subject and text can be changed and the lead's documents (the MoU …) attached. Replies to
 * an email reach the sender.
 */
export function CpSendMessageModal({ lead, channel, onClose }: { lead: CpLeadDetail; channel: CpChannel; onClose: () => void }) {
  const { data: optionsData, isLoading: loading } = useCpMessageOptionsQuery(lead._id)
  const [preview, { isLoading: previewing }] = useCpPreviewMessageMutation()
  const [send, { isLoading: sending }] = useCpSendMessageMutation()
  const [template, setTemplate] = useState('')
  const [shown, setShown] = useState<CpMessagePreview | null>(null)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [previewingBody, setPreviewingBody] = useState(false)
  const [documents, setDocuments] = useState<string[]>([])
  const [variables, setVariables] = useState<string[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [reviewing, setReviewing] = useState(false)
  // opted out of this channel (phase 2): only a transactional message, once the sender ticks the confirmation
  const [sendAnyway, setSendAnyway] = useState(false)
  const optedOut = !!shown?.optedOut
  const confirmed = !optedOut || sendAnyway
  // phase 3: send it later (any hour); never for an opted-out consultant
  const [schedule, setSchedule] = useState(false)
  const [when, setWhen] = useState('')
  const scheduleReady = !schedule || !!when
  const options = optionsData?.data
  const label = LABELS[channel]
  const templated = channel !== 'email'
  const to = options?.to[channel] ?? null
  const templates = options?.templates.filter((t) => t.channel === channel) ?? []
  const fields = options?.fields.map((f) => ({ value: f.key, label: f.label })) ?? []
  const fieldLabel = (key: string) => fields.find((f) => f.value === key)?.label ?? key
  const tags = channel === 'sms' && shown ? dltMarkers(shown.body) : undefined
  const text = shown ? fillTemplateVariables(shown.body, resolveDltVariables(variables, options?.leadValues, tags), channel) : ''
  const chosenMb = (options?.documents ?? []).filter((d) => documents.includes(d._id)).reduce((sum, d) => sum + d.size, 0) / (1024 * 1024)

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

  /** SMS / WhatsApp: check the values, then show the final text for confirmation. */
  const review = () => {
    const local: Record<string, string> = variableErrors(variables, shown?.body ?? '', channel)
    const resolved = resolveDltVariables(variables, options?.leadValues, tags)
    variables.forEach((v, i) => {
      const field = leadFieldOf(v)
      if (field && !resolved[i])
        local[`variables.${i}`] = options?.leadValues?.[field]
          ? `This lead's ${fieldLabel(field)} does not fit {#${tags?.[i] ?? 'var'}#}`
          : `This lead has no ${fieldLabel(field)}`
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
          ...(channel === 'email' ? { subject, body, documents } : { variables: variables.map((v) => v.trim()) }),
          ...(optedOut ? { sendAnyway } : {}),
          ...(schedule && when ? { scheduledAt: new Date(when).toISOString() } : {}),
        },
      }).unwrap()
      if (res.data.status === 'failed') {
        toast.error(res.data.error ?? `${label} failed`)
        if (templated) return setReviewing(false)
      } else
        toast.success(res.data.status === 'scheduled' ? `${label} scheduled for ${new Date(when).toLocaleString()}` : `${label} ${res.data.status}`)
      onClose()
    } catch (err) {
      const { message, errors: fe } = parseApiError(err)
      setErrors(fe)
      if (Object.keys(fe).length) setReviewing(false)
      toast.error(message)
    }
  }

  const toggleDocument = (id: string, on: boolean) => setDocuments((ds) => (on ? [...ds, id] : ds.filter((d) => d !== id)))

  return (
    <Modal
      open
      onClose={onClose}
      size={channel === 'email' ? '2xl' : 'lg'}
      title={`Send ${label}`}
      description={`To ${lead.name}${lead.firmName ? ` (${lead.firmName})` : ''} · ${to ?? (channel === 'email' ? 'no valid email' : 'no valid mobile')}`}
      footer={
        templated && reviewing ? (
          <>
            <Button variant="outline" onClick={() => setReviewing(false)} disabled={sending}>
              Back
            </Button>
            <Button onClick={onSend} loading={sending} disabled={!shown?.to || !confirmed || !scheduleReady}>
              {schedule ? 'Confirm & Schedule' : `Confirm & Send ${label}`}
            </Button>
          </>
        ) : (
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            {templated ? (
              <Button onClick={review} disabled={!shown?.to || previewing || !confirmed || !scheduleReady}>
                Review
              </Button>
            ) : (
              <Button
                onClick={onSend}
                loading={sending}
                disabled={!shown?.to || !subject.trim() || !body.trim() || !confirmed || !scheduleReady}
              >
                {schedule ? 'Schedule Email' : 'Send Email'}
              </Button>
            )}
          </>
        )
      }
    >
      <div className="space-y-3" data-testid="cp-send-message">
        <FormField
          label="Template"
          required
          error={errors.template}
          hint={
            !loading && !templates.length
              ? `No ${label} template is set to Use for: Channel Partners or Both yet (Communication → Templates)`
              : channel === 'sms'
                ? 'Only DLT-approved SMS templates are listed'
                : channel === 'whatsapp'
                  ? 'Only templates Meta approved are listed'
                  : undefined
          }
        >
          <Select value={template} disabled={reviewing || loading} aria-label="Template" onChange={(e) => choose(e.target.value)}>
            <option value="">{loading ? 'Loading…' : 'Choose…'}</option>
            {templates.map((t) => (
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
        {shown?.to && !optedOut && (
          <div className="flex flex-wrap items-center gap-3 text-sm text-slate-700">
            <label className="flex items-center gap-2">
              <Checkbox checked={schedule} disabled={reviewing} onChange={(e) => setSchedule(e.target.checked)} data-testid="cp-send-schedule" />
              Schedule for later
            </label>
            {schedule && (
              <Input
                type="datetime-local"
                aria-label="Send at"
                className="!w-auto"
                value={when}
                disabled={reviewing}
                onChange={(e) => setWhen(e.target.value)}
              />
            )}
          </div>
        )}
        {optedOut && shown?.to && (
          <label className="flex items-start gap-2 rounded-lg border border-amber-200 px-3 py-2 text-xs text-slate-700" data-testid="cp-send-anyway">
            <Checkbox className="mt-0.5" checked={sendAnyway} disabled={reviewing} onChange={(e) => setSendAnyway(e.target.checked)} />
            <span>
              This is a transactional message (the MoU, documents, an answer to their question), not marketing. Send it anyway.
            </span>
          </label>
        )}
        {shown && templated && !reviewing && (
          <DltVariableFields
            variables={variables}
            errors={errors}
            onChange={setVariable}
            customText={channel !== 'sms'}
            leadFields={fields}
            savedTexts={options?.savedTexts ?? []}
            markers={tags}
          />
        )}
        {shown && templated && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="mb-1 text-[11px] text-slate-500">
              {reviewing ? 'Final message' : 'Preview'} · To {to ?? 'no mobile'} ·{' '}
              {channel === 'whatsapp'
                ? `Template ${shown.template.waTemplateName ?? '?'} · ${shown.template.waLanguage ?? 'en'}`
                : `DLT ${shown.template.dltTemplateId} · Sender ${shown.template.senderId}`}{' '}
              · {text.length} chars
            </p>
            {channel === 'whatsapp' ? (
              <WhatsAppTemplateMessage template={shown.template} body={text} />
            ) : (
              <p className="whitespace-pre-wrap text-sm text-slate-800">{text}</p>
            )}
          </div>
        )}
        {shown && channel === 'email' && (
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center gap-3 border-b border-slate-200 px-3 py-1.5 text-sm">
              <span className="w-16 shrink-0 text-slate-500">To</span>
              <span className="truncate text-slate-800">
                {lead.name} &lt;{to ?? 'no email'}&gt;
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
            {!!shown.template.attachments?.length && (
              <div className="border-b border-slate-200 px-3 py-1">
                <AttachmentList attachments={shown.template.attachments} readOnly />
              </div>
            )}
            {!!options?.documents.length && (
              <div className="border-b border-slate-200 px-3 py-2 text-sm">
                <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-slate-500">Attach from Documents</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {options.documents.map((d) => (
                    <label key={d._id} className="flex items-center gap-1.5 text-slate-700">
                      <Checkbox checked={documents.includes(d._id)} onChange={(e) => toggleDocument(d._id, e.target.checked)} />
                      {d.typeLabel} · {d.name}
                    </label>
                  ))}
                </div>
                {(errors.documents || chosenMb > options.maxAttachmentMb) && (
                  <p className="mt-1 text-[11px] text-red-600">{errors.documents ?? `Attachments can total at most ${options.maxAttachmentMb} MB`}</p>
                )}
              </div>
            )}
            {previewingBody ? (
              <EmailPreview html={body} height="24rem" className="rounded-none border-0" />
            ) : (
              <EmailEditor frameless value={body} onChange={setBody} placeholders={shown.template.placeholders ?? []} height="24rem" />
            )}
            <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500">
              <span>{previewingBody ? 'As the partner will see it.' : 'Placeholders are already filled for this lead. Replies come to your email.'}</span>
              <button type="button" className="font-medium text-brand-600 hover:underline" onClick={() => setPreviewingBody((v) => !v)}>
                {previewingBody ? 'Back to editing' : 'Preview'}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
