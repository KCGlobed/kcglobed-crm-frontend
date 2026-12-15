import { useContext, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { AlertTriangle, ArrowRight, Clock, Filter, Trash2, X } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { FormField, Input, Select, Switch } from '../../../components/ui/fields'
import { Skeleton } from '../../../components/ui/feedback'
import { stageColor } from '../../../lib/stageColors'
import { dltMarkers } from '../../../lib/smsTemplate'
import { cn, formatDateTime } from '../../../lib/utils'
import { useListFlowRunsQuery, useListMessageTemplatesQuery } from '../../../services/messagingApi'
import type { FilterField, FlowChannel, FlowRunDoc, FlowRunStatus, Stage } from '../../../types/models'
import { DltVariableFields } from '../../leads/DltVariableFields'
import { DELAY_UNITS, joinDelay } from './automationTime'
import { describeCondition } from './automationText'
import { CHANNEL_LOOK, delayLabel, FLOW_CHANNELS, WorkflowContext, type StepData, type StepNode } from './workflowShared'

/** The canvas card of one step: stage, sub-stage, the wait, the three templates and what it has done. */
export function StepCard({ id, data, selected }: NodeProps<StepNode>) {
  const { stages, templates, errors } = useContext(WorkflowContext)
  const stage = stages.get(data.stage)
  const sub = stage?.subStages?.find((s) => s._id === data.subStage)
  const delay = joinDelay(data.amount, data.unit)
  const problems = errors[id]
  const color = stageColor(stage) ?? '#94a3b8'
  const stats = data.stats
  return (
    <div
      className={cn(
        'w-64 overflow-hidden rounded-xl border bg-white text-left shadow-sm transition-shadow',
        selected ? 'border-brand-500 shadow-md ring-2 ring-brand-500/40' : 'border-slate-200',
        problems && 'border-red-400 ring-2 ring-red-300/60',
        !data.isActive && 'opacity-60'
      )}
    >
      <Handle type="target" position={Position.Left} className="!h-3 !w-3 !border-2 !border-white !bg-slate-400" />
      <div className="border-b border-slate-100 px-3 py-2" style={{ borderTop: `4px solid ${color}` }}>
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-semibold text-slate-800">{stage?.name ?? 'Choose a stage'}</span>
          {!data.isActive && <span className="ml-auto rounded bg-slate-100 px-1.5 text-[10px] font-medium text-slate-500">Off</span>}
          {problems && <AlertTriangle className="ml-auto h-3.5 w-3.5 shrink-0 text-red-500" aria-label="Needs attention" />}
        </div>
        <p className="truncate text-xs text-slate-500">{sub?.name ?? 'Any sub-stage'}</p>
      </div>
      <div className="space-y-1 px-3 py-2">
        <p className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
          <Clock className="h-3.5 w-3.5 text-amber-500" />
          {delay ? `Send ${delayLabel(delay)} after the stage change` : 'Send straight away'}
        </p>
        {FLOW_CHANNELS.map((channel) => {
          const look = CHANNEL_LOOK[channel]
          const Icon = look.icon
          const template = data[channel].template ? templates[channel].get(data[channel].template) : undefined
          return (
            <p key={channel} className="flex items-center gap-1.5 text-xs">
              <Icon className={cn('h-3.5 w-3.5 shrink-0', template || data[channel].template ? look.tint : 'text-slate-300')} />
              <span className={cn('truncate', data[channel].template ? 'text-slate-700' : 'text-slate-400')}>
                {data[channel].template ? (template?.name ?? 'Template') : `No ${look.label}`}
              </span>
            </p>
          )
        })}
        {data.conditions.length > 0 && (
          <p className="flex items-center gap-1.5 text-xs text-slate-500">
            <Filter className="h-3.5 w-3.5 text-slate-400" /> {data.conditions.length} condition{data.conditions.length === 1 ? '' : 's'}
          </p>
        )}
      </div>
      {stats && stats.runs > 0 && (
        <div className="border-t border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500">
          {stats.runs} lead{stats.runs === 1 ? '' : 's'} · {stats.sent + stats.delivered} sent
          {stats.scheduled ? ` · ${stats.scheduled} waiting` : ''}
          {stats.failed ? <span className="text-red-600"> · {stats.failed} failed</span> : null}
        </div>
      )}
      <Handle type="source" position={Position.Right} className="!h-3 !w-3 !border-2 !border-white !bg-brand-500" />
    </div>
  )
}

/** One channel of a step: the template and, for SMS / WhatsApp, the value of each of its variables. */
function ChannelField({
  channel,
  value,
  onChange,
  errors,
}: {
  channel: FlowChannel
  value: { template: string; variables?: string[] }
  onChange: (next: { template: string; variables: string[] }) => void
  errors: Record<string, string>
}) {
  const { data } = useListMessageTemplatesQuery({ channel, active: true, useFor: 'leads' })
  const look = CHANNEL_LOOK[channel]
  const Icon = look.icon
  const chosen = data?.data.find((t) => t._id === value.template)
  const variables = value.variables ?? []
  const slots = channel !== 'email' && chosen ? Array.from({ length: chosen.variableCount ?? 0 }, (_, i) => variables[i] ?? '') : []
  const promo = channel === 'sms' && (chosen?.dltType === 'promo' || chosen?.dltType === 'explicit')
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 p-3">
      <p className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
        <Icon className={cn('h-3.5 w-3.5', look.tint)} /> {look.label}
      </p>
      <div className="space-y-1">
        <Select
          aria-label={`${look.label} template`}
          value={value.template}
          onChange={(e) => {
            const next = data?.data.find((t) => t._id === e.target.value)
            onChange({ template: e.target.value, variables: Array.from({ length: next?.variableCount ?? 0 }, () => '') })
          }}
        >
          <option value="">Don't send {look.label}</option>
          {value.template && !chosen && <option value={value.template}>(current template)</option>}
          {data?.data.map((t) => (
            <option key={t._id} value={t._id}>
              {t.name}
            </option>
          ))}
        </Select>
        {errors.template && <p className="text-[11px] font-medium text-red-600">{errors.template}</p>}
      </div>
      {slots.length > 0 && (
        <DltVariableFields
          variables={slots}
          errors={errors}
          perRecipient
          markers={channel === 'sms' ? dltMarkers(chosen?.body) : undefined}
          onChange={(i, v) => onChange({ template: value.template, variables: slots.map((s, j) => (j === i ? v : s)) })}
        />
      )}
      {chosen && (
        <p className="line-clamp-3 whitespace-pre-wrap rounded-md bg-slate-50 px-2 py-1.5 text-[11px] text-slate-600">
          {channel === 'email' ? `${chosen.subject ?? ''} — ${chosen.body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}` : chosen.body}
        </p>
      )}
      {promo && <p className="text-[11px] text-amber-700">Promotional SMS: outside the bulk window it waits until the window opens.</p>}
    </div>
  )
}

/** Picks the errors of one channel out of a step's errors: "sms.variables.0" → "variables.0" */
const channelErrors = (errors: Record<string, string>, channel: FlowChannel) =>
  Object.fromEntries(Object.entries(errors).filter(([k]) => k.startsWith(`${channel}.`)).map(([k, v]) => [k.slice(channel.length + 1), v]))

/** The side panel of the selected step. */
export function StepPanel({
  node,
  stages,
  fields,
  parents,
  errors,
  editable,
  onChange,
  onDelete,
  onUnlink,
  onClose,
  onEditConditions,
  flowId,
}: {
  node: StepNode
  stages: Stage[]
  fields: FilterField[]
  parents: { edgeId: string; label: string }[]
  errors: Record<string, string>
  editable: boolean
  onChange: (patch: Partial<StepData>) => void
  onDelete: () => void
  onUnlink: (edgeId: string) => void
  onClose: () => void
  onEditConditions: () => void
  flowId: string
}) {
  const data = node.data
  const stage = stages.find((s) => s._id === data.stage)
  const subs = (stage?.subStages ?? []).filter((s) => s.isActive || s._id === data.subStage)
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
        <p className="text-sm font-semibold text-slate-800">Step</p>
        <button type="button" onClick={onClose} className="ml-auto rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Close">
          <X className="h-4 w-4" />
        </button>
      </div>
      <fieldset disabled={!editable} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Stage" required error={errors.stage}>
            <Select value={data.stage} onChange={(e) => onChange({ stage: e.target.value, subStage: '' })}>
              <option value="">Choose…</option>
              {stages.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Sub-stage" error={errors.subStage}>
            <Select value={data.subStage} onChange={(e) => onChange({ subStage: e.target.value })} disabled={!subs.length}>
              <option value="">Any sub-stage</option>
              {subs.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        <FormField label="Send after the stage change" error={errors.delayMinutes} hint="0 = straight away. Up to 30 days.">
          <div className="flex gap-2">
            <Input type="number" min={0} aria-label="Wait" value={data.amount} onChange={(e) => onChange({ amount: Number(e.target.value) })} className="w-24" />
            <Select aria-label="Unit" value={data.unit} onChange={(e) => onChange({ unit: Number(e.target.value) })}>
              {DELAY_UNITS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label}
                </option>
              ))}
            </Select>
          </div>
        </FormField>

        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-700">Messages</p>
          {errors.templates && <p className="text-[11px] font-medium text-red-600">{errors.templates}</p>}
          {FLOW_CHANNELS.map((channel) => (
            <ChannelField
              key={channel}
              channel={channel}
              value={data[channel]}
              errors={channelErrors(errors, channel)}
              onChange={(next) => onChange({ [channel]: channel === 'email' ? { template: next.template } : next } as Partial<StepData>)}
            />
          ))}
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-700">Only some leads (optional)</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {data.conditions.length ? (
              data.conditions.map((c, i) => (
                <span key={i} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                  {describeCondition(c, fields)}
                </span>
              ))
            ) : (
              <span className="text-xs text-slate-500">Every lead that enters the stage</span>
            )}
            <Button type="button" size="sm" variant="outline" className="ml-auto" onClick={onEditConditions}>
              <Filter className="h-3.5 w-3.5" /> {data.conditions.length ? 'Change' : 'Add conditions'}
            </Button>
          </div>
          {errors.conditions && <p className="text-[11px] font-medium text-red-600">{errors.conditions}</p>}
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-700">Comes from</p>
          {parents.length ? (
            <ul className="space-y-1">
              {parents.map((p) => (
                <li key={p.edgeId} className="flex items-center gap-2 rounded-md bg-slate-50 px-2 py-1 text-xs text-slate-700">
                  <ArrowRight className="h-3 w-3 text-slate-400" /> {p.label}
                  {editable && (
                    <button type="button" onClick={() => onUnlink(p.edgeId)} className="ml-auto text-slate-400 hover:text-red-600" aria-label={`Remove the link from ${p.label}`}>
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500">Any stage. Drag a link from another step into this one to fire only for leads coming from that step's stage.</p>
          )}
        </div>

        <label className="flex items-center gap-2 text-sm text-slate-700">
          <Switch checked={data.isActive} onChange={(v) => onChange({ isActive: v })} label="Step switched on" /> {data.isActive ? 'Step on' : 'Step off — it sends nothing'}
        </label>

        {editable && (
          <Button type="button" variant="outline" size="sm" onClick={onDelete} className="text-red-600">
            <Trash2 className="h-3.5 w-3.5" /> Delete step
          </Button>
        )}
      </fieldset>
      {data.id && (
        <div className="max-h-[40%] overflow-y-auto border-t border-slate-200 px-4 py-3">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Recent leads at this step</p>
          <RunsList flowId={flowId} nodeId={data.id} />
        </div>
      )}
    </div>
  )
}

const RUN_LOOK: Record<FlowRunStatus, { label: string; tone: string }> = {
  sent: { label: 'Sent', tone: 'bg-emerald-50 text-emerald-700' },
  waiting: { label: 'Waiting', tone: 'bg-amber-50 text-amber-700' },
  partial: { label: 'Partly sent', tone: 'bg-amber-50 text-amber-700' },
  failed: { label: 'Failed', tone: 'bg-red-50 text-red-700' },
  cancelled: { label: 'Cancelled', tone: 'bg-slate-100 text-slate-600' },
  skipped: { label: 'Nothing sent', tone: 'bg-slate-100 text-slate-600' },
}

const MESSAGE_TONE = (status: string) =>
  ['sent', 'delivered', 'read'].includes(status)
    ? 'text-emerald-700'
    : ['scheduled', 'queued', 'sending'].includes(status)
      ? 'text-amber-700'
      : ['failed', 'undelivered', 'bounced'].includes(status)
        ? 'text-red-700'
        : 'text-slate-500'

function RunRow({ run }: { run: FlowRunDoc }) {
  const [open, setOpen] = useState(false)
  const look = RUN_LOOK[run.status]
  return (
    <li className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
      <button type="button" className="flex w-full items-center gap-2 text-left" onClick={() => setOpen((v) => !v)}>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-slate-800">{run.lead.name || run.lead.leadNo}</span>
          <span className="block truncate text-slate-500">
            {run.fromStage ? `${run.fromStage} → ` : `${run.eventLabel} → `}
            {run.toStage}
          </span>
        </span>
        <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold', look.tone)}>{look.label}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-1 border-t border-slate-100 pt-2">
          <p className="text-slate-500">
            {formatDateTime(run.createdAt)}
            {run.actor ? ` · by ${run.actor}` : ''}
            {run.dueAt ? ` · due ${formatDateTime(run.dueAt)}` : ''}
          </p>
          {run.messages.map((m) => {
            const Icon = CHANNEL_LOOK[m.channel].icon
            return (
              <p key={m._id} className="flex items-start gap-1.5">
                <Icon className={cn('mt-0.5 h-3.5 w-3.5 shrink-0', CHANNEL_LOOK[m.channel].tint)} />
                <span className="min-w-0">
                  <span className="text-slate-700">{m.template ?? CHANNEL_LOOK[m.channel].label}</span>{' '}
                  <span className={cn('font-medium', MESSAGE_TONE(m.status))}>{m.status}</span>
                  {m.status === 'scheduled' && m.scheduledAt ? <span className="text-slate-500"> for {formatDateTime(m.scheduledAt)}</span> : null}
                  {m.error ? <span className="block text-slate-500">{m.error}</span> : null}
                </span>
              </p>
            )
          })}
          {Object.entries(run.skipped).map(([channel, reason]) => (
            <p key={channel} className="text-slate-500">
              {CHANNEL_LOOK[channel as FlowChannel]?.label ?? channel} skipped: {reason}
            </p>
          ))}
          <Link to={`/app/leads/${run.lead._id}`} className="inline-block font-medium text-brand-600 hover:underline">
            Open lead {run.lead.leadNo}
          </Link>
        </div>
      )}
    </li>
  )
}

/** The latest leads that entered the workflow (or one step), newest first; a row opens to show each message. */
export function RunsList({ flowId, nodeId }: { flowId: string; nodeId?: string }) {
  const { data, isLoading } = useListFlowRunsQuery({ id: flowId, node: nodeId }, { pollingInterval: 30000 })
  const runs = useMemo(() => data?.data ?? [], [data])
  if (isLoading) return <Skeleton className="h-20 w-full" />
  if (!runs.length) return <p className="text-xs text-slate-500">No leads yet. Leads show here as they enter {nodeId ? 'this step' : 'the steps'}.</p>
  return (
    <ul className="space-y-1.5">
      {runs.map((run) => (
        <RunRow key={run._id} run={run} />
      ))}
    </ul>
  )
}
