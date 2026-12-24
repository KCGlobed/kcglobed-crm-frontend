import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Bookmark, Download, Filter, Headset, Info, Mail, MessageCircle, MessageSquareText, PhoneCall, Plus, Trash2, Upload, UserPlus, X } from 'lucide-react'
import { toast } from 'sonner'
import {
  useDeleteSavedFilterMutation,
  useFilterFieldsQuery,
  useListLeadsQuery,
  useSaveFilterMutation,
  useSavedFiltersQuery,
  type LeadListParams,
} from '../../services/leadsApi'
import { useCurrentUser } from '../../app/hooks'
import { useMasterBootstrapQuery } from '../../services/mastersApi'
import { activeSubStages, firstTouchOptions, firstTouchSubOptions, keepFirstTouchSubs } from '../../lib/stages'
import { can } from '../../constants/permissions'
import { isAdminLike } from '../../lib/roles'
import { DataTable, type Column } from '../../components/ui/DataTable'
import { ColumnChooser } from '../../components/ui/ColumnChooser'
import { FilterBar, PageHeader, SearchInput } from '../../components/ui/misc'
import { Button } from '../../components/ui/Button'
import { DateRangeFilter } from '../../components/ui/DateRangeFilter'
import { NoActivityFilter } from '../../components/ui/NoActivityFilter'
import { Checkbox, Input } from '../../components/ui/fields'
import { Modal } from '../../components/ui/Modal'
import { cn, formatDate, parseApiError } from '../../lib/utils'
import { useColumnPrefs } from '../../hooks/useColumnPrefs'
import type { FilterField, Lead } from '../../types/models'
import { QuickAddDrawer } from './QuickAddDrawer'
import { ExportLeadsModal } from './ExportLeadsModal'
import { OwnerMultiSelect } from './OwnerMultiSelect'
import { CheckboxMultiSelect } from '../../components/ui/CheckboxMultiSelect'
import { TimelineFilter, type TimelineValue } from './TimelineFilter'
import { LeadFilterPanel } from './LeadFilterPanel'
import { BulkAssignModal } from './BulkAssignModal'
import { parseConditions, type LeadSelection } from './leadSelection'
import { BulkSendModal } from './BulkSendModal'
import { DEFAULT_VISIBLE_COLUMNS, LOCKED_COLUMNS } from './leadColumns'
import { useLeadColumns } from './useLeadColumns'
import { LeadRowActions } from './LeadRowActions'
import { startQueue } from '../../features/telephony/callQueue'
import { useTelephonyEnabled } from '../../features/telephony/useLiveCalls'
import { useQueueForDialerMutation } from '../../services/telephonyApi'


/** URL params that are not lead filters: paging, sorting, the dashboard's `from` marker and the name a
 * Target Manager link carries for its chip */
const PAGE_SIZES = [25, 50, 100, 250, 500, 1000]
/** the backend queues at most this many leads per Progressive call */
const MAX_PROGRESSIVE = 500
const LIST_KEYS = ['page', 'page_size', 'sort_by', 'sort_order', 'from', 'target_label', 'an_title']
// HIDDEN for now: filter fields the backend offers but the panel leaves out.
// - tag: no screen assigns tags to leads yet
const HIDDEN_FILTER_FIELDS = ['tag']
// HIDDEN for now: every Meta (Facebook Lead Ads) filter field — campaign, ad set, ad, form,
// Meta lead ID — whatever key, label or group the backend sends it under. Delete this
// function's uses to bring them back.
const isMetaFilterField = (f: FilterField) => /meta/i.test(f.key) || /\bmeta\b/i.test(f.label) || /\bmeta\b/i.test(f.group)
const isHiddenFilterField = (f: FilterField) => HIDDEN_FILTER_FIELDS.includes(f.key) || isMetaFilterField(f)
/** Quick-filter pill names (the backend's smart filter keys), in Title Case. */
const SMART_LABELS: Record<string, string> = {
  new_today: 'New Today',
  untouched: 'Untouched',
  not_connected: 'Not Connected',
  followups_all: 'All Follow-ups',
  followups_today: 'Follow-ups Today',
  overdue: 'Overdue',
  interested: 'Interested',
  not_interested: 'Not Interested',
  no_activity_3d: 'No Activity 3+ Days',
  re_enquired: 'Re-enquired',
  unassigned: 'Unassigned',
  owner_inactive: 'Inactive Counsellors',
}
const smartLabel = (key: string) => SMART_LABELS[key] ?? key.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')

/**
 * Filters that arrive by link (e.g. a dashboard drill-down) and have no control
 * of their own in the bar: shown as removable chips so it is clear why the list
 * is narrowed. Names come from the filter-field options already loaded.
 */
function linkedFilterChips(params: URLSearchParams, fields: FilterField[] | undefined): { key: string; text: string }[] {
  const label = (key: string, value: string) => fields?.find((f) => f.key === key)?.options?.find((o) => o.value === value)?.label
  const chips: { key: string; text: string }[] = []
  const sources = (params.get('source') ?? '').split(',').filter(Boolean)
  if (sources.length === 1) chips.push({ key: 'source', text: `Source: ${label('source', sources[0]) ?? 'selected source'}` })
  else if (sources.length > 1) chips.push({ key: 'source', text: `Source: ${sources.length} sources` })
  const owner = params.get('owner')
  if (owner) chips.push({ key: 'owner', text: `Counsellor: ${label('owner', owner) ?? 'selected counsellor'}` })
  const status = params.get('status')
  if (status) chips.push({ key: 'status', text: `Status: ${label('status', status) ?? status}` })
  if (params.get('assigned') === 'true') chips.push({ key: 'assigned', text: 'Assigned to a Counsellor' })
  if (params.get('unassigned') === 'true') chips.push({ key: 'unassigned', text: 'Unassigned' })
  if (params.get('rr_pool') === 'true') chips.push({ key: 'rr_pool', text: 'In round-robin pool' })
  if (params.get('target')) chips.push({ key: 'target', text: `Target: ${params.get('target_label') || 'selected target'}` })
  const dialled = params.get('dialled_on')
  if (dialled) chips.push({ key: 'dialled_on', text: `Dialled on ${formatDate(dialled)}` })
  // Analytics click-through: an_metric / an_key (+ the analytics filters as an_*)
  if (params.get('an_metric')) chips.push({ key: 'an_metric', text: `Analytics: ${params.get('an_title') || 'selected chart'}` })
  return chips
}

export default function LeadsListPage() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const user = useCurrentUser()
  const admin = isAdminLike(user)
  // bulk select for everyone who has a bulk action: assign needs leads.reassign, bulk SMS / email / WhatsApp needs the
  // same send permission as a single send (a counsellor only ever sees and selects their own leads)
  const canSendBulk = can(user, 'communications', 'create')
  // click-to-dial: a Call action per row and "Start calling" through the list (the dialer must be set up)
  const { enabled: dialerEnabled, status: telephonyStatus } = useTelephonyEnabled()
  // auto-dialer: the selected leads become their owner's next progressive calls (each owner's own campaign)
  const canAutoDial = !!telephonyStatus?.myDialer?.enabled || !!user?.isSuperAdmin
  const canBulk = can(user, 'leads', 'reassign') || canSendBulk || canAutoDial
  const [queueForDialer, { isLoading: queueing }] = useQueueForDialerMutation()
  const canCall = dialerEnabled && can(user, 'leads', 'edit')
  const [quickAddOpen, setQuickAddOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [filterOpen, setFilterOpen] = useState(false)
  const [saveOpen, setSaveOpen] = useState(false)
  const [savedOpen, setSavedOpen] = useState(false)
  const [filterName, setFilterName] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const selectedSet = useMemo(() => new Set(selected), [selected])
  const [allMatching, setAllMatching] = useState(false)
  const [bulkAction, setBulkAction] = useState<'assign' | 'sms' | 'email' | 'whatsapp' | null>(null)

  // the static lead columns plus one per active custom field (Masters → Custom fields)
  const { columns: leadColumns, keys: leadColumnKeys } = useLeadColumns()
  const columnPrefs = useColumnPrefs(`crm.leads.columns.v2.${user?._id ?? 'anon'}`, {
    allKeys: leadColumnKeys,
    defaultVisible: DEFAULT_VISIBLE_COLUMNS,
    locked: LOCKED_COLUMNS,
  })

  const query: LeadListParams = useMemo(() => {
    const q: LeadListParams = {
      page: Number(params.get('page')) || 1,
      page_size: Number(params.get('page_size')) || 25,
      // enquiredAt = last enquiry (re-enquiry bumps it) falling back to created —
      // so a duplicate enquiry floats its lead back to the top of the list
      sort_by: params.get('sort_by') ?? 'enquiredAt',
      sort_order: (params.get('sort_order') as 'asc' | 'desc') ?? 'desc',
    }
    params.forEach((value, key) => {
      if (!LIST_KEYS.includes(key) && value) q[key] = value
    })
    return q
  }, [params])

  // refreshed every 30 s (and on returning to the tab): the filters live in the URL, so each refresh re-runs the same
  // query, and selection / open panels are local state that a refresh doesn't touch
  const { data, currentData, isLoading, isFetching, isError, error, refetch } = useListLeadsQuery(query, {
    // big pages (250+) are heavy to load, so they refresh every 2 minutes instead
    pollingInterval: query.page_size && query.page_size > 100 ? 120_000 : 30_000,
    skipPollingIfUnfocused: true,
    refetchOnFocus: true,
  })
  const { data: meta } = useFilterFieldsQuery()
  const { data: masters } = useMasterBootstrapQuery()
  // Stage / Sub-stage are multiselects: ?stage=id1,id2&sub_stage=id3,id4
  const stageIds = (params.get('stage') ?? '').split(',').filter(Boolean)
  const subStageIds = (params.get('sub_stage') ?? '').split(',').filter(Boolean)
  const chosenStages = (masters?.data.stages ?? []).filter((s) => stageIds.includes(s._id))
  const subStageOptions = chosenStages.flatMap((s) => activeSubStages(s).map((sub) => ({ value: sub._id, label: sub.name, group: s.name })))
  const setStages = (ids: string[]) => {
    const next = new URLSearchParams(params)
    if (ids.length) next.set('stage', ids.join(','))
    else next.delete('stage')
    // a sub-stage only makes sense under a chosen stage: keep the ones whose stage is still chosen
    const allowed = new Set((masters?.data.stages ?? []).filter((s) => ids.includes(s._id)).flatMap((s) => activeSubStages(s).map((sub) => sub._id)))
    const keep = subStageIds.filter((id) => allowed.has(id))
    if (keep.length) next.set('sub_stage', keep.join(','))
    else next.delete('sub_stage')
    replaceParams(next)
  }
  // First Touch: the first stage (and disposition) the lead was moved to, wherever it is now —
  // ?first_stage=id1,id2 (__none__ = not touched yet) & ?first_sub_stage=id3. Untouched / Re-enquired are never a
  // first touch (the backend skips them), so they are not offered.
  const firstStageIds = (params.get('first_stage') ?? '').split(',').filter(Boolean)
  const firstSubStageIds = (params.get('first_sub_stage') ?? '').split(',').filter(Boolean)
  const firstStageOptions = firstTouchOptions(masters?.data.stages)
  const firstSubStageOptions = firstTouchSubOptions(masters?.data.stages, firstStageIds)
  const setFirstStages = (ids: string[]) => {
    const next = new URLSearchParams(params)
    if (ids.length) next.set('first_stage', ids.join(','))
    else next.delete('first_stage')
    const keep = keepFirstTouchSubs(masters?.data.stages, ids, firstSubStageIds)
    if (keep.length) next.set('first_sub_stage', keep.join(','))
    else next.delete('first_sub_stage')
    replaceParams(next)
  }
  const { data: saved } = useSavedFiltersQuery()
  const [saveFilter, { isLoading: savingFilter }] = useSaveFilterMutation()
  const [deleteSaved] = useDeleteSavedFilterMutation()

  const filters: Record<string, string> = {}
  params.forEach((v, k) => {
    if (v && !LIST_KEYS.includes(k)) filters[k] = v
  })
  const conditions = parseConditions(params.get('filters'))
  const total = data?.pagination.total_results ?? 0
  const pageIds = data?.data.map((l) => l._id) ?? []
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedSet.has(id))

  const clearSelection = () => {
    setSelected([])
    setAllMatching(false)
  }

  const replaceParams = (next: URLSearchParams) => {
    next.set('page', '1')
    setParams(next, { replace: true })
    clearSelection()
  }
  const setParam = (key: string, value?: string | number) => {
    const next = new URLSearchParams(params)
    if (value === undefined || value === '' || value === null) next.delete(key)
    else next.set(key, String(value))
    if (key === 'page' || key === 'page_size') setParams(next, { replace: true })
    else replaceParams(next)
  }

  const createdFrom = params.get('created_from') ?? ''
  const createdTo = params.get('created_to') ?? ''
  const createdFromTime = params.get('created_from_time') ?? ''
  const createdToTime = params.get('created_to_time') ?? ''
  // both dates (and their optional HH:MM times) in one URL update, so a preset never loses half the range
  const setDateRange = (from: string, to: string, fromTime = '', toTime = '') => {
    const next = new URLSearchParams(params)
    const put = (key: string, value: string) => (value ? next.set(key, value) : next.delete(key))
    put('created_from', from)
    put('created_to', to)
    put('created_from_time', from ? fromTime : '')
    put('created_to_time', to ? toTime : '')
    replaceParams(next)
  }
  // the same, for another <prefix>_from / _to / _from_time / _to_time range (Last Activity)
  const rangeOf = (prefix: string) => ({
    from: params.get(`${prefix}_from`) ?? '',
    to: params.get(`${prefix}_to`) ?? '',
    fromTime: params.get(`${prefix}_from_time`) ?? '',
    toTime: params.get(`${prefix}_to_time`) ?? '',
  })
  const setRangeParams = (prefix: string) => (from: string, to: string, fromTime = '', toTime = '') => {
    const next = new URLSearchParams(params)
    const put = (key: string, value: string) => (value ? next.set(key, value) : next.delete(key))
    put(`${prefix}_from`, from)
    put(`${prefix}_to`, to)
    put(`${prefix}_from_time`, from ? fromTime : '')
    put(`${prefix}_to_time`, to ? toTime : '')
    replaceParams(next)
  }
  const lastActivity = rangeOf('last_activity')
  // Timeline filter: ?activity_type=sms,stage&activity_from=…&activity_to=…&activity_from_time=…&activity_to_time=…
  const timeline: TimelineValue = {
    types: (params.get('activity_type') ?? '').split(',').filter(Boolean),
    ...rangeOf('activity'),
  }
  const setTimeline = (v: TimelineValue) => {
    const next = new URLSearchParams(params)
    const put = (key: string, value: string) => (value ? next.set(key, value) : next.delete(key))
    put('activity_type', v.types.join(','))
    put('activity_from', v.from)
    put('activity_to', v.to)
    put('activity_from_time', v.from ? v.fromTime : '')
    put('activity_to_time', v.to ? v.toTime : '')
    replaceParams(next)
  }

  const onSort = (key: string) => {
    const next = new URLSearchParams(params)
    if (query.sort_by === key) next.set('sort_order', query.sort_order === 'asc' ? 'desc' : 'asc')
    else {
      next.set('sort_by', key)
      next.set('sort_order', 'desc')
    }
    setParams(next, { replace: true })
  }

  const applySaved = (p: Record<string, string>) => {
    const next = new URLSearchParams(p)
    replaceParams(next)
  }

  const hasFilters = Object.keys(filters).length > 0
  const clearAll = () => replaceParams(new URLSearchParams())

  const onAutoDialFirst = async () => {
    try {
      // called one by one, top to bottom as the list shows them
      const rank = new Map(pageIds.map((id, i) => [id, i]))
      const leadIds = [...selected].sort((a, b) => (rank.get(a) ?? pageIds.length) - (rank.get(b) ?? pageIds.length))
      const res = await queueForDialer({ leadIds }).unwrap()
      const { queued, skipped, mine } = res.data
      const reasons = [...new Set(skipped.map((s) => s.reason))].join(', ')
      if (mine) {
        // the counsellor's own leads: the Progressive calling panel calls them one at a time, in this order
        toast.success(`${mine} lead${mine === 1 ? '' : 's'} queued — calling them one by one.`)
      }
      if (queued > (mine ?? 0)) {
        const others = queued - (mine ?? 0)
        toast.success(
          `${others} lead${others === 1 ? '' : 's'} queued for their owners — it starts when they press Start.`
        )
      }
      if (skipped.length) toast.warning(`${skipped.length} skipped: ${reasons}`)
      if (queued) clearSelection()
    } catch (err) {
      toast.error(parseApiError(err).message)
    }
  }

  const selection: LeadSelection = {
    allMatching,
    ids: selected,
    filters,
    count: allMatching ? total : selected.length,
  }

  const selectColumn: Column<Lead> = {
    key: '__select',
    header: '',
    className: 'w-8',
    headerNode: (
      <Checkbox
        aria-label="Select page"
        checked={allPageSelected}
        onChange={(e) => {
          setAllMatching(false)
          setSelected((s) => (e.target.checked ? [...new Set([...s, ...pageIds])] : s.filter((id) => !pageIds.includes(id))))
        }}
      />
    ),
    render: (l) => (
      <span onClick={(e) => e.stopPropagation()}>
        <Checkbox
          aria-label={`Select ${l.leadNo}`}
          checked={allMatching || selectedSet.has(l._id)}
          onChange={(e) => {
            setAllMatching(false)
            setSelected((s) => (e.target.checked ? [...s, l._id] : s.filter((id) => id !== l._id)))
          }}
        />
      </span>
    ),
  }
  const actionsColumn: Column<Lead> = {
    key: '__actions',
    header: '',
    align: 'right',
    className: 'w-10',
    render: (l) => <LeadRowActions lead={l} />,
  }
  const visibleColumns = columnPrefs.visibleKeys.map((key) => leadColumns.find((c) => c.key === key)!).filter(Boolean)
  const columns = [...(canBulk ? [selectColumn] : []), ...visibleColumns, ...(canCall ? [actionsColumn] : [])]
  // "Start calling": the selected leads, else this page, one after the other (each opens with ?dial=1)
  const callableIds = (selected.length ? (data?.data.filter((l) => selectedSet.has(l._id)) ?? []) : (data?.data ?? [])).map((l) => l._id)
  const startCalling = () => {
    const first = startQueue(callableIds, smart ? smartLabel(smart) : params.get('search') ? 'search' : undefined)
    if (!first) return toast.error('No leads to call')
    navigate(`/app/leads/${first}?dial=1`)
  }
  const smart = params.get('smart')
  const chips = linkedFilterChips(params, meta?.data.fields)
  // Owner dropdown: the backend sends the owner field only to team managers and above, with options already scoped to them
  const ownerField = meta?.data.fields.find((f) => f.key === 'owner')
  const sourceField = meta?.data.fields.find((f) => f.key === 'source')
  // the dropdown already shows the chosen owner, so its "Counsellor: …" chip is left out
  const shownChips = chips.filter((c) => !(ownerField?.options?.length && c.key === 'owner'))
  // "Not Connected" pill: the backend lists it as a smart filter from this release on. Against an
  // older backend (e.g. production before deploy) it falls back to the plain stage filter instead.
  const notConnectedStage = masters?.data.stages.find((s) => s.name.trim().toLowerCase() === 'not connected')
  const backendHasNotConnected = meta?.data.smartFilters.some((f) => f.key === 'not_connected') ?? false
  const notConnectedActive = !smart && !!notConnectedStage && params.get('stage') === notConnectedStage._id
  const toggleNotConnected = () => {
    if (!notConnectedStage) return
    const next = new URLSearchParams(params)
    next.delete('smart')
    next.delete('sub_stage')
    if (notConnectedActive) next.delete('stage')
    else next.set('stage', notConnectedStage._id)
    replaceParams(next)
  }
  const clearQuick = () => {
    const next = new URLSearchParams(params)
    next.delete('smart')
    if (notConnectedActive) {
      next.delete('stage')
      next.delete('sub_stage')
    }
    replaceParams(next)
  }
  const pill = (key: string, label: string, active: boolean, onClick: () => void, title: string) => (
    <button
      key={key}
      onClick={onClick}
      className={cn(
        'relative rounded-full border px-3 py-1 text-xs font-medium transition-colors',
        active
          ? 'border-brand-600 bg-brand-600 text-white shadow-sm'
          : 'border-slate-300 bg-white text-slate-600 hover:border-brand-300 hover:bg-brand-50/60 hover:text-brand-700'
      )}
      title={title}
    >
      {label}
    </button>
  )

  return (
    <>
      <PageHeader
        title="Leads"
        description={data ? `${total} leads ${admin ? 'in the CRM' : user?.dataScope === 'own' ? 'assigned to you' : 'in your team'} · auto-refreshes every 30 s` : undefined}
        actions={
          <>
            {canCall && callableIds.length > 0 && (
              <Button variant="outline" size="sm" onClick={startCalling} title="Call these leads one after the other, from this page" data-testid="start-calling">
                <PhoneCall className="h-3.5 w-3.5" /> Start calling{selected.length ? ` (${selected.length})` : ''}
              </Button>
            )}
            {can(user, 'leads', 'export') && (
              <Button variant="outline" size="sm" onClick={() => setExportOpen(true)}>
                <Download className="h-3.5 w-3.5" /> Export
              </Button>
            )}
            {can(user, 'leads', 'import') && (
              <Button variant="outline" size="sm" onClick={() => navigate('/app/leads/import')}>
                <Upload className="h-3.5 w-3.5" /> Bulk Upload
              </Button>
            )}
            {can(user, 'leads', 'create') && (
              <Button size="sm" onClick={() => setQuickAddOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> Quick Add
              </Button>
            )}
          </>
        }
      />

      {/* GL-34 smart filters */}
      <div className="-mx-4 mb-3 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&>*]:shrink-0">
        <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Quick Filters</span>
        {pill('all', 'Show All', !smart && !notConnectedActive, clearQuick, 'All leads, no quick filter')}
        {/* the fixed "No Activity 3+ Days" pill is hidden: the No Activity date filter below replaces it */}
        {meta?.data.smartFilters.filter((f) => f.key !== 'no_activity_3d' || smart === f.key).flatMap((f) => [
          pill(f.key, smartLabel(f.key), smart === f.key, () => setParam('smart', smart === f.key ? undefined : f.key), f.label),
          // fallback pill sits where the backend's own not_connected filter would, right after Untouched
          ...(f.key === 'untouched' && !backendHasNotConnected && notConnectedStage
            ? [pill('not_connected', 'Not Connected', notConnectedActive, toggleNotConnected, 'Stage = Not Connected')]
            : []),
        ])}
        {ownerField?.options?.length ? (
          <OwnerMultiSelect
            options={ownerField.options}
            value={(params.get('owner') ?? '').split(',').filter(Boolean)}
            onChange={(ids) => setParam('owner', ids.length ? ids.join(',') : undefined)}
          />
        ) : null}
        {sourceField?.options?.length ? (
          <OwnerMultiSelect
            noun="Latest Source"
            plural="Latest Sources"
            options={sourceField.options}
            value={(params.get('source') ?? '').split(',').filter(Boolean)}
            onChange={(ids) => setParam('source', ids.length ? ids.join(',') : undefined)}
          />
        ) : null}
        {meta?.data.utmSources?.length ? (
          <OwnerMultiSelect
            noun="UTM Source"
            plural="UTM Sources"
            options={meta.data.utmSources}
            value={(params.get('utm_sources') ?? '').split(',').filter(Boolean)}
            onChange={(ids) => setParam('utm_sources', ids.length ? ids.join(',') : undefined)}
          />
        ) : null}
        {/* First Touch: the first stage (then disposition) the lead was moved to, wherever it is now */}
        {masters ? (
          <OwnerMultiSelect noun="First Touch" plural="First Touch" options={firstStageOptions} value={firstStageIds} onChange={setFirstStages} />
        ) : null}
        {firstSubStageOptions.length > 0 && (
          <OwnerMultiSelect
            noun="First Disposition"
            plural="First Dispositions"
            options={firstSubStageOptions}
            value={firstSubStageIds}
            onChange={(ids) => setParam('first_sub_stage', ids.length ? ids.join(',') : undefined)}
          />
        )}
        <NoActivityFilter
          className="[&>button]:h-7 [&>button]:rounded-lg [&>button]:text-xs"
          value={params.get('no_activity_before') ?? ''}
          onChange={(day) => setParam('no_activity_before', day || undefined)}
        />
      </div>

      <FilterBar
        end={
          <>
            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearAll}>
                <X className="h-3.5 w-3.5" /> Clear All
              </Button>
            )}
            <ColumnChooser
              columns={leadColumns.map((c) => ({ key: c.key, label: c.header }))}
              order={columnPrefs.order}
              isVisible={columnPrefs.isVisible}
              locked={LOCKED_COLUMNS}
              onToggle={columnPrefs.toggle}
              onMove={columnPrefs.move}
              onReset={columnPrefs.reset}
            />
          </>
        }
      >
        <SearchInput
          className="w-full sm:w-72"
          value={params.get('search') ?? ''}
          onSearch={(v) => setParam('search', v || undefined)}
          placeholder="Search name, mobile, email, ID…"
        />
        {/* Lead Stages sheet: stage, then its sub-stages */}
        <CheckboxMultiSelect
          ariaLabel="Stage"
          allLabel="All Stages"
          plural="Stages"
          searchPlaceholder="Search stage…"
          options={(masters?.data.stages ?? []).map((s) => ({ value: s._id, label: s.name }))}
          value={stageIds}
          onChange={setStages}
        />
        {subStageOptions.length > 0 && (
          <CheckboxMultiSelect
            ariaLabel="Sub-stage"
            allLabel="All Sub-stages"
            plural="Sub-stages"
            searchPlaceholder="Search sub-stage…"
            options={subStageOptions}
            value={subStageIds}
            onChange={(ids) => setParam('sub_stage', ids.length ? ids.join(',') : undefined)}
          />
        )}
        <Button variant={conditions.length ? 'secondary' : 'outline'} size="sm" onClick={() => setFilterOpen(true)}>
          <Filter className="h-3.5 w-3.5" /> Filters{conditions.length ? ` (${conditions.length})` : ''}
        </Button>
        <div className="relative">
          <Button variant="outline" size="sm" onClick={() => setSavedOpen((o) => !o)}>
            <Bookmark className="h-3.5 w-3.5" /> My Saved Filters
          </Button>
          {savedOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setSavedOpen(false)} />
              <div className="absolute left-0 z-40 mt-1.5 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-[var(--shadow-md)]">
                {!saved?.data.length && <p className="px-3 py-2 text-xs text-slate-500">No saved filters yet</p>}
                {saved?.data.map((f) => (
                  <div key={f._id} className="flex items-center justify-between px-3 py-1.5 hover:bg-slate-50">
                    <button
                      type="button"
                      className="truncate text-left text-sm text-slate-700"
                      onClick={() => {
                        applySaved(f.params)
                        setSavedOpen(false)
                      }}
                    >
                      {f.name}
                    </button>
                    <button type="button" className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => deleteSaved(f._id)} aria-label={`Delete saved filter ${f.name}`} title="Delete">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                {Object.keys(filters).length > 0 && (
                  <button
                    type="button"
                    className="mt-1 block w-full border-t border-slate-100 px-3 py-2 text-left text-xs font-medium text-brand-600 hover:bg-slate-50"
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
        {/* created-date range dropdown — filters on the lead's Created On date (backend created_from/created_to) */}
        <DateRangeFilter withTime from={createdFrom} to={createdTo} fromTime={createdFromTime} toTime={createdToTime} onChange={setDateRange} />
        {/* last activity on the lead (Lead.last_activity_at, backend last_activity_from/_to + times) */}
        <DateRangeFilter
          withTime
          label="Last Activity"
          heading="Last Activity Between"
          from={lastActivity.from}
          to={lastActivity.to}
          fromTime={lastActivity.fromTime}
          toTime={lastActivity.toTime}
          onChange={setRangeParams('last_activity')}
        />
        {/* what happened on the lead's timeline, and when (backend activity_type / activity_from / activity_to) */}
        <TimelineFilter value={timeline} onApply={setTimeline} />
      </FilterBar>

      {shownChips.length > 0 && (
        <div className="-mt-2 mb-3 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Filtered By</span>
          {shownChips.map((c) => (
            <span key={c.key} className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-brand-50 py-0.5 pl-2.5 pr-1 font-medium text-brand-700">
              {c.text}
              <button
                type="button"
                aria-label={`Remove filter ${c.text}`}
                title="Remove"
                onClick={() => {
                  const next = new URLSearchParams(params)
                  next.delete(c.key)
                  if (c.key === 'target') next.delete('target_label')
                  if (c.key === 'dialled_on') next.delete('dialled_by')
                  if (c.key === 'an_metric') [...params.keys()].filter((k) => k.startsWith('an_')).forEach((k) => next.delete(k))
                  replaceParams(next)
                }}
                className="rounded-full p-0.5 text-brand-500 hover:bg-brand-100 hover:text-brand-800"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {data?.notice && (
        <div role="status" className="mb-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <Info className="h-4 w-4 shrink-0" /> {data.notice}
        </div>
      )}

      {canBulk && (selected.length > 0 || allMatching) && (
        <div className="sticky top-0 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm shadow-sm">
          <b className="text-brand-800">{selection.count} selected</b>
          {!allMatching && allPageSelected && total > pageIds.length && (
            <button type="button" className="text-xs font-medium text-brand-700 underline" onClick={() => setAllMatching(true)}>
              Select all {total} matching this filter
            </button>
          )}
          <div className="ml-auto flex flex-wrap gap-2">
            {canAutoDial && (
              <Button
                size="sm"
                variant="secondary"
                loading={queueing}
                disabled={allMatching || selected.length > MAX_PROGRESSIVE}
                title={allMatching || selected.length > MAX_PROGRESSIVE ? `Select up to ${MAX_PROGRESSIVE} leads to call them one by one` : 'Your dialer calls these leads one after the other — the next starts when a call ends'}
                onClick={onAutoDialFirst}
              >
                <Headset className="h-3.5 w-3.5" /> Progressive call
              </Button>
            )}
            {can(user, 'leads', 'reassign') && (
              <Button size="sm" onClick={() => setBulkAction('assign')}>
                <UserPlus className="h-3.5 w-3.5" /> Assign
              </Button>
            )}
            {canSendBulk && (
              <>
                <Button size="sm" variant="outline" onClick={() => setBulkAction('sms')}>
                  <MessageSquareText className="h-3.5 w-3.5" /> Bulk SMS
                </Button>
                <Button size="sm" variant="outline" onClick={() => setBulkAction('email')}>
                  <Mail className="h-3.5 w-3.5" /> Bulk Email
                </Button>
                <Button size="sm" variant="outline" onClick={() => setBulkAction('whatsapp')}>
                  <MessageCircle className="h-3.5 w-3.5" /> Bulk WhatsApp
                </Button>
              </>
            )}
            {can(user, 'leads', 'export') && (
              <Button size="sm" variant="outline" onClick={() => setExportOpen(true)}>
                <Download className="h-3.5 w-3.5" /> Export
              </Button>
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
        // skeletons only while the rows for these filters aren't loaded yet: a background refresh keeps the table
        loading={isLoading || (isFetching && !currentData)}
        error={isError}
        errorMessage={isError ? parseApiError(error).message : undefined}
        onRetry={refetch}
        emptyTitle={hasFilters ? 'No Leads Found' : 'No Leads Yet'}
        emptyDescription={hasFilters ? 'There are no leads matching your current search or filters.' : 'Leads from Meta, Quick Add and bulk upload will appear here.'}
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" onClick={clearAll}>
              Clear Filters
            </Button>
          ) : undefined
        }
        errorDetail={error}
        sortBy={query.sort_by}
        sortOrder={query.sort_order}
        onSort={onSort}
        pagination={data?.pagination}
        pageSizes={PAGE_SIZES}
        onPageChange={(page) => setParam('page', page)}
        onPageSizeChange={(size) => {
          // back to page 1: the current page number may not exist at the new size
          const next = new URLSearchParams(params)
          next.set('page_size', String(size))
          next.set('page', '1')
          setParams(next, { replace: true })
        }}
        onRowClick={(l) => navigate(`/app/leads/${l._id}`)}
        rowClassName={(l) => (l.isOverdue ? 'bg-red-50/40 [&>td:first-child]:shadow-[inset_3px_0_0_var(--danger)]' : undefined)}
      />

      {quickAddOpen && <QuickAddDrawer open onClose={() => setQuickAddOpen(false)} />}
      {exportOpen && (
        <ExportLeadsModal
          open
          onClose={() => setExportOpen(false)}
          filters={params}
          visibleColumnKeys={columnPrefs.visibleKeys}
          total={total}
          // ticked rows → only those; "select all N matching" → the whole filtered list, as before
          selectedIds={allMatching ? undefined : selected}
        />
      )}
      {filterOpen && meta && (
        <LeadFilterPanel
          open
          onClose={() => setFilterOpen(false)}
          fields={meta.data.fields.filter((f) => !isHiddenFilterField(f))}
          value={conditions}
          onApply={(c) => setParam('filters', c.length ? JSON.stringify(c) : undefined)}
        />
      )}
      {bulkAction === 'assign' && <BulkAssignModal selection={selection} onClose={() => setBulkAction(null)} onDone={() => { setBulkAction(null); clearSelection() }} />}
      {(bulkAction === 'sms' || bulkAction === 'email' || bulkAction === 'whatsapp') && (
        <BulkSendModal channel={bulkAction} selection={selection} onClose={() => setBulkAction(null)} />
      )}
      <Modal
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        title="Save Filter"
        size="sm"
        footer={
          <Button
            loading={savingFilter}
            disabled={!filterName.trim()}
            onClick={async () => {
              try {
                await saveFilter({ name: filterName.trim(), params: filters }).unwrap()
                toast.success('Filter saved')
                setSaveOpen(false)
                setFilterName('')
              } catch (err) {
                toast.error(parseApiError(err).message)
              }
            }}
          >
            Save
          </Button>
        }
      >
        <Input value={filterName} onChange={(e) => setFilterName(e.target.value)} placeholder="e.g. Pune leads, not contacted" maxLength={80} />
      </Modal>
    </>
  )
}
