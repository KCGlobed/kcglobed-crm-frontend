import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { toast } from 'sonner'
import { useCpBulkOptionsQuery, useCpBulkPreviewMutation, useCpBulkSendMutation } from '../../services/consultantsApi'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { Checkbox, FormField, Input, Select } from '../../components/ui/fields'
import { EmailPreview } from '../../components/email/EmailPreview'
import { dltMarkers, dltVariableCount, variableErrors } from '../../lib/smsTemplate'
import { sendOptionLabel, waVariableCount } from '../../lib/whatsappFormat'
import { parseApiError } from '../../lib/utils'
import { DltVariableFields } from '../leads/DltVariableFields'
import type { CpBulkAudience, CpBulkPreview } from '../../types/consultants'

type Channel = 'sms' | 'email' | 'whatsapp'
const LABELS: Record<Channel, string> = { sms: 'SMS', email: 'Email', whatsapp: 'WhatsApp' }

/**
 * Channel Partners › Communication phase 3: one template to the leads ticked on Partner Leads (or every lead the
 * filters match), now or at a scheduled time — between 9 am and 9 pm, like a student bulk send. "Check recipients"
 * shows who it reaches and who is left out (opted out, no valid mobile / email) with a sample before anything goes.
 */
export function CpBulkSendModal({ audience, who, onClose }: { audience: CpBulkAudience; who: string; onClose: () => void }) {
  const { data: optionsData, isLoading: loading } = useCpBulkOptionsQuery()
  const [check, { isLoading: checking }] = useCpBulkPreviewMutation()
  const [send, { isLoading: sending }] = useCpBulkSendMutation()
  const [channel, setChannel] = useState<Channel>('whatsapp')
  const [template, setTemplate] = useState('')
  const [variables, setVariables] = useState<string[]>([])
  const [name, setName] = useState('')
  const [schedule, setSchedule] = useState(false)
  const [when, setWhen] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [shown, setShown] = useState<CpBulkPreview | null>(null)
  const options = optionsData?.data
  const templates = options?.templates.filter((t) => t.channel === channel) ?? []
  const fields = options?.fields.map((f) => ({ value: f.key, label: f.label })) ?? []
  const label = LABELS[channel]

  const reset = () => {
    setShown(null)
    setErrors({})
  }
  const chooseChannel = (c: Channel) => {
    setChannel(c)
    setTemplate('')
    setVariables([])
    reset()
  }
  const chooseTemplate = (id: string) => {
    setTemplate(id)
    reset()
    const t = templates.find((x) => x._id === id)
    const count = !t ? 0 : t.channel === 'sms' ? dltVariableCount(t.body) : t.channel === 'whatsapp' ? waVariableCount(t.body) : 0
    setVariables(Array.from({ length: count }, () => ''))
  }
  const body = () => ({
    channel,
    template,
    audience,
    ...(channel !== 'email' ? { variables: variables.map((v) => v.trim()) } : {}),
    ...(name.trim() ? { name: name.trim() } : {}),
    ...(schedule && when ? { scheduledAt: new Date(when).toISOString() } : {}),
  })

  const onCheck = async () => {
    // a lead field is filled (and checked against its DLT tag) per recipient on the server
    const local: Record<string, string> = variableErrors(variables, templates.find((x) => x._id === template)?.body ?? '', channel)
    if (Object.keys(local).length) return setErrors(local)
    try {
      const res = await check(body()).unwrap()
      setShown(res.data)
      setErrors({})
    } catch (err) {
      const { message, errors: fe } = parseApiError(err)
      setErrors(fe)
      toast.error(message)
    }
  }

  const onSend = async () => {
    if (sending) return
    try {
      const res = await send(body()).unwrap()
      toast.success(res.data.campaign.status === 'scheduled' && schedule ? `${label} bulk send scheduled` : `${label} bulk send started`, {
        description: 'Its report: Communication → Bulk sends → Channel Partners',
      })
      onClose()
    } catch (err) {
      const { message, errors: fe } = parseApiError(err)
      setErrors(fe)
      setShown(null)
      toast.error(message)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="Send bulk message"
      description={`To ${who} · between 9 am and 9 pm only`}
      footer={
        shown ? (
          <>
            <Button variant="outline" onClick={() => setShown(null)} disabled={sending}>
              Back
            </Button>
            <Button onClick={onSend} loading={sending} disabled={!shown.final} data-testid="cp-bulk-confirm">
              {schedule ? `Schedule for ${shown.final} lead${shown.final === 1 ? '' : 's'}` : `Send to ${shown.final} lead${shown.final === 1 ? '' : 's'}`}
            </Button>
          </>
        ) : (
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={onCheck} loading={checking} disabled={!template || (schedule && !when)} data-testid="cp-bulk-check">
              Check recipients
            </Button>
          </>
        )
      }
    >
      <div className="space-y-3" data-testid="cp-bulk-send">
        {!shown && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Channel" required>
                <Select value={channel} aria-label="Channel" onChange={(e) => chooseChannel(e.target.value as Channel)}>
                  {(['whatsapp', 'sms', 'email'] as const).map((c) => (
                    <option key={c} value={c}>
                      {LABELS[c]}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField
                label="Template"
                required
                error={errors.template}
                hint={!loading && !templates.length ? `No ${label} template is set to Use for: Channel Partners or Both yet` : undefined}
              >
                <Select value={template} aria-label="Template" disabled={loading} onChange={(e) => chooseTemplate(e.target.value)}>
                  <option value="">{loading ? 'Loading…' : 'Choose…'}</option>
                  {templates.map((t) => (
                    <option key={t._id} value={t._id}>
                      {channel === 'whatsapp' ? sendOptionLabel(t) : t.name}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>
            {template && channel !== 'email' && variables.length > 0 && (
              <DltVariableFields
                variables={variables}
                errors={errors}
                onChange={(i, v) => setVariables((vs) => vs.map((x, j) => (j === i ? v : x)))}
                perRecipient
                customText={channel !== 'sms'}
                leadFields={fields}
                savedTexts={options?.savedTexts ?? []}
                markers={channel === 'sms' ? dltMarkers(templates.find((x) => x._id === template)?.body) : undefined}
              />
            )}
            <FormField label="Name" hint="Shown in Bulk sends; left empty, the channel, template and time name it">
              <Input value={name} maxLength={150} onChange={(e) => setName(e.target.value)} placeholder="e.g. MoU reminder · December" />
            </FormField>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <Checkbox checked={schedule} onChange={(e) => setSchedule(e.target.checked)} /> Schedule for later
            </label>
            {schedule && (
              <FormField label="Send at" required error={errors.scheduledAt} hint="Between 9 am and 9 pm">
                <Input type="datetime-local" aria-label="Send at" value={when} onChange={(e) => setWhen(e.target.value)} />
              </FormField>
            )}
          </>
        )}
        {shown && (
          <>
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4" data-testid="cp-bulk-counts">
              {[
                ['Selected', shown.selected],
                ['Opted out', shown.excluded.optedOut],
                [channel === 'email' ? 'No valid email' : 'No valid mobile', shown.excluded.invalid],
                ['Will get it', shown.final],
              ].map(([k, v]) => (
                <div key={k} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <p className="text-[11px] uppercase tracking-wide text-slate-500">{k}</p>
                  <p className="text-lg font-semibold text-slate-800">{v}</p>
                </div>
              ))}
            </div>
            {!shown.final && (
              <p className="flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5" /> Nobody is left to send to after the exclusions.
              </p>
            )}
            {shown.sample && (
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <p className="mb-1 text-[11px] text-slate-500">
                  Sample · {shown.sample.name} ({shown.sample.leadNo}) · to {shown.sample.to}
                </p>
                {channel === 'email' ? (
                  <>
                    <p className="mb-2 text-sm font-medium text-slate-800">{shown.sample.subject}</p>
                    <EmailPreview html={shown.sample.body} height="16rem" />
                  </>
                ) : (
                  <p className="whitespace-pre-wrap text-sm text-slate-800">{shown.sample.body}</p>
                )}
              </div>
            )}
            {schedule && when && <p className="text-xs text-slate-600">Goes out at {new Date(when).toLocaleString()}.</p>}
          </>
        )}
      </div>
    </Modal>
  )
}
