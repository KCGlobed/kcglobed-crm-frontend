import { useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { Button } from '../../../components/ui/Button'
import { Drawer } from '../../../components/ui/Drawer'
import { Input, Select } from '../../../components/ui/fields'
import { useMasterBootstrapQuery } from '../../../services/mastersApi'
import { CALL_PROOF_FILTER_KEYS } from './callKinds'

/** the employee (`user`, shared with the other tabs) is picked in the drawer too on Call Proofs */
const DRAWER_KEYS = ['user', ...CALL_PROOF_FILTER_KEYS] as const
type Key = (typeof DRAWER_KEYS)[number]
type Values = Partial<Record<Key, string>>

const STATUS_OPTIONS: [string, string][] = [
  ['connected', 'Connected'],
  ['not_connected', 'Not connected (any)'],
  ['missed', 'Missed incoming'],
  ['agent_missed', 'Missed by counsellor'],
  ['not_answered', 'Lead didn’t answer'],
  ['busy', 'Busy'],
  ['rejected', 'Rejected'],
  ['cancelled', 'Cut while ringing'],
  ['invalid', 'Invalid number'],
  ['unreachable', 'Not reachable'],
  ['network', 'Network issue'],
  ['dropped', 'Dropped'],
]

/** The talk / total time params are seconds; the panel shows minutes. */
const MINUTE_KEYS: Key[] = ['talk_min', 'talk_max', 'total_min', 'total_max']
const TALK_PRESETS: [string, number][] = [
  ['> 30 sec', 30],
  ['> 1 min', 60],
  ['> 2 min', 120],
  ['> 5 min', 300],
  ['> 10 min', 600],
]

const toMinutes = (seconds?: string) => (seconds ? String(Math.round((Number(seconds) / 60) * 100) / 100) : '')
const toSeconds = (minutes?: string) => {
  const n = Number(minutes)
  return minutes && Number.isFinite(n) && n >= 0 ? String(Math.round(n * 60)) : ''
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn('block', className)}>
      <span className="mb-1 block text-[11px] font-medium text-slate-500">{label}</span>
      {children}
    </label>
  )
}

/**
 * Attendance → Call Proofs → Filters: one panel with a filter for every column (direction, call status, talk time,
 * time of day, who hung up, ring / total time, proof, disposition, source). Apply writes them all to the URL at once.
 */
export function CallProofFilters({
  query,
  employees,
  onApply,
}: {
  query: Record<string, unknown>
  employees: { _id: string; name: string }[]
  onApply: (values: Record<string, string | undefined>) => void
}) {
  const current = (): Values => {
    const v: Values = {}
    for (const k of DRAWER_KEYS) {
      const raw = query[k] == null ? '' : String(query[k])
      v[k] = MINUTE_KEYS.includes(k) ? toMinutes(raw) : raw
    }
    return v
  }
  const [open, setOpen] = useState(false)
  const { data: masters } = useMasterBootstrapQuery(undefined, { skip: !open })
  const stages = [...(masters?.data.stages ?? [])].sort((a, b) => a.order - b.order)
  const [draft, setDraft] = useState<Values>(current)
  const active = DRAWER_KEYS.filter((k) => query[k]).length
  const set = (k: Key, value: string) => setDraft((d) => ({ ...d, [k]: value }))

  const openDrawer = () => {
    setDraft(current())
    setOpen(true)
  }
  const apply = (values: Values) => {
    const out: Record<string, string | undefined> = {}
    for (const k of DRAWER_KEYS) {
      const v = (values[k] ?? '').trim()
      out[k] = (MINUTE_KEYS.includes(k) ? toSeconds(v) : v) || undefined
    }
    onApply(out)
    setOpen(false)
  }
  const clear = () => apply({})

  return (
    <>
      <Button variant={active ? 'secondary' : 'outline'} size="sm" onClick={openDrawer}>
        <SlidersHorizontal className="h-3.5 w-3.5" />
        {active ? `Filters (${active})` : 'Filters'}
      </Button>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Filter Calls"
        description="Every filter set here must match. Talk and total time are in minutes."
        footer={
          <>
            <Button variant="ghost" onClick={clear}>
              Clear All
            </Button>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => apply(draft)}>Apply</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Employee" className="sm:col-span-2">
            <Select value={draft.user ?? ''} onChange={(e) => set('user', e.target.value)}>
              <option value="">All employees</option>
              {employees.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Direction">
            <Select value={draft.direction ?? ''} onChange={(e) => set('direction', e.target.value)}>
              <option value="">Any</option>
              <option value="inbound">Incoming</option>
              <option value="outbound">Outgoing</option>
            </Select>
          </Field>
          <Field label="Call status">
            <Select value={draft.call_status ?? ''} onChange={(e) => set('call_status', e.target.value)}>
              <option value="">Any</option>
              {STATUS_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>

          <div className="sm:col-span-2">
            <span className="mb-1 block text-[11px] font-medium text-slate-500">Talk time (minutes)</span>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={0}
                step="0.5"
                placeholder="Min"
                aria-label="Talk time minimum (minutes)"
                value={draft.talk_min ?? ''}
                onChange={(e) => set('talk_min', e.target.value)}
              />
              <span className="text-xs text-slate-400">to</span>
              <Input
                type="number"
                min={0}
                step="0.5"
                placeholder="Max"
                aria-label="Talk time maximum (minutes)"
                value={draft.talk_max ?? ''}
                onChange={(e) => set('talk_max', e.target.value)}
              />
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {TALK_PRESETS.map(([text, seconds]) => {
                const minutes = toMinutes(String(seconds))
                const on = draft.talk_min === minutes && !draft.talk_max
                return (
                  <button
                    key={text}
                    type="button"
                    onClick={() =>
                      setDraft((d) => ({
                        ...d,
                        talk_min: on ? '' : minutes,
                        talk_max: '',
                      }))
                    }
                    className={cn(
                      'rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition',
                      on ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50',
                    )}
                  >
                    {text}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="sm:col-span-2">
            <span className="mb-1 block text-[11px] font-medium text-slate-500">Time of day</span>
            <div className="flex items-center gap-2">
              <Input type="time" aria-label="From time" value={draft.time_from ?? ''} onChange={(e) => set('time_from', e.target.value)} />
              <span className="text-xs text-slate-400">to</span>
              <Input type="time" aria-label="To time" value={draft.time_to ?? ''} onChange={(e) => set('time_to', e.target.value)} />
            </div>
          </div>

          <Field label="Who hung up">
            <Select value={draft.hung_up ?? ''} onChange={(e) => set('hung_up', e.target.value)}>
              <option value="">Any</option>
              <option value="lead">Lead</option>
              <option value="counsellor">Counsellor</option>
              <option value="unknown">Not reported</option>
            </Select>
          </Field>
          <Field label="Ring time at least (seconds)">
            <Input
              type="number"
              min={0}
              placeholder="e.g. 20"
              value={draft.ring_min ?? ''}
              onChange={(e) => set('ring_min', e.target.value)}
            />
          </Field>

          <div className="sm:col-span-2">
            <span className="mb-1 block text-[11px] font-medium text-slate-500">Total time (minutes)</span>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={0}
                step="0.5"
                placeholder="Min"
                aria-label="Total time minimum (minutes)"
                value={draft.total_min ?? ''}
                onChange={(e) => set('total_min', e.target.value)}
              />
              <span className="text-xs text-slate-400">to</span>
              <Input
                type="number"
                min={0}
                step="0.5"
                placeholder="Max"
                aria-label="Total time maximum (minutes)"
                value={draft.total_max ?? ''}
                onChange={(e) => set('total_max', e.target.value)}
              />
            </div>
          </div>

          <Field label="Proof">
            <Select value={draft.proof ?? ''} onChange={(e) => set('proof', e.target.value)}>
              <option value="">Any</option>
              <option value="screenshot">Has screenshot</option>
              <option value="recording">Has recording</option>
              <option value="no_screenshot">No screenshot</option>
            </Select>
          </Field>
          <Field label="Logged by">
            <Select value={draft.source ?? ''} onChange={(e) => set('source', e.target.value)}>
              <option value="">Any</option>
              <option value="dialer">Dialer</option>
              <option value="manual">Manual</option>
            </Select>
          </Field>
          <Field label="Disposition" className="sm:col-span-2">
            <Select value={draft.disposition ?? ''} onChange={(e) => set('disposition', e.target.value)}>
              <option value="">Any</option>
              <option value="none">No disposition</option>
              {stages.map((st) => (
                <optgroup key={st._id} label={st.name}>
                  <option value={st._id}>{st.name} (any)</option>
                  {(st.subStages ?? []).map((sub) => (
                    <option key={sub._id} value={sub._id}>
                      {sub.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </Field>
        </div>
      </Drawer>
    </>
  )
}
