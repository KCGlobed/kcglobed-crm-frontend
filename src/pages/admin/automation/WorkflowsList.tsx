import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { GitBranch, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '../../../components/ui/Button'
import { ConfirmDialog, EmptyState, Skeleton } from '../../../components/ui/feedback'
import { FormField, Input, Switch } from '../../../components/ui/fields'
import { Modal } from '../../../components/ui/Modal'
import { formatDateTime, parseApiError } from '../../../lib/utils'
import { useCreateFlowMutation, useDeleteFlowMutation, useListFlowsQuery, useUpdateFlowMutation } from '../../../services/messagingApi'
import type { FlowAudience, FlowNodeBody, FlowSummary } from '../../../types/models'
import { AUDIENCE_EVENTS, AUDIENCE_LOOK, FLOW_AUDIENCES, workflowPath } from './workflowShared'

/** Automation → Workflows: the node-based automations, each opened on its own canvas page. */

/** A new workflow opens with a Start listening to its audience's first event (a new lead, a new partner lead …) */
const newStart = (audience: FlowAudience): FlowNodeBody => ({
  key: 'start',
  type: 'start',
  trigger: 'event',
  events: [AUDIENCE_EVENTS[audience][0]],
  isActive: true,
  position: { x: 0, y: 0 },
})

export function WorkflowsList({ editable, creating, onCreateClose, onNew }: { editable: boolean; creating: boolean; onCreateClose: () => void; onNew: () => void }) {
  const navigate = useNavigate()
  const { data, isLoading } = useListFlowsQuery(undefined, { pollingInterval: 30000 })
  const [update] = useUpdateFlowMutation()
  const [remove, { isLoading: removing }] = useDeleteFlowMutation()
  const [deleting, setDeleting] = useState<FlowSummary | null>(null)
  const [switching, setSwitching] = useState<string | null>(null)
  const rows = data?.data ?? []

  const toggle = async (row: FlowSummary, next: boolean) => {
    setSwitching(row._id)
    try {
      const res = await update({ id: row._id, body: { isActive: next } }).unwrap()
      toast.success(res.message)
    } catch (err) {
      const parsed = parseApiError(err)
      const first = Object.values(parsed.errors)[0]
      toast.error(first ? `Open the workflow to fix it: ${first}` : parsed.message)
    } finally {
      setSwitching(null)
    }
  }

  const onDelete = async () => {
    if (!deleting) return
    try {
      const res = await remove(deleting._id).unwrap()
      toast.success(res.data.cancelled ? `${res.message} · ${res.data.cancelled} waiting message(s) cancelled` : res.message)
      setDeleting(null)
    } catch (err) {
      toast.error(parseApiError(err).message)
    }
  }

  if (isLoading) return <Skeleton className="h-40 w-full" />
  return (
    <>
      {rows.length === 0 ? (
        <EmptyState
          icon={GitBranch}
          title="No workflows yet"
          description="A workflow is for students or Channel Partners. It starts with a Start (an event, a schedule or Run now), then Split steps (if / else, a branch per stage or any condition), Send steps (SMS, WhatsApp, email), Wait steps and Wait for stage change steps in between."
          action={editable ? <Button size="sm" onClick={onNew}><Plus className="h-3.5 w-3.5" /> New workflow</Button> : undefined}
        />
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {rows.map((row) => (
            <li key={row._id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="rounded-lg bg-violet-50 p-2 text-violet-600">
                <GitBranch className="h-4 w-4" />
              </span>
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => navigate(workflowPath(row._id))}>
                <span className="flex items-center gap-2">
                  <span className="truncate text-sm font-semibold text-slate-800 hover:text-brand-700">{row.name}</span>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                    {AUDIENCE_LOOK[row.audience ?? 'leads'].label}
                  </span>
                </span>
                <span className="block truncate text-xs text-slate-500">
                  {[
                    `${row.nodeCount} step${row.nodeCount === 1 ? '' : 's'}`,
                    row.runCount ? `${row.runCount} lead${row.runCount === 1 ? '' : 's'} reached` : null,
                    row.waitingCount ? `${row.waitingCount} waiting` : null,
                    row.lastRunAt ? `last ${formatDateTime(row.lastRunAt)}` : null,
                    row.description || null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </button>
              <Switch
                checked={row.isActive}
                onChange={(next) => toggle(row, next)}
                loading={switching === row._id}
                disabled={!editable}
                label={row.isActive ? 'Switched on' : 'Switched off'}
              />
              <Button size="sm" variant="outline" onClick={() => navigate(workflowPath(row._id))}>
                <Pencil className="h-3.5 w-3.5" /> {editable ? 'Open' : 'View'}
              </Button>
              {editable && (
                <Button size="icon" variant="ghost" aria-label={`Delete ${row.name}`} onClick={() => setDeleting(row)}>
                  <Trash2 className="h-4 w-4 text-slate-500" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={onDelete}
        title="Delete workflow"
        message={`Delete "${deleting?.name}" and all its steps? Messages already sent stay in each lead's history; messages still waiting to go out are cancelled.`}
        confirmLabel="Delete"
        danger
        loading={removing}
      />
      {creating && <NewWorkflowModal onClose={onCreateClose} />}
    </>
  )
}

function NewWorkflowModal({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate()
  const [create, { isLoading }] = useCreateFlowMutation()
  const [name, setName] = useState('')
  const [audience, setAudience] = useState<FlowAudience>('leads')
  const [error, setError] = useState<string | undefined>()

  const onCreate = async () => {
    if (!name.trim()) {
      setError('Give the workflow a name')
      return
    }
    try {
      const res = await create({ name: name.trim(), isActive: false, audience, nodes: [newStart(audience)], edges: [] }).unwrap()
      onClose()
      navigate(workflowPath(res.data._id))
    } catch (err) {
      const parsed = parseApiError(err)
      setError(parsed.errors.name ?? parsed.message)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="New workflow"
      description="It starts switched off. Add the steps on the next screen, then switch it on."
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={onCreate} loading={isLoading}>
            Create and open
          </Button>
        </>
      }
    >
      <FormField label="Name" required error={error}>
        <Input
          autoFocus
          value={name}
          maxLength={150}
          placeholder="e.g. Student journey"
          onChange={(e) => {
            setName(e.target.value)
            setError(undefined)
          }}
          onKeyDown={(e) => e.key === 'Enter' && onCreate()}
        />
      </FormField>
      <FormField label="Who is it for?" hint="You can change it later on the Start step">
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Who the workflow is for">
          {FLOW_AUDIENCES.map((a) => {
            const look = AUDIENCE_LOOK[a]
            const Icon = look.icon
            const on = audience === a
            return (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setAudience(a)}
                className={
                  on
                    ? 'flex flex-col items-center gap-1 rounded-lg border border-brand-500 bg-brand-50 px-2 py-2.5 text-xs text-brand-800'
                    : 'flex flex-col items-center gap-1 rounded-lg border border-slate-200 px-2 py-2.5 text-xs text-slate-600 hover:border-slate-300'
                }
              >
                <Icon className="h-4 w-4" />
                <span className="font-semibold">{look.label}</span>
                <span className="text-center text-[10px] leading-3 opacity-70">{look.hint}</span>
              </button>
            )
          })}
        </div>
      </FormField>
    </Modal>
  )
}
