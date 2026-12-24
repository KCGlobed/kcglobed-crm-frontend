import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Mailbox, Paperclip, RefreshCw, Reply } from 'lucide-react'
import { toast } from 'sonner'
import { useCurrentUser } from '../../app/hooks'
import { useListParams } from '../../hooks/useListParams'
import { formatDateTime, parseApiError } from '../../lib/utils'
import {
  useListSupportEmailsQuery,
  useSupportSummaryQuery,
  useSyncSupportMailboxesMutation,
  type SupportEmailRow,
  type SupportTab,
} from '../../services/supportApi'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { DataTable, type Column } from '../../components/ui/DataTable'
import { DateRangeFilter } from '../../components/ui/DateRangeFilter'
import { Select } from '../../components/ui/fields'
import { FilterBar, PageHeader, SearchInput, Tabs } from '../../components/ui/misc'
import { EmptyState, Spinner } from '../../components/ui/feedback'
import { SupportEmailDrawer } from './SupportEmailDrawer'
import { MailboxesModal } from './MailboxesModal'

const TAB_LABEL: Record<SupportTab, string> = { students: 'Student Leads', partners: 'Partner Leads', others: 'Others' }

/**
 * Support: the mail that comes into the support mailboxes (admissions@, info@ …) — replies to the CRM's emails and
 * new mails — matched to the student leads and the partner leads by the sender's email. Others: matched no lead.
 */
export default function SupportPage() {
  const user = useCurrentUser()
  const summary = useSupportSummaryQuery(undefined, { pollingInterval: 60_000 })
  const tabs = summary.data?.data.tabs ?? []
  const unread = summary.data?.data.unread ?? {}
  const { query, setParam, setFilters } = useListParams({ sort_by: 'receivedAt', sort_order: 'desc' }, [
    'tab', 'mailbox', 'kind', 'read', 'attachments', 'assignedTo', 'dateFrom', 'dateTo',
  ])
  const [params, setParams] = useSearchParams()
  const openId = params.get('email')
  const [mailboxesOpen, setMailboxesOpen] = useState(false)
  const [sync, syncing] = useSyncSupportMailboxesMutation()
  const tab = (tabs.includes(query.tab as SupportTab) ? query.tab : tabs[0]) as SupportTab | undefined

  const list = useListSupportEmailsQuery(
    {
      tab: tab ?? 'students', page: query.page, page_size: query.page_size, search: query.search,
      mailbox: query.mailbox as string, kind: query.kind as string, read: query.read as string,
      attachments: query.attachments as string, assignedTo: query.assignedTo as string,
      dateFrom: query.dateFrom as string, dateTo: query.dateTo as string,
    },
    { skip: !tab, pollingInterval: 60_000 }
  )

  const open = (id: string | null) => {
    const next = new URLSearchParams(params)
    if (id) next.set('email', id)
    else next.delete('email')
    setParams(next, { replace: true })
  }

  const readNow = async () => {
    try {
      const out = (await sync().unwrap()).data.mailboxes
      const failed = out.filter((m) => m.error)
      const found = out.reduce((n, m) => n + m.newEmails, 0)
      if (failed.length) toast.error(`${failed[0].address}: ${failed[0].error}`)
      else toast.success(found ? `${found} new email${found === 1 ? '' : 's'}` : 'No new email')
    } catch (e) {
      toast.error(parseApiError(e).message)
    }
  }

  const leadCell = (r: SupportEmailRow) => {
    if (!r.leads.length) return <span className="text-xs text-slate-400">—</span>
    const first = r.leads[0]
    return (
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-slate-800">
          {first.leadNo} · {first.name}
          {first.firmName ? <span className="font-normal text-slate-500"> · {first.firmName}</span> : null}
        </p>
        <p className="truncate text-[11px] text-slate-500">
          {first.stage ?? 'No stage'}
          {r.leads.length > 1 && <span className="text-slate-400"> · +{r.leads.length - 1} more lead{r.leads.length > 2 ? 's' : ''}</span>}
        </p>
      </div>
    )
  }

  const columns: Column<SupportEmailRow>[] = [
    {
      key: 'receivedAt',
      header: 'Received',
      render: (r) => (
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 shrink-0 rounded-full ${r.isRead ? 'bg-transparent' : 'bg-brand-600'}`} title={r.isRead ? 'Read' : 'Unread'} />
          <span className="whitespace-nowrap text-xs tabular-nums text-slate-700">{formatDateTime(r.receivedAt)}</span>
        </div>
      ),
    },
    {
      key: 'from',
      header: 'From',
      render: (r) => (
        <div className="min-w-0 max-w-[14rem]">
          <p className={`truncate text-xs ${r.isRead ? 'text-slate-700' : 'font-semibold text-slate-900'}`}>{r.fromName || r.fromAddress}</p>
          {r.fromName && <p className="truncate text-[11px] text-slate-500">{r.fromAddress}</p>}
        </div>
      ),
    },
    {
      key: 'subject',
      header: 'Subject',
      render: (r) => (
        <div className="min-w-0 max-w-md">
          <p className={`flex items-center gap-1.5 truncate text-xs ${r.isRead ? 'text-slate-800' : 'font-semibold text-slate-900'}`}>
            {r.kind === 'reply' && <Reply className="h-3.5 w-3.5 shrink-0 text-brand-600" aria-label="Reply" />}
            {r.hasAttachments && <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-label="Has attachments" />}
            <span className="truncate">{r.subject || '(no subject)'}</span>
          </p>
          <p className="truncate text-[11px] text-slate-500">{r.preview}</p>
        </div>
      ),
    },
    {
      key: 'kind',
      header: 'Type',
      render: (r) => <Badge tone={r.kind === 'reply' ? 'blue' : 'cyan'}>{r.kind === 'reply' ? 'Reply' : 'New mail'}</Badge>,
    },
    ...(tab !== 'others'
      ? [
          { key: 'lead', header: tab === 'partners' ? 'Partner Lead' : 'Lead', render: leadCell },
          {
            key: 'assignedTo',
            header: 'Assigned To',
            render: (r: SupportEmailRow) => <span className="whitespace-nowrap text-xs text-slate-700">{r.leads[0]?.assignedTo?.name ?? ''}</span>,
          },
        ]
      : []),
    {
      key: 'mailbox',
      header: 'Mailbox',
      render: (r) => (
        <span className="whitespace-nowrap text-[11px] text-slate-500" title={[r.mailbox, ...r.alsoIn].join(', ')}>
          {r.mailbox}
          {r.alsoIn.length > 0 && ` +${r.alsoIn.length}`}
        </span>
      ),
    },
  ]

  if (summary.isLoading) return <div className="flex justify-center py-20"><Spinner /></div>

  return (
    <div>
      <PageHeader
        title="Support"
        description="Mail that comes into the support mailboxes, matched to the student and partner leads by the sender's email."
        actions={
          user?.isSuperAdmin ? (
            <>
              <Button variant="outline" size="sm" onClick={readNow} loading={syncing.isLoading} title="Read the mailboxes now">
                <RefreshCw className="h-3.5 w-3.5" /> Check now
              </Button>
              <Button variant="outline" size="sm" onClick={() => setMailboxesOpen(true)}>
                <Mailbox className="h-3.5 w-3.5" /> Mailboxes
              </Button>
            </>
          ) : undefined
        }
      />
      {!tab ? (
        <EmptyState title="No Support tabs" description="Ask a Super Admin to give you a Support tab in Users & Access." />
      ) : (
        <>
          <Tabs
            tabs={tabs.map((t) => ({ key: t, label: TAB_LABEL[t], count: unread[t] || undefined }))}
            active={tab}
            onChange={(t) => setFilters({ tab: t, assignedTo: undefined })}
          />
          <FilterBar className="mt-3">
            <SearchInput
              value={query.search ?? ''}
              onSearch={(v) => setParam('search', v)}
              placeholder={tab === 'others' ? 'Search sender, subject…' : 'Search sender, subject, lead id, name…'}
              className="w-64"
            />
            <Select className="!w-auto" value={(query.kind as string) ?? ''} onChange={(e) => setParam('kind', e.target.value)} aria-label="Type">
              <option value="">Replies & new mails</option>
              <option value="reply">Replies</option>
              <option value="new">New mails</option>
            </Select>
            <Select className="!w-auto" value={(query.read as string) ?? ''} onChange={(e) => setParam('read', e.target.value)} aria-label="Read">
              <option value="">Read & unread</option>
              <option value="unread">Unread</option>
              <option value="read">Read</option>
            </Select>
            {tab !== 'others' && (
              <Select className="!w-auto" value={(query.assignedTo as string) ?? ''} onChange={(e) => setParam('assignedTo', e.target.value)} aria-label="Assigned to">
                <option value="">Anyone assigned</option>
                {user && <option value={user._id}>Assigned to me</option>}
                <option value="none">Not assigned</option>
              </Select>
            )}
            <Select className="!w-auto" value={(query.attachments as string) ?? ''} onChange={(e) => setParam('attachments', e.target.value)} aria-label="Attachments">
              <option value="">With or without files</option>
              <option value="yes">With attachments</option>
            </Select>
            <DateRangeFilter
              from={(query.dateFrom as string) ?? ''}
              to={(query.dateTo as string) ?? ''}
              onChange={(from, to) => setFilters({ dateFrom: from, dateTo: to })}
              label="Received Date"
              heading="Received Between"
            />
          </FilterBar>
          <DataTable
            columns={columns}
            rows={list.data?.data}
            rowKey={(r) => r._id}
            loading={list.isLoading}
            error={list.isError}
            errorDetail={list.error}
            onRetry={list.refetch}
            pagination={list.data?.pagination}
            onPageChange={(p) => setParam('page', p)}
            onPageSizeChange={(s) => setParam('page_size', s)}
            onRowClick={(r) => open(r._id)}
            rowClassName={(r) => (r.isRead ? undefined : 'bg-brand-50/30')}
            emptyTitle="No emails yet"
            emptyDescription={
              tab === 'others'
                ? 'Mail from senders that match no lead shows here.'
                : 'Replies and new mails from these leads show here as they come into the support mailboxes.'
            }
          />
        </>
      )}
      <SupportEmailDrawer id={openId} onClose={() => open(null)} />
      {user?.isSuperAdmin && <MailboxesModal open={mailboxesOpen} onClose={() => setMailboxesOpen(false)} />}
    </div>
  )
}
