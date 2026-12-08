import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Ban, RefreshCw, ShieldOff } from 'lucide-react'
import { toast } from 'sonner'
import { useCurrentUser } from '../../app/hooks'
import { useBlockNumberMutation, useBlockedNumbersQuery, useUnblockNumberMutation } from '../../services/telephonyApi'
import { Badge } from '../../components/ui/Badge'
import { Button, type ButtonProps } from '../../components/ui/Button'
import { FormField, Input, Select, Textarea } from '../../components/ui/fields'
import { ConfirmDialog, EmptyState, Skeleton } from '../../components/ui/feedback'
import { Modal } from '../../components/ui/Modal'
import { Card } from '../../components/ui/misc'
import { formatDateTime, parseApiError } from '../../lib/utils'
import type { BlockedNumber } from '../../types/models'

/** What is being blocked: a lead's number, the number of a call, or a number as typed / as it rings. */
export interface BlockTarget {
  leadId?: string
  callId?: string
  number?: string
  /** shown in the popup: the lead's name or the number */
  label?: string
}

/** The note popup: blocks the number for the whole company (no incoming call, no call / SMS / WhatsApp / email). */
export function BlockNumberModal({ target, onClose, onBlocked }: { target: BlockTarget | null; onClose: () => void; onBlocked?: () => void }) {
  const [note, setNote] = useState('')
  const [block, { isLoading }] = useBlockNumberMutation()
  if (!target) return null
  const submit = async () => {
    try {
      await block({ leadId: target.leadId, callId: target.callId, number: target.number, note: note.trim() || undefined }).unwrap()
      toast.success('Number blocked')
      setNote('')
      onBlocked?.()
      onClose()
    } catch (err) {
      toast.error(parseApiError(err).message)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Block this number"
      description={target.label ? `${target.label} — blocked for the whole team.` : 'Blocked for the whole team.'}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button variant="danger" onClick={submit} loading={isLoading} data-testid="block-number-confirm">
            <Ban className="h-3.5 w-3.5" /> Block
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
          Incoming calls from this number will be cut, and no call, SMS, WhatsApp or email will go to it until it is unblocked.
        </p>
        <FormField label="Note" hint="Optional — why this number is blocked">
          <Textarea rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
        </FormField>
      </div>
    </Modal>
  )
}

/** "Block number" button with its popup. */
export function BlockNumberButton({
  target,
  label = 'Block number',
  size = 'sm',
  variant = 'outline',
  className,
  onBlocked,
}: {
  target: BlockTarget
  label?: string
  size?: ButtonProps['size']
  variant?: ButtonProps['variant']
  className?: string
  onBlocked?: () => void
}) {
  const [open, setOpen] = useState(false)
  const user = useCurrentUser()
  if (!user?.isSuperAdmin) return null // blocking a number is the Super Admin's alone
  return (
    <>
      <Button size={size} variant={variant} className={className} onClick={() => setOpen(true)} title="Block this number for the whole team" data-testid="block-number">
        <Ban className="h-3.5 w-3.5" /> {label}
      </Button>
      <BlockNumberModal target={open ? target : null} onClose={() => setOpen(false)} onBlocked={onBlocked} />
    </>
  )
}

/** The block list: which counsellor blocked which number, when and why — with Unblock (Super Admin only). */
export function BlockedNumbersList({ initialSearch = '' }: { initialSearch?: string }) {
  const [status, setStatus] = useState('active')
  const [blockedBy, setBlockedBy] = useState('')
  const [text, setText] = useState(initialSearch)
  const [search, setSearch] = useState(initialSearch)
  const [page, setPage] = useState(1)
  const [confirm, setConfirm] = useState<BlockedNumber | null>(null)
  const [adding, setAdding] = useState(false)
  const [number, setNumber] = useState('')
  const { data, isLoading, isFetching, refetch } = useBlockedNumbersQuery({ status, blockedBy: blockedBy || undefined, search: search || undefined, page, page_size: 25 })
  const [unblock, { isLoading: unblocking }] = useUnblockNumberMutation()
  const rows = data?.data.rows ?? []
  const blockers = data?.data.blockers ?? []
  const pages = data?.pagination?.total_pages ?? 1
  const total = data?.pagination?.total_results ?? 0
  const validNumber = number.replace(/\D/g, '').length >= 10
  const onUnblock = async () => {
    if (!confirm) return
    try {
      await unblock(confirm._id).unwrap()
      toast.success('Number unblocked')
      setConfirm(null)
    } catch (err) {
      toast.error(parseApiError(err).message)
    }
  }
  const apply = (fn: () => void) => {
    fn()
    setPage(1)
  }
  return (
    <div data-testid="blocked-numbers">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            apply(() => setSearch(text.trim()))
          }}
        >
          <Input className="!h-8 w-52 text-xs" placeholder="Search number, lead or counsellor" value={text} onChange={(e) => setText(e.target.value)} aria-label="Search blocked numbers" />
          <Button size="sm" variant="outline" type="submit">
            Search
          </Button>
        </form>
        <Select className="!h-8 !w-auto text-xs" value={blockedBy} onChange={(e) => apply(() => setBlockedBy(e.target.value))} aria-label="Blocked by">
          <option value="">Blocked by: everyone</option>
          {blockers.map((b) => (
            <option key={b._id} value={b._id}>
              {b.name}
            </option>
          ))}
        </Select>
        <Select className="!h-8 !w-auto text-xs" value={status} onChange={(e) => apply(() => setStatus(e.target.value))} aria-label="Block status">
          <option value="active">Blocked now</option>
          <option value="unblocked">Unblocked (history)</option>
          <option value="all">All</option>
        </Select>
        <Button variant="ghost" size="sm" loading={isFetching} onClick={() => refetch()} aria-label="Refresh">
          <RefreshCw className="h-3.5 w-3.5" />
        </Button>
        <div className="ml-auto flex items-center gap-2">
          <Input className="!h-8 w-40 text-xs" placeholder="10-digit number" inputMode="numeric" value={number} onChange={(e) => setNumber(e.target.value)} aria-label="Number to block" />
          <Button size="sm" variant="outline" disabled={!validNumber} onClick={() => setAdding(true)}>
            <Ban className="h-3.5 w-3.5" /> Block
          </Button>
        </div>
      </div>
      {isLoading ? (
        <Skeleton className="m-4 h-32" />
      ) : !rows.length ? (
        <EmptyState
          title={status === 'active' ? 'No blocked numbers' : 'Nothing here'}
          description="A counsellor blocks a number from an incoming call or a lead. Its calls are then cut and nothing is sent to it."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Number</th>
                <th className="px-3 py-2">Lead</th>
                <th className="px-3 py-2">Blocked by</th>
                <th className="px-3 py-2">Blocked on</th>
                <th className="px-3 py-2">Note</th>
                <th className="px-3 py-2 text-right">Calls cut</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row._id} data-testid="blocked-row">
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-slate-800">{row.number}</td>
                  <td className="px-3 py-2">
                    {row.lead ? (
                      <Link className="text-brand-700 hover:underline" to={`/app/leads/${row.lead._id}`}>
                        {row.lead.name} <span className="text-[11px] text-slate-500">{row.lead.leadNo}</span>
                      </Link>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2 font-medium text-slate-800">{row.blockedBy?.name ?? '—'}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-600">{formatDateTime(row.blockedAt)}</td>
                  <td className="px-3 py-2 text-xs text-slate-700">
                    {row.note ? <span className="block max-w-xs whitespace-pre-wrap break-words">{row.note}</span> : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="px-3 py-2 text-right text-xs text-slate-700" title={row.lastAttemptAt ? `Last tried ${formatDateTime(row.lastAttemptAt)}` : undefined}>
                    {row.blockedCalls}
                  </td>
                  <td className="px-3 py-2">
                    {row.isActive ? (
                      <Badge tone="red">Blocked</Badge>
                    ) : (
                      <span className="text-[11px] text-slate-500">
                        Unblocked by {row.unblockedBy?.name ?? '—'}
                        <br />
                        {formatDateTime(row.unblockedAt)}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {row.canUnblock && (
                      <Button size="sm" variant="outline" onClick={() => setConfirm(row)} data-testid="unblock-number">
                        <ShieldOff className="h-3.5 w-3.5" /> Unblock
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total > 0 && (
        <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
          <span>
            {total} number{total === 1 ? '' : 's'}
          </span>
          {pages > 1 && (
            <span className="flex items-center gap-2">
              <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              Page {page} of {pages}
              <Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </span>
          )}
        </div>
      )}
      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={onUnblock}
        title="Unblock this number?"
        message={`${confirm?.lead?.name ?? confirm?.number ?? 'This number'} will be able to call again, and calls and messages to it will work again.`}
        confirmLabel="Unblock"
        loading={unblocking}
      />
      <BlockNumberModal
        target={adding ? { number, label: number } : null}
        onClose={() => setAdding(false)}
        onBlocked={() => setNumber('')}
      />
    </div>
  )
}

/** The block list as a card (Communication → Calling). */
export function BlockedNumbersCard() {
  return (
    <Card title="Blocked numbers (DND)" bodyClassName="p-0">
      <BlockedNumbersList />
    </Card>
  )
}

/** The block list in a popup, for a counsellor (lead page, dialer panel). */
export function BlockedNumbersModal({ open, onClose, search }: { open: boolean; onClose: () => void; search?: string }) {
  if (!open) return null
  return (
    <Modal open onClose={onClose} title="Blocked numbers (DND)" description="Who blocked which number. Only the Super Admin can block or unblock a number." size="2xl">
      <div className="-mx-5 -my-4">
        <BlockedNumbersList initialSearch={search} />
      </div>
    </Modal>
  )
}
