import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Pencil, Plus, Square, Trash2, TriangleAlert, Zap } from 'lucide-react'
import { toast } from 'sonner'
import {
  useCpAutomationsQuery,
  useCpBulkOptionsQuery,
  useCpCampaignQuery,
  useCpCampaignsQuery,
  useCpCancelCampaignMutation,
  useCpDeleteAutomationMutation,
  useCpMetaQuery,
  useCpSaveAutomationMutation,
} from '../../services/consultantsApi'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog, EmptyState, ErrorState, Skeleton } from '../../components/ui/feedback'
import { Checkbox, FormField, Input, Select } from '../../components/ui/fields'
import { Modal } from '../../components/ui/Modal'
import { PageHeader } from '../../components/ui/misc'
import { dltVariableCount } from '../../lib/smsTemplate'
import { sendOptionLabel, waVariableCount } from '../../lib/whatsappFormat'
import { formatDateTime, parseApiError } from '../../lib/utils'
import { DltVariableFields } from '../leads/DltVariableFields'
import type { CpAutomation, CpCampaign } from '../../types/consultants'
import { CP_LEADS_PATH } from './cpShared'
import { CpTabs } from './CpTabs'

type Tab = 'bulk' | 'automations'
type Channel = 'sms' | 'email' | 'whatsapp'
const TABS: { key: Tab; label: string }[] = [
  { key: 'bulk', label: 'Bulk sends' },
  { key: 'automations', label: 'Automations' },
]
const CHANNEL_NAMES: Record<Channel, string> = { sms: 'SMS', email: 'Email', whatsapp: 'WhatsApp' }
const STATUS_TONES: Record<string, 'green' | 'amber' | 'red' | 'slate' | 'blue'> = {
  done: 'green', sending: 'blue', scheduled: 'amber', cancelled: 'slate',
}

/** "30 min", "2 h", "1 day 3 h" — an automation's wait. */
function delayText(minutes: number): string {
  if (!minutes) return 'Straight away'
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const mins = minutes % 60
  return [days && `${days} day${days > 1 ? 's' : ''}`, hours && `${hours} h`, mins && `${mins} min`].filter(Boolean).join(' ') + ' later'
}

const num = (v: number | null | undefined) => (v === null || v === undefined ? 'N/A' : v)

// ---------------------------------------------------------------- bulk sends

function CampaignDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, isLoading } = useCpCampaignQuery(id, { pollingInterval: 15_000 })
  const [cancel, { isLoading: stopping }] = useCpCancelCampaignMutation()
  const c = data?.data
  const stop = async () => {
    try {
      await cancel(id).unwrap()
      toast.success(c?.status === 'scheduled' ? 'Bulk send cancelled' : 'Bulk send stopped')
    } catch (err) {
      toast.error(parseApiError(err).message)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={c?.name ?? 'Bulk send'}
      description={c ? `${CHANNEL_NAMES[c.channel]} · ${c.template ?? '—'} · by ${c.createdBy ?? '—'}` : undefined}
      footer={
        c && (c.status === 'scheduled' || c.status === 'sending') ? (
          <Button variant="outline" className="text-red-600" onClick={stop} loading={stopping} data-testid="cp-campaign-stop">
            <Square className="h-3.5 w-3.5" /> {c.status === 'scheduled' ? 'Cancel' : 'Stop'}
          </Button>
        ) : undefined
      }
    >
      {isLoading || !c ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <div className="space-y-3" data-testid="cp-campaign-detail">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <Badge tone={STATUS_TONES[c.status] ?? 'slate'}>{c.status}</Badge>
            {c.scheduledAt && <span>For {formatDateTime(c.scheduledAt)}</span>}
            {c.finishedAt && <span>· Finished {formatDateTime(c.finishedAt)}</span>}
            {c.stalled && <span className="text-amber-700">· Interrupted: it continues on the next scheduler run</span>}
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            {[
              ['Selected', c.counts.selected ?? 0],
              ['Left out', (c.counts.selected ?? 0) - (c.counts.final ?? 0)],
              ['Sent', num(c.metrics.totalSent)],
              ['Delivered', num(c.metrics.delivered)],
              ['Read', num(c.metrics.read)],
              ['Pending', num(c.metrics.sent)],
              ['Failed', (c.metrics.failed ?? 0) + (c.metrics.undelivered ?? 0) + (c.metrics.bounced ?? 0)],
              ['Cancelled', num(c.metrics.cancelled)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <p className="text-[11px] uppercase tracking-wide text-slate-500">{k}</p>
                <p className="text-lg font-semibold text-slate-800">{v}</p>
              </div>
            ))}
          </div>
          {c.counts.excluded && (c.counts.excluded.optedOut > 0 || c.counts.excluded.invalid > 0) && (
            <p className="text-xs text-slate-500">
              Left out: {c.counts.excluded.optedOut} opted out, {c.counts.excluded.invalid} with no valid {c.channel === 'email' ? 'email' : 'mobile'}
              {c.counts.excluded.duplicate ? `, ${c.counts.excluded.duplicate} repeated` : ''}.
            </p>
          )}
          {!!c.failures?.length && (
            <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-1.5">Lead</th>
                    <th className="px-3 py-1.5">To</th>
                    <th className="px-3 py-1.5">Why</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {c.failures.map((f) => (
                    <tr key={`${f.leadId}-${f.status}`}>
                      <td className="px-3 py-1.5 text-slate-700">
                        {f.name} <span className="text-slate-400">{f.lead}</span>
                      </td>
                      <td className="px-3 py-1.5 text-slate-600">{f.to}</td>
                      <td className="px-3 py-1.5 text-red-600" title={f.detail}>
                        {f.reason ?? f.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}

function BulkSendsTab() {
  const { data, isLoading, isError, error, refetch } = useCpCampaignsQuery(undefined, { pollingInterval: 30_000 })
  const [open, setOpen] = useState<string | null>(null)
  if (isLoading) return <Skeleton className="h-48 w-full" />
  if (isError) return <ErrorState message={parseApiError(error).message} onRetry={refetch} error={error} />
  if (!data?.data.length)
    return <EmptyState title="No Bulk Sends Yet" description="Tick leads on Partner Leads (or filter them) and use Send message / Bulk message." />
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full text-left text-sm" data-testid="cp-campaigns">
        <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-2">Bulk send</th>
            <th className="px-4 py-2">Status</th>
            <th className="px-4 py-2">When</th>
            <th className="px-4 py-2 text-right">Leads</th>
            <th className="px-4 py-2 text-right">Sent</th>
            <th className="px-4 py-2 text-right">Delivered</th>
            <th className="px-4 py-2 text-right">Failed</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {data.data.map((c: CpCampaign) => (
            <tr key={c._id} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpen(c._id)}>
              <td className="px-4 py-2">
                <p className="font-medium text-slate-800">{c.name}</p>
                <p className="text-xs text-slate-500">
                  {CHANNEL_NAMES[c.channel]} · {c.template ?? '—'} · {c.createdBy ?? '—'}
                </p>
              </td>
              <td className="px-4 py-2">
                <Badge tone={STATUS_TONES[c.status] ?? 'slate'}>{c.status}</Badge>
              </td>
              <td className="whitespace-nowrap px-4 py-2 text-xs text-slate-600">{formatDateTime(c.startedAt ?? c.scheduledAt ?? c.createdAt)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{c.counts.final ?? 0}</td>
              <td className="px-4 py-2 text-right tabular-nums">{num(c.metrics.totalSent)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{num(c.metrics.delivered)}</td>
              <td className="px-4 py-2 text-right tabular-nums text-red-600">
                {(c.metrics.failed ?? 0) + (c.metrics.undelivered ?? 0) + (c.metrics.bounced ?? 0)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {open && <CampaignDetail id={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

// ---------------------------------------------------------------- automations

const UNITS = [
  { value: 1, label: 'minutes' },
  { value: 60, label: 'hours' },
  { value: 1440, label: 'days' },
]

function AutomationForm({ automation, onClose }: { automation: CpAutomation | null; onClose: () => void }) {
  const { data: optionsData } = useCpBulkOptionsQuery()
  const { data: metaData } = useCpMetaQuery()
  const [save, { isLoading: saving }] = useCpSaveAutomationMutation()
  const initialUnit = automation && automation.delayMinutes % 1440 === 0 && automation.delayMinutes ? 1440
    : automation && automation.delayMinutes % 60 === 0 && automation.delayMinutes ? 60 : 1
  const [name, setName] = useState(automation?.name ?? '')
  const [channel, setChannel] = useState<Channel>(automation?.channel ?? 'whatsapp')
  const [template, setTemplate] = useState(automation?.template?._id ?? '')
  const [stage, setStage] = useState(automation?.stage._id ?? '')
  const [subStage, setSubStage] = useState(automation?.subStage?._id ?? '')
  const [unit, setUnit] = useState(initialUnit)
  const [amount, setAmount] = useState(String(automation ? automation.delayMinutes / initialUnit : 0))
  const [variables, setVariables] = useState<string[]>(automation?.variables ?? [])
  const [active, setActive] = useState(automation?.isActive ?? true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const options = optionsData?.data
  const stages = metaData?.data.stages ?? []
  const templates = options?.templates.filter((t) => t.channel === channel) ?? []
  const subs = stages.find((s) => s._id === stage)?.subStages.filter((s) => s.isActive) ?? []
  const fields = options?.fields.map((f) => ({ value: f.key, label: f.label })) ?? []

  const chooseTemplate = (id: string) => {
    setTemplate(id)
    const t = templates.find((x) => x._id === id)
    const count = !t ? 0 : t.channel === 'sms' ? dltVariableCount(t.body) : t.channel === 'whatsapp' ? waVariableCount(t.body) : 0
    setVariables(Array.from({ length: count }, () => ''))
  }

  const submit = async () => {
    const delay = Math.round((Number(amount) || 0) * unit)
    try {
      await save({
        id: automation?._id,
        body: { name, channel, template, stage, subStage: subStage || null, delayMinutes: delay, isActive: active,
          ...(channel !== 'email' ? { variables: variables.map((v) => v.trim()) } : {}) },
      }).unwrap()
      toast.success(automation ? 'Automation saved' : 'Automation added')
      onClose()
    } catch (err) {
      const { message, errors: fe } = parseApiError(err)
      setErrors(fe)
      toast.error(message)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={automation ? 'Edit automation' : 'Add automation'}
      description="When a partner lead reaches the stage (Add Lead, Log Call, Update stage), the template goes out."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={saving} disabled={!name.trim() || !template || !stage} data-testid="cp-automation-save">
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-3" data-testid="cp-automation-form">
        <FormField label="Name" required error={errors.name}>
          <Input value={name} maxLength={150} onChange={(e) => setName(e.target.value)} placeholder="e.g. MoU sent · WhatsApp" />
        </FormField>
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="When the lead reaches" required error={errors.stage}>
            <Select value={stage} aria-label="Stage" onChange={(e) => (setStage(e.target.value), setSubStage(''))}>
              <option value="">Choose a stage…</option>
              {stages.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Sub-stage" error={errors.subStage} hint="Leave on Any for every sub-stage of the stage">
            <Select value={subStage} aria-label="Sub-stage" disabled={!subs.length} onChange={(e) => setSubStage(e.target.value)}>
              <option value="">Any</option>
              {subs.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Channel" required>
            <Select value={channel} aria-label="Channel" onChange={(e) => (setChannel(e.target.value as Channel), setTemplate(''), setVariables([]))}>
              {(['whatsapp', 'sms', 'email'] as const).map((c) => (
                <option key={c} value={c}>
                  {CHANNEL_NAMES[c]}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Template" required error={errors.template}>
            <Select value={template} aria-label="Template" onChange={(e) => chooseTemplate(e.target.value)}>
              <option value="">Choose…</option>
              {templates.map((t) => (
                <option key={t._id} value={t._id}>
                  {channel === 'whatsapp' ? sendOptionLabel(t) : t.name}
                </option>
              ))}
            </Select>
          </FormField>
        </div>
        {channel !== 'email' && variables.length > 0 && (
          <DltVariableFields
            variables={variables}
            errors={errors}
            onChange={(i, v) => setVariables((vs) => vs.map((x, j) => (j === i ? v : x)))}
            perRecipient
            customText={channel !== 'sms'}
            leadFields={fields}
            savedTexts={options?.savedTexts ?? []}
          />
        )}
        <FormField label="Send" error={errors.delayMinutes} hint="0 = straight away; up to 30 days later">
          <div className="flex gap-2">
            <Input type="number" min={0} aria-label="Delay" className="w-28" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <Select value={unit} aria-label="Delay unit" className="w-36" onChange={(e) => setUnit(Number(e.target.value))}>
              {UNITS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label} later
                </option>
              ))}
            </Select>
          </div>
        </FormField>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <Checkbox checked={active} onChange={(e) => setActive(e.target.checked)} /> On
        </label>
        <p className="text-xs text-slate-500">
          Never sent twice to the same lead within 24 hours, never to a channel the partner opted out of. A delayed send is
          skipped if the lead has moved on from the stage by then. Bulk uploads do not trigger it.
        </p>
      </div>
    </Modal>
  )
}

function AutomationsTab({ onAdd, onEdit }: { onAdd: () => void; onEdit: (a: CpAutomation) => void }) {
  const { data, isLoading, isError, error, refetch } = useCpAutomationsQuery()
  const [save] = useCpSaveAutomationMutation()
  const [remove, { isLoading: deleting }] = useCpDeleteAutomationMutation()
  const [toDelete, setDeleting] = useState<CpAutomation | null>(null)
  if (isLoading) return <Skeleton className="h-48 w-full" />
  if (isError) return <ErrorState message={parseApiError(error).message} onRetry={refetch} error={error} />
  const toggle = async (a: CpAutomation) => {
    try {
      await save({ id: a._id, body: { isActive: !a.isActive } }).unwrap()
    } catch (err) {
      toast.error(parseApiError(err).message)
    }
  }
  const onDelete = async () => {
    if (!toDelete) return
    try {
      await remove(toDelete._id).unwrap()
      toast.success('Automation deleted')
      setDeleting(null)
    } catch (err) {
      toast.error(parseApiError(err).message)
    }
  }
  if (!data?.data.length)
    return (
      <EmptyState
        title="No Automations Yet"
        description="Send a template on its own when a partner lead reaches a stage — the MoU email on MoU Sent, a welcome on Onboarded."
        action={
          <Button size="sm" onClick={onAdd}>
            <Plus className="h-3.5 w-3.5" /> Add automation
          </Button>
        }
      />
    )
  return (
    <>
      <ul className="space-y-2" data-testid="cp-automations">
        {data.data.map((a) => (
          <li key={a._id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
              <Zap className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium text-slate-800">
                {a.name} {!a.isActive && <Badge tone="slate">Off</Badge>}
              </p>
              <p className="text-xs text-slate-500">
                On <b>{a.stage.name}</b>
                {a.subStage ? ` › ${a.subStage.name}` : ''} · {CHANNEL_NAMES[a.channel]} · {a.template?.name ?? (
                  <span className="text-red-600"><TriangleAlert className="inline h-3 w-3" /> template deleted</span>
                )}{' '}
                · {delayText(a.delayMinutes)}
              </p>
            </div>
            <span className="text-xs text-slate-500">
              {a.sentCount} sent{a.lastSentAt ? ` · last ${formatDateTime(a.lastSentAt)}` : ''}
            </span>
            <label className="flex items-center gap-1.5 text-xs text-slate-600">
              <Checkbox checked={a.isActive} onChange={() => toggle(a)} aria-label={`Switch ${a.name} ${a.isActive ? 'off' : 'on'}`} /> On
            </label>
            <Button variant="ghost" size="sm" onClick={() => onEdit(a)} aria-label={`Edit ${a.name}`}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="sm" className="text-red-600" onClick={() => setDeleting(a)} aria-label={`Delete ${a.name}`}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={!!toDelete}
        onClose={() => setDeleting(null)}
        onConfirm={onDelete}
        loading={deleting}
        danger
        title="Delete automation"
        message={`Delete "${toDelete?.name}"? Its sends still waiting are cancelled; what it already sent stays on the leads.`}
        confirmLabel="Delete"
      />
    </>
  )
}

/**
 * Channel Partners › Communication (phase 3): the bulk sends started from Partner Leads with their reports (Stop /
 * Cancel), and the stage automations. Communication "edit" (the Partnership Manager by default) opens it.
 */
export default function CpCommunicationPage() {
  const [params, setParams] = useSearchParams()
  const tab: Tab = TABS.find((t) => t.key === params.get('tab'))?.key ?? 'bulk'
  const [form, setForm] = useState<{ automation: CpAutomation | null } | null>(null)
  return (
    <>
      <PageHeader
        title="Partner Communication"
        description="Bulk sends to partner leads and the messages that go out on their own when a lead reaches a stage. Only Channel Partners leads, never the student leads."
        breadcrumbs={[{ label: 'Channel Partners', to: CP_LEADS_PATH }, { label: 'Communication' }]}
        actions={
          tab === 'automations' ? (
            <Button onClick={() => setForm({ automation: null })} data-testid="cp-automation-add">
              <Plus className="h-4 w-4" /> Add automation
            </Button>
          ) : undefined
        }
      />
      <CpTabs tabs={TABS} active={tab} onChange={(key) => setParams(key === 'bulk' ? {} : { tab: key }, { replace: true })} testIdPrefix="cp-comm-tab" />
      <div className="mt-4">
        {tab === 'bulk' ? (
          <BulkSendsTab />
        ) : (
          <AutomationsTab onAdd={() => setForm({ automation: null })} onEdit={(a) => setForm({ automation: a })} />
        )}
      </div>
      {form && <AutomationForm automation={form.automation} onClose={() => setForm(null)} />}
    </>
  )
}
