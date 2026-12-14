import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import dayjs from 'dayjs'
import { Bookmark, Check, ChevronDown, Download, Filter, Headset, Plus, Search, Send, Trash2, Upload, UserPlus, X } from 'lucide-react'
import { toast } from 'sonner'
import {
  useCpAssignMutation,
  useCpDeleteSavedFilterMutation,
  useCpFilterFieldsQuery,
  useCpLeadsQuery,
  useCpMetaQuery,
  useCpSavedFiltersQuery,
  useCpSaveFilterMutation,
  useCpStageCountsQuery,
  cpExportPath,
} from '../../services/consultantsApi'
import { useCurrentUser } from '../../app/hooks'
import { can } from '../../constants/permissions'
import { DataTable, type Column } from '../../components/ui/DataTable'
import { FilterBar, PageHeader, SearchInput } from '../../components/ui/misc'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { ColumnChooser } from '../../components/ui/ColumnChooser'
import { useColumnPrefs } from '../../hooks/useColumnPrefs'
import { DateRangeFilter } from '../../components/ui/DateRangeFilter'
import { Checkbox, Input, Select } from '../../components/ui/fields'
import { Modal } from '../../components/ui/Modal'
import { authorizedDownload } from '../../lib/download'
import { cn, formatDate, formatDateTime, parseApiError, timeAgo } from '../../lib/utils'
import type { CpBulkAudience, CpLead, CpLeadListParams } from '../../types/consultants'
import { CpBulkSendModal } from './CpBulkSendModal'
import { CpStageBadge } from './CpStageBadge'
import { CP_LEADS_PATH, cpLeadPath } from './cpShared'
import CpLeadFormDrawer from './CpLeadFormDrawer'
import { CpTargetBanner } from './CpTargetBanner'
import { CUSTOM_PREFIX, showCustomValue } from './cpCustomFields'
// the student lead list's Filters drawer and its condition parsing (the fields come from Channel Partners)
import { LeadFilterPanel } from '../leads/LeadFilterPanel'
import { parseConditions } from '../leads/leadSelection'

/** URL params that are paging / sorting, not filters */
const LIST_KEYS = ['page', 'page_size', 'sort_by', 'sort_order']
/** `target`: the leads behind a Target Manager number (its name rides along as `target_label`, for the chip only) */
const FILTER_KEYS = [
  'search', 'stage', 'subStage', 'source', 'owner', 'followUp', 'createdFrom', 'createdTo', 'target',
  'partnerStatus', 'financeType', 'partnerCategory', 'handover', 'filters',
] as const
/** Additional Details filters: one of the dropdown's values, or `none` (Not set) */
const ADDITIONAL_FILTERS = [
  { key: 'partnerStatus', all: 'All partner statuses', label: 'Partner Current Status', options: 'partnerStatuses' },
  { key: 'financeType', all: 'All finance types', label: 'Finance Type', options: 'financeTypes' },
  { key: 'partnerCategory', all: 'All categories', label: 'Partner Category', options: 'partnerCategories' },
] as const
/** the table's columns, in their default order; all shown until a user changes the layout (Columns). Every field of
 *  the lead form has one (the sub-stage shows under the stage) */
const COLUMN_KEYS = [
  'leadNo', 'name', 'firmName', 'mobile', 'altMobile', 'email', 'city', 'state', 'source', 'stage', 'owner',
  'businessType', 'teamSize', 'studentsPerYear', 'website', 'partnerStatus', 'financeType', 'partnerCategory',
  'nextFollowUpAt', 'attempts', 'lastActivityAt', 'createdAt',
]
const LOCKED_COLUMNS = ['leadNo', 'name']
const SORT_KEYS: NonNullable<CpLeadListParams['sort_by']>[] = ['createdAt', 'nextFollowUpAt', 'lastActivityAt', 'name', 'leadNo']
const FOLLOW_UPS = [
  { value: 'overdue', label: 'Overdue' },
  { value: 'today', label: 'Due today' },
  { value: 'none', label: 'No follow-up' },
] as const
/** Support handover: the leads handed over to the Support team, or not */
const HANDOVER = [
  { value: '', label: 'Any handover' },
  { value: 'no', label: 'Not handed over' },
  { value: 'yes', label: 'Handed over to Support' },
] as const
/** the bulk Assign choice that clears the owner */
const UNASSIGNED = '__unassigned__'

/** a plain text cell: the value, or a dash when it is empty */
function TextCell({ value, wide }: { value: string | number | null | undefined; wide?: boolean }) {
  if (value === null || value === undefined || value === '') return <span className="text-xs text-slate-400">—</span>
  return (
    <span className={cn('block truncate text-xs text-slate-700', wide ? 'max-w-56' : 'max-w-40')} title={String(value)}>
      {value}
    </span>
  )
}

const isOverdue = (l: CpLead) => l.status === 'open' && !!l.nextFollowUpAt && dayjs(l.nextFollowUpAt).isBefore(dayjs())

/** Channel Partners › Leads: the consultant leads, apart from the student Leads list. */
export default function CpLeadsPage() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const user = useCurrentUser()
  const canCreate = can(user, 'consultants.leads', 'create')
  const canImport = can(user, 'consultants.leads', 'import')
  const canExport = can(user, 'consultants.leads', 'export')
  const canReassign = can(user, 'consultants.leads', 'reassign')
  // Communication phase 3: a bulk send to the ticked leads, or to every lead the filters match
  const canBulk = can(user, 'consultants.communication', 'edit')
  const canSelect = canReassign || canBulk
  const [bulk, setBulk] = useState<CpBulkAudience | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  // Filters (conditions on any field) and My Saved Filters, as on the student lead list
  const [filterOpen, setFilterOpen] = useState(false)
  const [savedOpen, setSavedOpen] = useState(false)
  const [saveOpen, setSaveOpen] = useState(false)
  const [filterName, setFilterName] = useState('')
  const { data: filterFields } = useCpFilterFieldsQuery()
  const { data: saved } = useCpSavedFiltersQuery()
  const [saveFilter, { isLoading: savingFilter }] = useCpSaveFilterMutation()
  const [deleteSaved] = useCpDeleteSavedFilterMutation()
  const [exporting, setExporting] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [assignTo, setAssignTo] = useState('')
  const [assign, { isLoading: assigning }] = useCpAssignMutation()
  const { data: meta } = useCpMetaQuery()
  // Custom Fields switched on (Lead Stages → Custom Fields): a column each, shown like the others — a field added later
  // shows up at the end on its own (a user can still hide it in Columns)
  const customs = useMemo(() => meta?.data.customFields ?? [], [meta])
  const allColumnKeys = useMemo(() => [...COLUMN_KEYS, ...customs.map((f) => `${CUSTOM_PREFIX}${f.key}`)], [customs])
  // which columns show and in what order: per user, in this browser (Columns). v2 (11 Dec): custom columns are shown
  // by default now, so layouts saved while they were hidden start again from the default
  const columnPrefs = useColumnPrefs(`crm.cp-leads.columns.v2.${user?._id ?? 'anon'}`, {
    allKeys: allColumnKeys,
    defaultVisible: allColumnKeys,
    locked: LOCKED_COLUMNS,
  })

  // filters straight from the URL, so a link, refresh or Back keeps them
  const filters = useMemo(() => {
    const f: Record<string, string> = {}
    FILTER_KEYS.forEach((key) => {
      const value = params.get(key)
      if (value) f[key] = value
    })
    return f
  }, [params])
  const sortParam = params.get('sort_by') as CpLeadListParams['sort_by']
  const query: CpLeadListParams = useMemo(
    () => ({
      ...filters,
      followUp: filters.followUp as CpLeadListParams['followUp'],
      handover: filters.handover as CpLeadListParams['handover'],
      page: Number(params.get('page')) || 1,
      page_size: Number(params.get('page_size')) || 25,
      sort_by: sortParam && SORT_KEYS.includes(sortParam) ? sortParam : 'createdAt',
      sort_order: params.get('sort_order') === 'asc' ? 'asc' : 'desc',
    }),
    [filters, params, sortParam]
  )
  // the chip counts: every filter but the stage (and its sub-stage), so each chip shows what clicking it would list
  const countQuery: CpLeadListParams = useMemo(() => {
    const rest = Object.fromEntries(Object.entries(filters).filter(([key]) => key !== 'stage' && key !== 'subStage'))
    return {
      ...rest,
      followUp: rest.followUp as CpLeadListParams['followUp'],
      handover: rest.handover as CpLeadListParams['handover'],
    }
  }, [filters])

  const { data, currentData, isLoading, isFetching, isError, error, refetch } = useCpLeadsQuery(query, { refetchOnFocus: true })
  const { data: counts } = useCpStageCountsQuery(countQuery, { refetchOnFocus: true })
  const stages = meta?.data.stages ?? []
  const owners = meta?.data.owners ?? []
  const sources = meta?.data.sources ?? []
  const showOwnerFilter = owners.length > 1 || canReassign
  // Support handover switched on (Lead Stages → Settings): its filter shows
  const handoverOn = !!meta?.data.settings.supportEnabled || !!params.get('handover')
  const stageId = params.get('stage') ?? ''
  const chosenStage = stages.find((s) => s._id === stageId)
  const targetId = params.get('target')
  const targetLabel = params.get('target_label')

  const pageIds = data?.data.map((l) => l._id) ?? []
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selected.includes(id))
  const hasFilters = Object.keys(filters).length > 0
  const conditions = parseConditions(params.get('filters'))

  const clearSelection = () => {
    setSelected([])
    setAssignTo('')
  }
  /** a filter change: back to page 1, selection dropped */
  const replaceParams = (next: URLSearchParams) => {
    next.delete('page')
    setParams(next, { replace: true })
    clearSelection()
  }
  const setParam = (key: string, value?: string | number) => {
    const next = new URLSearchParams(params)
    if (value === undefined || value === '') next.delete(key)
    else next.set(key, String(value))
    if (key === 'page' || key === 'page_size') setParams(next, { replace: true })
    else replaceParams(next)
  }
  const setStage = (id: string) => {
    const next = new URLSearchParams(params)
    if (id) next.set('stage', id)
    else next.delete('stage')
    next.delete('subStage') // a sub-stage belongs to the stage it was picked under
    replaceParams(next)
  }
  const setCreated = (from: string, to: string) => {
    const next = new URLSearchParams(params)
    if (from) next.set('createdFrom', from)
    else next.delete('createdFrom')
    if (to) next.set('createdTo', to)
    else next.delete('createdTo')
    replaceParams(next)
  }
  const clearTarget = () => {
    const next = new URLSearchParams(params)
    next.delete('target')
    next.delete('target_label')
    replaceParams(next)
  }
  /** a saved filter set replaces the current filters; the sorting and page size stay */
  const applySaved = (saved: Record<string, string>) => {
    const next = new URLSearchParams(saved)
    LIST_KEYS.filter((k) => k !== 'page').forEach((k) => {
      const v = params.get(k)
      if (v) next.set(k, v)
    })
    replaceParams(next)
  }
  const onSaveFilter = async () => {
    try {
      await saveFilter({ name: filterName.trim(), params: filters }).unwrap()
      toast.success('Filter saved')
      setSaveOpen(false)
      setFilterName('')
    } catch (err) {
      toast.error(parseApiError(err).message)
    }
  }
  const onDeleteSaved = async (id: string) => {
    try {
      await deleteSaved(id).unwrap()
      toast.success('Saved filter deleted')
    } catch (err) {
      toast.error(parseApiError(err).message)
    }
  }
  const clearAll = () => {
    const next = new URLSearchParams()
    LIST_KEYS.filter((k) => k !== 'page').forEach((k) => {
      const v = params.get(k)
      if (v) next.set(k, v)
    })
    replaceParams(next)
  }
  const onSort = (key: string) => {
    const next = new URLSearchParams(params)
    if (query.sort_by === key) next.set('sort_order', query.sort_order === 'asc' ? 'desc' : 'asc')
    else {
      next.set('sort_by', key)
      // names read A→Z, the next follow-up soonest first; dates newest first
      next.set('sort_order', key === 'name' || key === 'nextFollowUpAt' ? 'asc' : 'desc')
    }
    setParams(next, { replace: true })
  }

  const onExport = async () => {
    setExporting(true)
    try {
      await authorizedDownload(cpExportPath(filters), 'channel-partner-leads.xlsx')
    } catch (err) {
      toast.error(parseApiError(err).message)
    } finally {
      setExporting(false)
    }
  }

  const onAssign = async () => {
    if (!assignTo || !selected.length) return
    const owner = assignTo === UNASSIGNED ? null : assignTo
    try {
      const res = await assign({ ids: selected, owner }).unwrap()
      const { updated, skipped } = res.data
      const who = owner ? (owners.find((o) => o._id === owner)?.name ?? 'the new owner') : 'Unassigned'
      // Support handover: a handed-over lead moves only to the Support team, the others only outside it
      const skippedText = meta?.data.settings.supportEnabled
        ? ` · ${skipped} not moved (already ${owner ? `with ${who}` : 'unassigned'}, or on the other side of the Support handover)`
        : ` · ${skipped} already ${owner ? `with ${who}` : 'unassigned'}`
      toast.success(
        `${updated} lead${updated === 1 ? '' : 's'} ${owner ? `assigned to ${who}` : 'moved to Unassigned'}` + (skipped ? skippedText : '')
      )
      clearSelection()
    } catch (err) {
      toast.error(parseApiError(err).message)
    }
  }

  const selectColumn: Column<CpLead> = {
    key: '__select',
    header: '',
    className: 'w-8',
    headerNode: (
      <Checkbox
        aria-label="Select page"
        checked={allPageSelected}
        onChange={(e) =>
          setSelected((s) => (e.target.checked ? [...new Set([...s, ...pageIds])] : s.filter((id) => !pageIds.includes(id))))
        }
      />
    ),
    render: (l) => (
      <span onClick={(e) => e.stopPropagation()}>
        <Checkbox
          aria-label={`Select ${l.leadNo}`}
          checked={selected.includes(l._id)}
          onChange={(e) => setSelected((s) => (e.target.checked ? [...s, l._id] : s.filter((id) => id !== l._id)))}
        />
      </span>
    ),
  }
  const dataColumns: Column<CpLead>[] = [
    {
      key: 'leadNo',
      header: 'Lead No',
      sortable: true,
      render: (l) => (
        <Link
          to={cpLeadPath(l._id)}
          onClick={(e) => e.stopPropagation()}
          className="text-xs font-semibold text-brand-700 hover:underline"
        >
          {l.leadNo}
        </Link>
      ),
    },
    {
      key: 'name',
      header: 'Name',
      sortable: true,
      // the firm has its own column (Firm Name)
      render: (l) => (
        <p className="min-w-0 max-w-60 truncate text-sm font-medium text-slate-800" title={l.name}>
          {l.name}
        </p>
      ),
    },
    { key: 'firmName', header: 'Firm Name', render: (l) => <TextCell value={l.firmName} wide /> },
    { key: 'mobile', header: 'Mobile', render: (l) => <span className="text-xs text-slate-700">{l.mobile}</span> },
    { key: 'altMobile', header: 'Alternate Mobile', render: (l) => <TextCell value={l.altMobile} /> },
    { key: 'email', header: 'Email', render: (l) => <TextCell value={l.email} wide /> },
    { key: 'city', header: 'City', render: (l) => <span className="text-xs text-slate-600">{l.city || '—'}</span> },
    { key: 'state', header: 'State', render: (l) => <TextCell value={l.state} /> },
    {
      key: 'source',
      header: 'Source',
      render: (l) =>
        l.source ? (
          <span className="block max-w-40 truncate text-xs text-slate-600" title={l.source.name}>
            {l.source.name}
          </span>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
    {
      key: 'stage',
      header: 'Stage',
      render: (l) => (
        <div className="flex flex-col items-start gap-0.5">
          <CpStageBadge stage={l.stage} />
          {l.subStage && <span className="max-w-48 truncate text-[11px] text-slate-500" title={l.subStage.name}>{l.subStage.name}</span>}
        </div>
      ),
    },
    {
      key: 'owner',
      header: 'Owner',
      render: (l) => (
        <div className="flex flex-col items-start gap-0.5">
          {l.owner ? <span className="text-xs text-slate-700">{l.owner.name}</span> : <span className="text-xs italic text-slate-400">Unassigned</span>}
          {/* Support handover: the support person working it now (the owner stays the sales owner) */}
          {l.handedOverAt && (
            <span
              className="inline-flex items-center gap-1 text-[11px] text-pink-700"
              title={`Handed over to Support ${formatDateTime(l.handedOverAt)}${l.readOnly ? ' · view only' : ''}`}
              data-testid="cp-row-support"
            >
              <Headset className="h-3 w-3" /> {l.supportOwner?.name ?? 'Support'}
            </span>
          )}
        </div>
      ),
    },
    { key: 'businessType', header: 'Business Type', render: (l) => <TextCell value={l.businessType} /> },
    { key: 'teamSize', header: 'Team Size', align: 'center', render: (l) => <TextCell value={l.teamSize} /> },
    { key: 'studentsPerYear', header: 'Students a Year', align: 'center', render: (l) => <TextCell value={l.studentsPerYear} /> },
    { key: 'website', header: 'Website', render: (l) => <TextCell value={l.website} wide /> },
    {
      key: 'partnerStatus',
      header: 'Partner Current Status',
      render: (l) =>
        l.partnerStatus ? (
          <Badge tone={l.partnerStatus === 'Active' ? 'green' : 'slate'} dot>
            {l.partnerStatus}
          </Badge>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
    {
      key: 'financeType',
      header: 'Finance Type',
      render: (l) => <span className={cn('text-xs', l.financeType ? 'text-slate-700' : 'text-slate-400')}>{l.financeType ?? '—'}</span>,
    },
    {
      key: 'partnerCategory',
      header: 'Partner Category',
      align: 'center',
      render: (l) => (
        <span className={cn('text-xs', l.partnerCategory ? 'font-semibold text-slate-700' : 'text-slate-400')}>{l.partnerCategory ?? '—'}</span>
      ),
    },
    {
      key: 'nextFollowUpAt',
      header: 'Next Follow-up',
      sortable: true,
      render: (l) => {
        if (!l.nextFollowUpAt) return <span className="text-xs text-slate-400">—</span>
        const overdue = isOverdue(l)
        return (
          <span className={cn('text-xs', overdue ? 'font-semibold text-red-600' : 'text-slate-700')} title={overdue ? 'Overdue' : undefined}>
            {formatDateTime(l.nextFollowUpAt)}
          </span>
        )
      },
    },
    {
      key: 'attempts',
      header: 'Attempts',
      align: 'center',
      render: (l) => (
        <span
          className={cn('text-xs', l.attempts ? 'font-medium text-amber-700' : 'text-slate-400')}
          title={meta ? `Calls in a row that did not connect · dropped at ${meta.data.settings.maxAttempts}` : undefined}
        >
          {l.attempts}
        </span>
      ),
    },
    {
      key: 'lastActivityAt',
      header: 'Last Activity',
      sortable: true,
      render: (l) => (
        <span className="text-xs text-slate-600" title={formatDateTime(l.lastActivityAt)}>
          {timeAgo(l.lastActivityAt)}
        </span>
      ),
    },
    {
      key: 'createdAt',
      header: 'Created',
      sortable: true,
      render: (l) => (
        <span className="text-xs text-slate-600" title={formatDateTime(l.createdAt)}>
          {formatDate(l.createdAt)}
        </span>
      ),
    },
    ...customs.map(
      (f): Column<CpLead> => ({
        key: `${CUSTOM_PREFIX}${f.key}`,
        header: f.label,
        render: (l) => {
          const text = showCustomValue(f, l.customFields?.[f.key])
          return text ? (
            <span className="block max-w-48 truncate text-xs text-slate-700" title={text}>
              {text}
            </span>
          ) : (
            <span className="text-xs text-slate-400">—</span>
          )
        },
      })
    ),
  ]
  const columns: Column<CpLead>[] = [
    ...(canSelect ? [selectColumn] : []),
    ...columnPrefs.visibleKeys.flatMap((key) => dataColumns.filter((c) => c.key === key)),
  ]

  const chip = (key: string, label: string, count: number | undefined, active: boolean, color?: string | null) => (
    <button
      key={key}
      type="button"
      data-testid="cp-stage-chip"
      data-stage={key}
      aria-pressed={active}
      onClick={() => setStage(key === 'all' || active ? '' : key)}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
        active
          ? 'border-brand-600 bg-brand-600 text-white shadow-sm'
          : 'border-slate-300 bg-white text-slate-600 hover:border-brand-300 hover:bg-brand-50/60 hover:text-brand-700'
      )}
    >
      {color && <span aria-hidden className="h-2 w-2 rounded-full ring-1 ring-black/10" style={{ backgroundColor: color }} />}
      {label}
      {count !== undefined && (
        <span className={cn('rounded-full px-1.5 text-[10px] font-semibold', active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600')}>
          {count.toLocaleString()}
        </span>
      )}
    </button>
  )

  return (
    <>
      <CpTargetBanner />
      <PageHeader
        title="Partner Leads"
        description="Channel Partners · consultant leads"
        actions={
          <>
            {canBulk && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setBulk({ selectAll: true, filters })}
                title={hasFilters ? 'Send one template to every lead these filters match' : 'Send one template to every lead in the list'}
                data-testid="cp-bulk-all"
              >
                <Send className="h-3.5 w-3.5" /> Bulk message
              </Button>
            )}
            {canExport && (
              <Button variant="outline" size="sm" onClick={onExport} loading={exporting} data-testid="cp-export">
                {!exporting && <Download className="h-3.5 w-3.5" />} Export
              </Button>
            )}
            {canImport && (
              <Button variant="outline" size="sm" onClick={() => navigate(`${CP_LEADS_PATH}/import`)} data-testid="cp-bulk-upload">
                <Upload className="h-3.5 w-3.5" /> Bulk Upload
              </Button>
            )}
            {canCreate && (
              <Button size="sm" onClick={() => setAddOpen(true)} data-testid="cp-add-lead">
                <Plus className="h-3.5 w-3.5" /> Add Lead
              </Button>
            )}
          </>
        }
      />

      {/* stage chips: counts under every other filter */}
      <div className="-mx-4 mb-3 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&>*]:shrink-0">
        <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Stages</span>
        {chip('all', 'All', counts?.data.total, !stageId)}
        {stages.map((s) => chip(s._id, s.name, counts ? (counts.data.byStage[s._id] ?? 0) : undefined, stageId === s._id, s.color))}
      </div>

      <FilterBar
        // the grid icon (and Clear All) sit on the first row of filters, not centred between two rows
        className="lg:items-start"
        end={
          <>
            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearAll}>
                <X className="h-3.5 w-3.5" /> Clear All
              </Button>
            )}
            <ColumnChooser
              columns={dataColumns.map((c) => ({ key: c.key, label: c.header }))}
              order={columnPrefs.order}
              isVisible={columnPrefs.isVisible}
              locked={LOCKED_COLUMNS}
              onToggle={columnPrefs.toggle}
              onMove={columnPrefs.move}
              onReset={columnPrefs.reset}
              iconOnly
            />
          </>
        }
      >
        <SearchInput
          className="w-full sm:w-72 [&_input]:!h-8 [&_input]:!py-0 [&_input]:text-xs"
          value={params.get('search') ?? ''}
          onSearch={(v) => setParam('search', v.trim() || undefined)}
          placeholder="Search name, firm, mobile, email, ID…"
        />
        {/* Filters: conditions on any lead field (all must match), as on the student lead list */}
        <button
          type="button"
          onClick={() => setFilterOpen(true)}
          disabled={!filterFields}
          data-testid="cp-filters"
          className={cn(
            'inline-flex h-8 items-center gap-1.5 rounded-lg border bg-white px-2.5 text-xs shadow-sm transition-colors disabled:opacity-60',
            conditions.length ? 'border-brand-400 font-medium text-brand-700' : 'border-slate-300 text-slate-700 hover:border-slate-400'
          )}
        >
          <Filter className="h-3.5 w-3.5" /> Filters{conditions.length ? ` (${conditions.length})` : ''}
        </button>
        <div className="relative">
          <button
            type="button"
            onClick={() => setSavedOpen((o) => !o)}
            aria-expanded={savedOpen}
            data-testid="cp-saved-filters"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-700 shadow-sm transition-colors hover:border-slate-400"
          >
            <Bookmark className="h-3.5 w-3.5" /> My Saved Filters
          </button>
          {savedOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setSavedOpen(false)} />
              <div className="absolute left-0 z-40 mt-1.5 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl" data-testid="cp-saved-filters-menu">
                {!saved?.data.length && <p className="px-3 py-2 text-xs text-slate-500">No saved filters yet</p>}
                {saved?.data.map((f) => (
                  <div key={f._id} className="flex items-center justify-between gap-2 px-3 py-1.5 hover:bg-slate-50">
                    <button
                      type="button"
                      className="min-w-0 truncate text-left text-sm text-slate-700"
                      title={f.name}
                      onClick={() => {
                        applySaved(f.params)
                        setSavedOpen(false)
                      }}
                    >
                      {f.name}
                    </button>
                    <button
                      type="button"
                      className="shrink-0 rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      onClick={() => onDeleteSaved(f._id)}
                      aria-label={`Delete saved filter ${f.name}`}
                      title="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                {hasFilters && (
                  <button
                    type="button"
                    className="mt-1 block w-full border-t border-slate-100 px-3 py-2 text-left text-xs font-medium text-brand-600 hover:bg-slate-50"
                    data-testid="cp-save-current-filters"
                    onClick={() => {
                      setSavedOpen(false)
                      setSaveOpen(true)
                    }}
                  >
                    + Save Current Filters
                  </button>
                )}
              </div>
            </>
          )}
        </div>
        {chosenStage && chosenStage.subStages.length > 0 && (
          <FilterMenu
            label="Sub-stage"
            value={params.get('subStage') ?? ''}
            onChange={(v) => setParam('subStage', v || undefined)}
            options={[{ value: '', label: 'All sub-stages' }, ...chosenStage.subStages.map((sub) => ({ value: sub._id, label: sub.name }))]}
          />
        )}
        {showOwnerFilter && (
          <FilterMenu
            label="Owner"
            value={params.get('owner') ?? ''}
            onChange={(v) => setParam('owner', v || undefined)}
            options={[
              { value: '', label: 'All owners' },
              { value: 'me', label: 'Me' },
              { value: 'unassigned', label: 'Unassigned' },
              ...owners.map((o) => ({ value: o._id, label: o.name })),
            ]}
          />
        )}
        <FilterMenu
          label="Source"
          value={params.get('source') ?? ''}
          onChange={(v) => setParam('source', v || undefined)}
          options={[{ value: '', label: 'All sources' }, ...sources.map((s) => ({ value: s._id, label: s.name }))]}
        />
        <FilterMenu
          label="Follow-up"
          value={params.get('followUp') ?? ''}
          onChange={(v) => setParam('followUp', v || undefined)}
          options={[{ value: '', label: 'Any follow-up' }, ...FOLLOW_UPS]}
        />
        {handoverOn && (
          <FilterMenu
            label="Handover"
            testId="cp-filter-handover"
            value={params.get('handover') ?? ''}
            onChange={(v) => setParam('handover', v || undefined)}
            options={[...HANDOVER]}
          />
        )}
        {ADDITIONAL_FILTERS.map((f) => (
          <FilterMenu
            key={f.key}
            label={f.label}
            testId={`cp-filter-${f.key}`}
            value={params.get(f.key) ?? ''}
            onChange={(v) => setParam(f.key, v || undefined)}
            options={[
              { value: '', label: f.all },
              ...(meta?.data[f.options] ?? []).map((o) => ({ value: o, label: o })),
              { value: 'none', label: 'Not set' },
            ]}
          />
        ))}
        <DateRangeFilter from={params.get('createdFrom') ?? ''} to={params.get('createdTo') ?? ''} onChange={setCreated} />
      </FilterBar>

      {targetId && (
        <div className="-mt-2 mb-3 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Filtered By</span>
          <span
            data-testid="cp-target-filter-chip"
            className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-brand-50 py-0.5 pl-2.5 pr-1 font-medium text-brand-700"
          >
            Leads behind a target{targetLabel ? `: ${targetLabel}` : ''}
            <button
              type="button"
              aria-label="Remove target filter"
              title="Remove"
              onClick={clearTarget}
              className="rounded-full p-0.5 text-brand-500 hover:bg-brand-100 hover:text-brand-800"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        </div>
      )}

      {canSelect && selected.length > 0 && (
        <div className="sticky top-0 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm shadow-sm">
          <b className="text-brand-800">{selected.length} selected</b>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {canBulk && (
              <Button size="sm" variant="outline" className="bg-white" onClick={() => setBulk({ leadIds: selected })} data-testid="cp-bulk-selected">
                <Send className="h-3.5 w-3.5" /> Send message
              </Button>
            )}
            {canReassign && (
              <>
            <Select
              aria-label="Assign to"
              data-testid="cp-assign-owner"
              className="!h-8 !w-auto !py-0 bg-white text-xs"
              value={assignTo}
              onChange={(e) => setAssignTo(e.target.value)}
            >
              <option value="">Assign to…</option>
              <option value={UNASSIGNED}>Unassigned</option>
              {owners.map((o) => (
                <option key={o._id} value={o._id}>
                  {o.name}
                  {o.support ? ' (Support)' : ''}
                </option>
              ))}
            </Select>
            <Button size="sm" onClick={onAssign} loading={assigning} disabled={!assignTo} data-testid="cp-assign">
              {!assigning && <UserPlus className="h-3.5 w-3.5" />} Assign
            </Button>
              </>
            )}
            <Button size="sm" variant="ghost" onClick={clearSelection}>
              Clear
            </Button>
          </div>
        </div>
      )}

      <DataTable
        columns={columns}
        rows={data?.data}
        rowKey={(l) => l._id}
        // skeletons only while these filters have no rows yet: a background refresh keeps the table
        loading={isLoading || (isFetching && !currentData)}
        error={isError}
        errorMessage={isError ? parseApiError(error).message : undefined}
        errorDetail={error}
        onRetry={refetch}
        emptyTitle={hasFilters ? 'No Leads Found' : 'No Channel Partners leads yet'}
        emptyDescription={
          hasFilters
            ? 'No Channel Partners leads match these filters.'
            : 'Consultant leads added here or by bulk upload will appear in this list.'
        }
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" onClick={clearAll}>
              Clear Filters
            </Button>
          ) : canCreate ? (
            <Button size="sm" onClick={() => setAddOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Add Lead
            </Button>
          ) : undefined
        }
        sortBy={query.sort_by}
        sortOrder={query.sort_order}
        onSort={onSort}
        pagination={data?.pagination}
        pageSizes={[25, 50, 100]}
        onPageChange={(page) => setParam('page', page)}
        onPageSizeChange={(size) => {
          const next = new URLSearchParams(params)
          next.set('page_size', String(size))
          next.delete('page')
          setParams(next, { replace: true })
        }}
        onRowClick={(l) => navigate(cpLeadPath(l._id))}
        rowClassName={(l) => (isOverdue(l) ? 'bg-red-50/40 [&>td:first-child]:shadow-[inset_3px_0_0_var(--danger)]' : undefined)}
      />

      <CpLeadFormDrawer open={addOpen} onClose={() => setAddOpen(false)} />
      {filterOpen && filterFields && (
        <LeadFilterPanel
          open
          title="Filter Partner Leads"
          onClose={() => setFilterOpen(false)}
          fields={filterFields.data.fields}
          value={conditions}
          onApply={(c) => setParam('filters', c.length ? JSON.stringify(c) : undefined)}
        />
      )}
      <Modal
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        title="Save Filter"
        description="The filters set now (search, stage, quick filters and conditions), under a name only you see"
        size="sm"
        footer={
          <Button loading={savingFilter} disabled={!filterName.trim()} onClick={onSaveFilter} data-testid="cp-save-filter">
            Save
          </Button>
        }
      >
        <Input
          value={filterName}
          onChange={(e) => setFilterName(e.target.value)}
          placeholder="e.g. Rajasthan, Category A, no follow-up"
          maxLength={80}
          data-testid="cp-save-filter-name"
        />
      </Modal>
      {bulk && (
        <CpBulkSendModal
          audience={bulk}
          who={
            'leadIds' in bulk
              ? `${bulk.leadIds.length} selected lead${bulk.leadIds.length === 1 ? '' : 's'}`
              : hasFilters
                ? 'every lead these filters match'
                : 'every lead in the list'
          }
          onClose={() => {
            if ('leadIds' in bulk) clearSelection()
            setBulk(null)
          }}
        />
      )}
    </>
  )
}

/** a filter menu with more options than this gets a search box */
const MENU_SEARCH_FROM = 8

/**
 * A filter in the student Leads filter-bar look: a button as wide as its text (the chevron right after it) and as
 * high as the bar's other buttons, opening a list to pick one option. The first option is "all" (value '');
 * any other choice shows the button in the brand colour.
 */
function FilterMenu({
  label,
  value,
  onChange,
  options,
  testId,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: readonly { value: string; label: string }[]
  testId?: string
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const current = options.find((o) => o.value === value) ?? options[0]
  const active = !!value && current?.value === value
  const term = search.trim().toLowerCase()
  const shown = term ? options.filter((o) => o.label.toLowerCase().includes(term)) : options
  const close = () => {
    setOpen(false)
    setSearch('')
  }
  return (
    <div className="relative" onKeyDown={(e) => e.key === 'Escape' && close()}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        data-testid={testId}
        title={label}
        onClick={() => (open ? close() : setOpen(true))}
        className={cn(
          'inline-flex h-8 max-w-56 cursor-pointer items-center gap-1 rounded-lg border bg-white px-2.5 text-xs shadow-sm transition-colors',
          active ? 'border-brand-400 font-medium text-brand-700' : 'border-slate-300 text-slate-700 hover:border-slate-400'
        )}
      >
        <span className="truncate">{current?.label}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={close} />
          <div className="absolute left-0 top-full z-50 mt-1.5 w-56 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
            {options.length > MENU_SEARCH_FROM && (
              <div className="relative mb-1">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={`Search ${label.toLowerCase()}…`}
                  aria-label={`Search ${label.toLowerCase()}`}
                  className="h-8 w-full rounded-lg border border-slate-200 pl-7 pr-2 text-xs focus:border-brand-400 focus:outline-none"
                />
              </div>
            )}
            <div role="listbox" aria-label={label} className="max-h-64 overflow-y-auto">
              {shown.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  role="option"
                  aria-selected={o.value === value}
                  onClick={() => {
                    onChange(o.value)
                    close()
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-slate-50',
                    o.value === value ? 'font-medium text-brand-700' : 'text-slate-700'
                  )}
                >
                  <span className="truncate">{o.label}</span>
                  {o.value === value && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              ))}
              {!shown.length && <p className="px-2.5 py-1.5 text-xs text-slate-400">No match</p>}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
