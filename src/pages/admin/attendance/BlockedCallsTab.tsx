import { useState } from 'react'
import { Link } from 'react-router-dom'
import dayjs from 'dayjs'
import { ShieldOff } from 'lucide-react'
import { toast } from 'sonner'
import { parseApiError } from '../../../lib/utils'
import { useAttendanceBlockedNumbersQuery } from '../../../services/attendanceApi'
import { useUnblockNumberMutation } from '../../../services/telephonyApi'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { DataTable, type Column } from '../../../components/ui/DataTable'
import { ConfirmDialog } from '../../../components/ui/feedback'
import type { BlockedNumber } from '../../../types/models'

const dateTime = (value?: string | null) => (value ? dayjs(value).format('ddd, D MMM YYYY · h:mm A') : '—')

/**
 * Attendance → Blocked Calls: every number blocked (DND) in the dates — which counsellor blocked it, when, at which
 * lead stage, why and the note, how many incoming calls were cut since, and whether it is still blocked. Only
 * the Super Admin can unblock a number from here.
 */
export function BlockedCallsTab({ filters, setParam }: { filters: Record<string, unknown>; setParam: (key: string, value?: string | number) => void }) {
  const { data, isLoading, isFetching, isError, error, refetch } = useAttendanceBlockedNumbersQuery(filters)
  const [confirm, setConfirm] = useState<BlockedNumber | null>(null)
  const [unblock, { isLoading: unblocking }] = useUnblockNumberMutation()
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

  const columns: Column<BlockedNumber>[] = [
    { key: 'blockedAt', header: 'Blocked On', render: (r) => <span className="whitespace-nowrap text-xs text-slate-600">{dateTime(r.blockedAt)}</span> },
    { key: 'blockedBy', header: 'Counsellor', render: (r) => <span className="whitespace-nowrap text-xs font-medium text-slate-800">{r.blockedBy?.name ?? '—'}</span> },
    { key: 'number', header: 'Number', render: (r) => <span className="whitespace-nowrap font-mono text-xs text-slate-800">{r.number}</span> },
    {
      key: 'lead',
      header: 'Lead',
      render: (r) =>
        r.lead ? (
          <Link className="text-xs text-brand-700 hover:underline" to={`/app/leads/${r.lead._id}`} onClick={(e) => e.stopPropagation()}>
            {r.lead.name}
            <span className="block text-[11px] text-slate-500">{r.lead.leadNo}</span>
          </Link>
        ) : (
          <span className="text-xs text-slate-400">Not a lead</span>
        ),
    },
    {
      key: 'stage',
      header: 'Stage When Blocked',
      render: (r) =>
        r.stage ? (
          <span className="text-xs text-slate-700">
            {r.stage}
            {r.subStage && <span className="block text-[11px] text-slate-500">{r.subStage}</span>}
          </span>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
    {
      key: 'note',
      header: 'Why (Note)',
      render: (r) =>
        r.note ? (
          <span className="block max-w-xs whitespace-pre-wrap break-words text-xs text-slate-700">{r.note}</span>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
    {
      key: 'blockedCalls',
      header: 'Calls Cut',
      align: 'right',
      render: (r) => (
        <span className="text-xs font-semibold tabular-nums text-slate-800" title={r.lastAttemptAt ? `Last tried ${dateTime(r.lastAttemptAt)}` : undefined}>
          {r.blockedCalls}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) =>
        r.isActive ? (
          <Badge tone="red" dot>
            Blocked
          </Badge>
        ) : (
          <span className="text-[11px] text-slate-500">
            <Badge tone="slate">Unblocked</Badge>
            <span className="mt-0.5 block whitespace-nowrap">
              by {r.unblockedBy?.name ?? '—'} · {dateTime(r.unblockedAt)}
            </span>
          </span>
        ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (r) =>
        r.canUnblock ? (
          <Button variant="outline" size="sm" onClick={() => setConfirm(r)} data-testid="attendance-unblock">
            <ShieldOff className="h-3.5 w-3.5" /> Unblock
          </Button>
        ) : null,
    },
  ]

  return (
    <>
      <DataTable
        columns={columns}
        rows={data?.data}
        rowKey={(r) => r._id}
        loading={isLoading || isFetching}
        error={isError}
        errorMessage={isError ? parseApiError(error).message : undefined}
        onRetry={refetch}
        emptyTitle="No blocked numbers"
        emptyDescription="Nobody blocked a number in these dates. Widen the dates to see earlier blocks."
        pagination={data?.pagination}
        onPageChange={(p) => setParam('page', p)}
        onPageSizeChange={(s) => setParam('page_size', s)}
      />
      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={onUnblock}
        title="Unblock this number?"
        message={`${confirm?.lead?.name ?? confirm?.number ?? 'This number'} will be able to call again, and calls and messages to it will work again.`}
        confirmLabel="Unblock"
        loading={unblocking}
      />
    </>
  )
}
