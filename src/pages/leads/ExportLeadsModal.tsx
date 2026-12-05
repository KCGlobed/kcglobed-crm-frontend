import { useState, type ReactNode } from 'react'
import { Download, FileSpreadsheet, FileText, Search } from 'lucide-react'
import { toast } from 'sonner'
import { useAppSelector } from '../../app/hooks'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { API_BASE_URL } from '../../constants/config'
import { cn, downloadBlob, parseApiError } from '../../lib/utils'
import { useFilterFieldsQuery } from '../../services/leadsApi'
import { useLeadColumns } from './useLeadColumns'

// GL-38: up to 10,000 rows download at once; larger exports are prepared in the background
const EXPORT_LIMIT = 10_000
// "Choose Columns": the last picked columns, remembered in this browser only
const PICKED_KEY = 'crm.leadExport.columns'
const GROUP_ORDER = ['Lead', 'Profile', 'Counsellor discussion', 'Custom fields']
// "Stage changes up to": adds 1st … Nth Stage Change columns (backend caps it at 100)
const MAX_STAGE_CHANGES = 100

type Format = 'csv' | 'xlsx'
type ColumnChoice = 'visible' | 'all' | 'custom'

function ordinal(n: number): string {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'
  return `${n}${suffix}`
}

function readPicked(): string[] | null {
  try {
    const saved = JSON.parse(localStorage.getItem(PICKED_KEY) ?? 'null')
    return Array.isArray(saved) && saved.length ? saved.filter((k) => typeof k === 'string') : null
  } catch {
    return null
  }
}

function savePicked(keys: string[]) {
  try {
    localStorage.setItem(PICKED_KEY, JSON.stringify(keys))
  } catch {
    /* storage blocked: the choice just isn't remembered */
  }
}

function Choice({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'flex flex-1 items-start gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors',
        active ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500' : 'border-slate-200 hover:border-slate-300'
      )}
    >
      {children}
    </button>
  )
}

/**
 * Lead export (SOW ID 32): the current search + filters, within the user's
 * data scope and field masking, as CSV or Excel, with the visible or all columns.
 */
export function ExportLeadsModal({
  open,
  onClose,
  filters,
  visibleColumnKeys,
  total,
  selectedIds,
}: {
  open: boolean
  onClose: () => void
  /** the list's URL params (page/sort are ignored) */
  filters: URLSearchParams
  /** table columns currently shown, in order */
  visibleColumnKeys: string[]
  total?: number
  /** the rows ticked in the list: only these are exported (the filters are then ignored) */
  selectedIds?: string[]
}) {
  const selectedOnly = !!selectedIds?.length
  const accessToken = useAppSelector((s) => s.auth.accessToken)
  const [format, setFormat] = useState<Format>('xlsx')
  const [columns, setColumns] = useState<ColumnChoice>('visible')
  const [busy, setBusy] = useState(false)

  const { columns: leadColumns } = useLeadColumns()
  // Column names and groups as the export file heads them (sent by the backend with the filter fields)
  const { data: meta } = useFilterFieldsQuery()
  const serverColumns = meta?.data.exportColumns ?? []
  const info = new Map(serverColumns.map((c) => [c.key, c]))
  // every column the backend can export: the table's first (in its order), then the ones the table has no column
  // for (e.g. Partner, Stage Timeline, the hidden Meta / Tags columns, text profile and discussion fields)
  const allExportKeys = [...new Set([
    ...leadColumns.flatMap((c) => c.exportKeys), 'subStage', 'channel', ...serverColumns.map((c) => c.key),
  ])]
  const visibleExportKeys = leadColumns.filter((c) => visibleColumnKeys.includes(c.key))
    .sort((a, b) => visibleColumnKeys.indexOf(a.key) - visibleColumnKeys.indexOf(b.key))
    .flatMap((c) => c.exportKeys)
  const activeFilters = [...filters.entries()].filter(([k, v]) => v && !['page', 'page_size', 'sort_by', 'sort_order'].includes(k))
  const labelOf = (key: string) => info.get(key)?.label ?? key
  // every column offered, the table's visible ones first (in the table's order), then the rest
  const offered = [...new Set([...visibleExportKeys, ...allExportKeys])]
  const [picked, setPicked] = useState<string[] | null>(null) // null = not opened yet this time
  const chosen = picked ?? (readPicked() ?? visibleExportKeys).filter((k) => offered.includes(k))
  const [query, setQuery] = useState('')
  const pick = (keys: string[]) => {
    const next = offered.filter((k) => keys.includes(k)) // keeps the file's column order stable
    setPicked(next)
    savePicked(next)
  }
  const toggle = (key: string) => pick(chosen.includes(key) ? chosen.filter((k) => k !== key) : [...chosen, key])
  const q = query.trim().toLowerCase()
  const groups = GROUP_ORDER.map((group) => ({
    group,
    keys: offered.filter((k) => (info.get(k)?.group ?? 'Lead') === group && (!q || labelOf(k).toLowerCase().includes(q))),
  })).filter((g) => g.keys.length)
  const exportKeys = columns === 'visible' ? visibleExportKeys : columns === 'all' ? allExportKeys : chosen
  const [stageChanges, setStageChanges] = useState('')
  const stageCount = stageChanges.trim() === '' ? 0 : Number(stageChanges)
  const stageError = Number.isInteger(stageCount) && stageCount >= 0 && stageCount <= MAX_STAGE_CHANGES
    ? null : `Enter a whole number from 1 to ${MAX_STAGE_CHANGES}`

  const onExport = async () => {
    setBusy(true)
    try {
      // ticked rows go in a POST body: hundreds of ids would not fit in a URL
      const qs = new URLSearchParams(selectedOnly ? [] : activeFilters)
      qs.set('format', format)
      qs.set('columns', exportKeys.join(','))
      if (stageCount > 0) qs.set('stage_changes', String(stageCount))
      const res = await fetch(`${API_BASE_URL}/leads/export?${qs.toString()}`, selectedOnly
        ? {
            method: 'POST',
            headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ leadIds: selectedIds }),
          }
        : { headers: { Authorization: `Bearer ${accessToken}` } })
      if (!res.ok) throw { data: await res.json().catch(() => null) }
      if (res.status === 202) {
        const body = await res.json()
        toast.success(body.message)
        onClose()
        return
      }
      downloadBlob(await res.blob(), `leads-export-${new Date().toISOString().slice(0, 10)}.${format}`)
      toast.success('Export downloaded')
      onClose()
    } catch (err) {
      toast.error(parseApiError(err).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Export Leads"
      description={selectedOnly
        ? 'Exports only the leads you selected in the list, within your access.'
        : 'Exports the leads matching your current search and filters, within your access.'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={onExport} loading={busy} disabled={!exportKeys.length || !!stageError}>
            <Download className="h-3.5 w-3.5" /> Download
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <p className="mb-1.5 text-xs font-medium text-slate-600">Format</p>
          <div className="flex gap-2">
            <Choice active={format === 'xlsx'} onClick={() => setFormat('xlsx')}>
              <FileSpreadsheet className="mt-0.5 h-4 w-4 text-emerald-600" />
              <span>
                <span className="block font-medium text-slate-700">Excel (.xlsx)</span>
                <span className="text-slate-500">Opens directly in Excel / Sheets</span>
              </span>
            </Choice>
            <Choice active={format === 'csv'} onClick={() => setFormat('csv')}>
              <FileText className="mt-0.5 h-4 w-4 text-slate-500" />
              <span>
                <span className="block font-medium text-slate-700">CSV</span>
                <span className="text-slate-500">Plain text, any tool</span>
              </span>
            </Choice>
          </div>
        </div>

        <div>
          <p className="mb-1.5 text-xs font-medium text-slate-600">Columns</p>
          <div className="flex gap-2">
            <Choice active={columns === 'visible'} onClick={() => setColumns('visible')}>
              <span>
                <span className="block font-medium text-slate-700">Visible Columns</span>
                <span className="text-slate-500">{visibleExportKeys.length} fields, in the table's order</span>
              </span>
            </Choice>
            <Choice active={columns === 'all'} onClick={() => setColumns('all')}>
              <span>
                <span className="block font-medium text-slate-700">All Columns</span>
                <span className="text-slate-500">{allExportKeys.length} fields</span>
              </span>
            </Choice>
            <Choice active={columns === 'custom'} onClick={() => setColumns('custom')}>
              <span>
                <span className="block font-medium text-slate-700">Choose Columns</span>
                <span className="text-slate-500">{chosen.length} selected</span>
              </span>
            </Choice>
          </div>
          {columns === 'custom' && (
            <div className="mt-2 rounded-lg border border-slate-200">
              <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2">
                <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <input
                  className="min-w-0 flex-1 border-0 bg-transparent p-0 text-xs text-slate-800 focus:outline-none focus:ring-0"
                  placeholder="Search columns…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Search columns"
                />
                <button type="button" className="text-xs font-medium text-brand-600 hover:underline" onClick={() => pick(offered)}>
                  Select all
                </button>
                <button type="button" className="text-xs font-medium text-slate-500 hover:underline" onClick={() => pick(visibleExportKeys)}>
                  Visible only
                </button>
                <button type="button" className="text-xs font-medium text-slate-500 hover:underline" onClick={() => pick([])}>
                  Clear
                </button>
              </div>
              <div className="max-h-64 space-y-3 overflow-y-auto px-3 py-2">
                {groups.map(({ group, keys }) => (
                  <div key={group}>
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{group}</p>
                    <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
                      {keys.map((key) => (
                        <label key={key} className="flex items-center gap-2 text-xs text-slate-700">
                          <input type="checkbox" checked={chosen.includes(key)} onChange={() => toggle(key)} />
                          <span className="truncate">{labelOf(key)}</span>
                          {visibleExportKeys.includes(key) && <span className="shrink-0 text-[10px] text-slate-400">in table</span>}
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
                {!groups.length && <p className="py-2 text-center text-xs text-slate-500">No column matches “{query}”</p>}
              </div>
              {!chosen.length && (
                <p className="border-t border-slate-200 px-3 py-1.5 text-xs text-amber-700">Select at least one column to export.</p>
              )}
            </div>
          )}
        </div>

        <div>
          <label htmlFor="export-stage-changes" className="mb-1.5 block text-xs font-medium text-slate-600">
            Stage changes up to
          </label>
          <div className="flex items-center gap-2">
            <input
              id="export-stage-changes"
              type="number"
              min={1}
              max={MAX_STAGE_CHANGES}
              step={1}
              inputMode="numeric"
              placeholder="e.g. 10"
              value={stageChanges}
              onChange={(e) => setStageChanges(e.target.value)}
              className={cn(
                'w-28 rounded-lg border px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-1',
                stageError ? 'border-red-400 focus:ring-red-400' : 'border-slate-200 focus:border-brand-500 focus:ring-brand-500'
              )}
            />
            <span className="text-xs text-slate-500">
              {stageCount > 0 && !stageError
                ? `Adds ${stageCount * 2} columns: 1st Stage Change, 1st Remark${stageCount === 1 ? '' : ` … ${ordinal(stageCount)} Stage Change, ${ordinal(stageCount)} Remark`}`
                : `Optional, max ${MAX_STAGE_CHANGES}. Each stage change, oldest first as in the timeline, with the notes added while the lead was at that stage.`}
            </span>
          </div>
          {stageError && <p className="mt-1 text-xs text-red-600">{stageError}</p>}
        </div>

        <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          {selectedOnly ? (
            <p>
              <b className="text-slate-800">{selectedIds.length.toLocaleString()}</b> selected lead{selectedIds.length === 1 ? '' : 's'} will be exported.
            </p>
          ) : total !== undefined && (
            <p>
              <b className="text-slate-800">{total.toLocaleString()}</b> lead{total === 1 ? '' : 's'} will be exported
              {total > EXPORT_LIMIT && ' — more than 10,000, so the file is prepared in the background and the download link (valid 24 hours) arrives in your notifications'}.
            </p>
          )}
          <p className="mt-0.5 text-slate-500">
            {selectedOnly ? 'Only the selected leads, whatever the filters.' : activeFilters.length ? `${activeFilters.length} filter${activeFilters.length === 1 ? '' : 's'} applied.` : 'No filters applied.'}{' '}
            All Columns include the student profile and counsellor discussion fields. The export is logged.
          </p>
        </div>
      </div>
    </Modal>
  )
}
