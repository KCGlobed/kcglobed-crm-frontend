import { Fragment, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react'
import { toast } from 'sonner'
import {
  cpTemplatePath,
  useCpImportCreateCustomFieldMutation,
  useCpImportMutation,
  useCpImportPreviewMutation,
  useCpImportValidateMutation,
  useCpMetaQuery,
} from '../../services/consultantsApi'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { FormField, Select } from '../../components/ui/fields'
import { Card, PageHeader } from '../../components/ui/misc'
import { authorizedDownload } from '../../lib/download'
import { cn, parseApiError } from '../../lib/utils'
import type { BadgeTone } from '../../lib/status'
import type {
  CpCustomFieldBody,
  CpImportColumnStatus,
  CpImportField,
  CpImportPreview,
  CpImportResult,
  CpImportValidation,
  CpImportValue,
} from '../../types/consultants'
import { CP_LEADS_PATH } from './cpShared'
import { CpCustomFieldForm } from './CpCustomFieldForm'
import { CUSTOM_PREFIX, CUSTOM_TYPE_LABEL } from './cpCustomFields'

const ACCEPT = ['.xlsx', '.xls', '.csv']
const MAX_ROWS = 5000
/** the per-column choice that is a decision, not a field */
const SKIP = '__skip__'
/** the per-column choice that opens "+ Create new custom field" under the column */
const CREATE = '__create__'
/** "FIRM  NAME" → "Firm Name": a new custom field's suggested name */
const titleCase = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase().replace(/(^|[\s(])\S/g, (m) => m.toUpperCase())
/** the per-value choice: leave the field empty for that text */
const EMPTY = '__empty__'
/** in the value choices: every value of the column not matched otherwise → empty */
const ANY = '*'
const STATUS_TONE: Record<CpImportColumnStatus, BadgeTone> = { mapped: 'green', unmapped: 'amber', skipped: 'slate' }
const STATUS_LABEL: Record<CpImportColumnStatus, string> = { mapped: 'Mapped', unmapped: 'Unmapped', skipped: 'Skipped' }

/** lead field → Excel column */
type Mapping = Record<string, string>
/** lookup field → text in the file (or ANY) → option value, or null = leave empty */
type ValueChoices = Record<string, Record<string, string | null>>
type Choices = { mapping: Mapping; skipped: string[]; values: ValueChoices }

/**
 * Channel Partners › Leads › Bulk Upload, like the student Bulk Upload: file → one decision per Excel column (auto-
 * matched to a lead field by its name; otherwise map it or skip it) → one decision per value of the Source and
 * Additional Details columns (matched by name; otherwise pick one or leave it empty) → assignment and default source →
 * the first rows as they would go in → Check file (nothing added) → Confirm. The upload waits until every column and
 * every value has a decision.
 */
export default function CpImportPage() {
  const navigate = useNavigate()
  const { data: meta, isLoading: metaLoading } = useCpMetaQuery()
  const [runPreview, { isLoading: previewing }] = useCpImportPreviewMutation()
  const [runValidate, { isLoading: validating }] = useCpImportValidateMutation()
  const [importLeads, { isLoading: uploading }] = useCpImportMutation()
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<CpImportPreview | null>(null)
  const [mapping, setMapping] = useState<Mapping>({})
  const [skipped, setSkipped] = useState<string[]>([])
  const [values, setValues] = useState<ValueChoices>({})
  const [owner, setOwner] = useState('')
  const [source, setSource] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  /** the whole-file check shown before Confirm; any change to a choice clears it */
  const [validation, setValidation] = useState<CpImportValidation | null>(null)
  const [result, setResult] = useState<CpImportResult | null>(null)
  const [downloading, setDownloading] = useState(false)
  // a new key empties the file input after a reset
  const [inputKey, setInputKey] = useState(0)
  // choices can change faster than the file is re-read: only the latest answer updates the page
  const lastRequest = useRef(0)
  // "+ Create new custom field" for a column: which column, the server's field errors, and the fields made here
  // (listed before the next preview answer brings them)
  const [createField, { isLoading: creatingField }] = useCpImportCreateCustomFieldMutation()
  const [creatingFor, setCreatingFor] = useState<string | null>(null)
  const [createErrors, setCreateErrors] = useState<Record<string, string>>({})
  const [madeHere, setMadeHere] = useState<CpImportField[]>([])

  // not the Support team: they take leads only by the Support handover
  const owners = (meta?.data.owners ?? []).filter((o) => !o.support)
  const sources = meta?.data.sources ?? []
  const fields = [...(preview?.fields ?? []), ...madeHere.filter((m) => !preview?.fields.some((f) => f.key === m.key))]
  const headers = preview?.headers ?? []
  const fieldOf = new Map(Object.entries(mapping).map(([field, header]) => [header, field]))
  const statusOf = (header: string): CpImportColumnStatus =>
    fieldOf.has(header) ? 'mapped' : skipped.includes(header) ? 'skipped' : 'unmapped'
  const unmapped = headers.filter((h) => statusOf(h) === 'unmapped')
  const count = (status: CpImportColumnStatus) => headers.filter((h) => statusOf(h) === status).length
  const requiredMissing = fields.filter((f) => f.required && !mapping[f.key])
  const lookupFields = fields.filter((f) => f.lookup && mapping[f.key] && preview?.values[f.key])
  const unresolved = Object.values(preview?.unresolved ?? {}).reduce((a, b) => a + b, 0)
  const shownFields = fields.filter((f) => mapping[f.key])
  const blocker = !preview
    ? null
    : requiredMissing.length
      ? `Map a column to ${requiredMissing.map((f) => f.label).join(' and ')} (step 2)`
      : unmapped.length
        ? `${unmapped.length} column${unmapped.length === 1 ? ' is' : 's are'} not decided yet: map or skip (step 2)`
        : unresolved
          ? `${unresolved} value${unresolved === 1 ? ' is' : 's are'} not matched: choose or leave empty (step 3)`
          : null
  const steps = { values: 3, options: lookupFields.length ? 4 : 3 }
  const previewStep = steps.options + 1

  const downloadTemplate = async () => {
    setDownloading(true)
    try {
      await authorizedDownload(cpTemplatePath, 'channel-partners-template.xlsx')
    } catch (err) {
      toast.error(parseApiError(err).message)
    } finally {
      setDownloading(false)
    }
  }

  /** Re-reads the file with these choices (none: the first read, columns auto-matched by name). */
  const refresh = async (picked: File, choices: Choices | null) => {
    const id = ++lastRequest.current
    const form = new FormData()
    form.append('file', picked)
    if (choices) {
      form.append('mapping', JSON.stringify(choices.mapping))
      form.append('skipped', JSON.stringify(choices.skipped))
      form.append('values', JSON.stringify(choices.values))
    }
    try {
      const res = await runPreview(form).unwrap()
      if (id !== lastRequest.current) return
      setPreview(res.data)
      setMapping(res.data.mapping)
      setSkipped(res.data.skipped)
    } catch (err) {
      if (id !== lastRequest.current) return
      const { message, errors: fieldErrors } = parseApiError(err)
      if (!choices) {
        // the file itself could not be read
        setFile(null)
        setPreview(null)
        setErrors({ file: fieldErrors.file ?? message })
        setInputKey((k) => k + 1)
      }
      toast.error(message)
    }
  }

  const pick = (picked: File | undefined) => {
    setErrors({})
    setCreatingFor(null)
    setPreview(null)
    setMapping({})
    setSkipped([])
    setValues({})
    setValidation(null)
    if (!picked) return setFile(null)
    if (!ACCEPT.some((ext) => picked.name.toLowerCase().endsWith(ext))) {
      setFile(null)
      setErrors({ file: 'Upload an .xlsx, .xls or .csv file' })
      return
    }
    setFile(picked)
    void refresh(picked, null)
  }

  const update = (next: Partial<Choices>) => {
    const choices = { mapping: next.mapping ?? mapping, skipped: next.skipped ?? skipped, values: next.values ?? values }
    setMapping(choices.mapping)
    setSkipped(choices.skipped)
    setValues(choices.values)
    setValidation(null)
    if (file) void refresh(file, choices)
  }

  /** One Excel column: a lead field (the column it had before becomes unmapped), Skip, or back to undecided. */
  const decide = (header: string, choice: string) => {
    const nextMapping: Mapping = Object.fromEntries(Object.entries(mapping).filter(([, h]) => h !== header))
    const nextValues = { ...values }
    const was = fieldOf.get(header)
    if (was) delete nextValues[was] // its value choices belonged to this column
    const nextSkipped = skipped.filter((h) => h !== header)
    if (choice === SKIP) nextSkipped.push(header)
    else if (choice) {
      if (nextMapping[choice]) delete nextValues[choice]
      nextMapping[choice] = header
    }
    update({ mapping: nextMapping, skipped: nextSkipped, values: nextValues })
  }
  const skipAllUnmapped = () => update({ skipped: [...skipped, ...unmapped] })

  /** "+ Create new custom field" for a column: made (Import permission is enough), then the column is mapped to it. */
  const onCreateField = async (header: string, body: CpCustomFieldBody) => {
    try {
      const made = (await createField(body).unwrap()).data
      const key = `${CUSTOM_PREFIX}${made.key}`
      setMadeHere((m) => [
        ...m,
        { key, label: made.label, required: false, lookup: false, custom: true, type: made.type, options: made.options, hint: CUSTOM_TYPE_LABEL[made.type] },
      ])
      setCreatingFor(null)
      setCreateErrors({})
      toast.success(`Custom field added: ${made.label}`)
      decide(header, key)
    } catch (err) {
      const { message, errors: fieldErrors } = parseApiError(err)
      setCreateErrors(fieldErrors)
      toast.error(message)
    }
  }

  const chooseValue = (field: string, text: string, choice: string) => {
    const forField = { ...(values[field] ?? {}) }
    if (choice === '') delete forField[text]
    else forField[text] = choice === EMPTY ? null : choice
    update({ values: { ...values, [field]: forField } })
  }
  const setRestEmpty = (field: string, on: boolean) => {
    const forField = { ...(values[field] ?? {}) }
    if (on) forField[ANY] = null
    else delete forField[ANY]
    update({ values: { ...values, [field]: forField } })
  }
  /** what the value's dropdown shows: the choice made here, else the same-name option, else the column's "rest empty" */
  const valueOf = (field: string, item: CpImportValue) => {
    const local = values[field] ?? {}
    if (item.text in local) return local[item.text] ?? EMPTY
    return item.match ?? (ANY in local ? EMPTY : '')
  }

  const fullForm = () => {
    const form = new FormData()
    form.append('file', file!)
    form.append('mapping', JSON.stringify(mapping))
    form.append('skipped', JSON.stringify(skipped))
    form.append('values', JSON.stringify(values))
    if (owner) form.append('owner', owner)
    if (source) form.append('source', source)
    return form
  }
  const onValidate = async () => {
    setErrors({})
    try {
      const res = await runValidate(fullForm()).unwrap()
      setValidation(res.data)
    } catch (err) {
      const { message, errors: fieldErrors } = parseApiError(err)
      setErrors(fieldErrors)
      toast.error(message)
    }
  }
  const onConfirm = async () => {
    try {
      const res = await importLeads(fullForm()).unwrap()
      setResult(res.data)
      toast.success(res.message || `${res.data.created} lead(s) added`)
    } catch (err) {
      const { message, errors: fieldErrors } = parseApiError(err)
      setErrors(fieldErrors)
      setValidation(null)
      toast.error(message)
    }
  }

  const reset = () => {
    setResult(null)
    setCreatingFor(null)
    setFile(null)
    setPreview(null)
    setMapping({})
    setSkipped([])
    setValues({})
    setValidation(null)
    setErrors({})
    setInputKey((k) => k + 1)
  }

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Partner Leads', to: CP_LEADS_PATH }, { label: 'Bulk Upload' }]}
        title="Bulk Upload Partner Leads"
        description={`Excel or CSV · up to ${MAX_ROWS.toLocaleString()} rows. Adds Channel Partners (consultant) leads only — never student leads.`}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => navigate(CP_LEADS_PATH)}>
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Partner Leads
            </Button>
            <Button variant="outline" size="sm" onClick={downloadTemplate} loading={downloading}>
              {!downloading && <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />} Download template
            </Button>
          </>
        }
      />

      {result ? (
        <Card title="Upload finished" className="max-w-4xl">
          <div className="space-y-4">
            <Totals
              items={[
                ['Rows in file', result.total, 'text-slate-800'],
                ['Added', result.created, 'text-emerald-700'],
                ['Duplicates skipped', result.duplicates.length, 'text-amber-700'],
                ['Invalid rows', result.invalid.length, 'text-red-700'],
                ['Also in student Leads (flagged)', result.alsoInStudentLeads, 'text-sky-700'],
              ]}
            />
            {result.created > 0 && (
              <p className="text-xs text-slate-600">
                {result.owner ? (
                  <>
                    All added leads are assigned to <b className="font-medium text-slate-800">{result.owner}</b>.
                  </>
                ) : (
                  'The added leads are unassigned — assign them from the Partner Leads list.'
                )}
                {result.alsoInStudentLeads > 0 &&
                  ` ${result.alsoInStudentLeads} of them share a mobile or email with a student lead: flagged on the lead, never merged.`}
              </p>
            )}
            <IssueTables duplicates={result.duplicates} invalid={result.invalid} />
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => navigate(CP_LEADS_PATH)}>Go to Partner Leads</Button>
              <Button variant="outline" onClick={reset}>
                Upload another file
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          <Card title="1 · File">
            <div className="space-y-3">
              <FormField label="File" required error={errors.file} hint=".xlsx, .xls or .csv · the first row holds the column names">
                <label
                  className={cn(
                    'flex cursor-pointer items-center gap-3 rounded-lg border border-dashed px-4 py-3 text-sm hover:bg-slate-50',
                    errors.file ? 'border-red-400 text-red-700' : 'border-slate-300 text-slate-600'
                  )}
                >
                  <input
                    key={inputKey}
                    type="file"
                    accept={ACCEPT.join(',')}
                    className="sr-only"
                    data-testid="cp-import-file"
                    onChange={(e) => pick(e.target.files?.[0])}
                  />
                  <FileSpreadsheet className="h-5 w-5 shrink-0 text-emerald-600" />
                  <span className="min-w-0 truncate">{file ? file.name : 'Choose a file…'}</span>
                  {previewing && !preview && <span className="ml-auto shrink-0 text-xs text-slate-500">Reading file…</span>}
                  {preview && (
                    <span className="ml-auto shrink-0 text-xs text-slate-500" data-testid="cp-import-size">
                      {preview.totalRows.toLocaleString()} rows · {preview.headers.length} columns
                    </span>
                  )}
                </label>
              </FormField>
              <ul className="list-disc space-y-1 pl-4 text-[11px] leading-4 text-slate-500">
                <li>At most {MAX_ROWS.toLocaleString()} rows a file. Columns are matched by their name; map or skip the rest below.</li>
                <li>A mobile or email already on a Channel Partners lead is skipped as a duplicate.</li>
                <li>One that is also on a student lead is still added, and flagged — never merged.</li>
                <li>New leads start in the first open stage.</li>
              </ul>
            </div>
          </Card>

          {preview && (
            <>
              <Card
                title={`2 · Map columns · ${headers.length} in file`}
                actions={
                  <div className="flex items-center gap-1.5">
                    <Badge tone="green">{count('mapped')} mapped</Badge>
                    <Badge tone="amber">{count('unmapped')} unmapped</Badge>
                    <Badge tone="slate">{count('skipped')} skipped</Badge>
                  </div>
                }
              >
                <div className="space-y-2" data-testid="cp-import-columns">
                  {unmapped.length > 0 && (
                    <div
                      role="alert"
                      className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
                    >
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span className="flex-1">
                        {unmapped.length} column{unmapped.length === 1 ? ' is' : 's are'} not mapped and will not be imported. Map{' '}
                        {unmapped.length === 1 ? 'it' : 'each one'} to a lead field, or skip it.
                      </span>
                      <Button variant="outline" size="sm" onClick={skipAllUnmapped} data-testid="cp-skip-unmapped">
                        Skip all unmapped
                      </Button>
                    </div>
                  )}
                  {requiredMissing.length > 0 && (
                    <p className="text-xs font-medium text-red-700">Required: map a column to {requiredMissing.map((f) => f.label).join(' and ')}.</p>
                  )}
                  <div className="max-h-[32rem] overflow-auto rounded-lg border border-slate-200">
                    <table className="w-full min-w-[40rem] text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-50 text-slate-500">
                        <tr>
                          <th className="px-3 py-1.5 text-left">Excel column</th>
                          <th className="px-3 py-1.5 text-left">Sample values</th>
                          <th className="w-72 px-3 py-1.5 text-left">Import as</th>
                          <th className="px-3 py-1.5 text-left">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {preview.columns.map((c) => {
                          const status = statusOf(c.header)
                          const field = fieldOf.get(c.header)
                          const target = fields.find((f) => f.key === field)
                          return (
                            <Fragment key={c.header}>
                            <tr className={cn(status === 'unmapped' && 'bg-amber-50/60', status === 'skipped' && 'text-slate-400')}>
                              <td className="px-3 py-1.5 align-top">
                                <p className={cn('font-medium text-slate-800', status === 'skipped' && 'text-slate-400 line-through')}>{c.header}</p>
                                <p className="text-[11px] text-slate-400">
                                  {c.filled} of {preview.totalRows} filled{c.distinct ? ` · ${c.distinct} distinct` : ''}
                                </p>
                              </td>
                              <td className="max-w-64 px-3 py-1.5 align-top text-slate-500">
                                <span className="line-clamp-2" title={c.values.join(' · ')}>
                                  {c.values.slice(0, 3).join(' · ') || '—'}
                                </span>
                              </td>
                              <td className="px-3 py-1.5 align-top">
                                <Select
                                  value={status === 'skipped' ? SKIP : field ?? ''}
                                  onChange={(e) => {
                                    if (e.target.value === CREATE) {
                                      setCreatingFor(c.header)
                                      setCreateErrors({})
                                    } else decide(c.header, e.target.value)
                                  }}
                                  aria-label={`Import ${c.header} as`}
                                >
                                  <option value="">{status === 'unmapped' ? 'Unmapped — choose…' : '— Unmapped —'}</option>
                                  <optgroup label="Lead fields">
                                    {fields.filter((f) => !f.custom).map((f) => {
                                      const elsewhere = mapping[f.key] && mapping[f.key] !== c.header ? mapping[f.key] : null
                                      return (
                                        <option key={f.key} value={f.key}>
                                          {f.label}
                                          {f.required ? ' *' : ''}
                                          {f.lookup ? ' (matched by value)' : ''}
                                          {elsewhere ? ` (now: ${elsewhere})` : ''}
                                        </option>
                                      )
                                    })}
                                  </optgroup>
                                  {fields.some((f) => f.custom) && (
                                    <optgroup label="Custom fields">
                                      {fields
                                        .filter((f) => f.custom)
                                        .map((f) => (
                                          <option key={f.key} value={f.key}>
                                            {f.label}
                                            {mapping[f.key] && mapping[f.key] !== c.header ? ` (now: ${mapping[f.key]})` : ''}
                                          </option>
                                        ))}
                                    </optgroup>
                                  )}
                                  <optgroup label="Or">
                                    <option value={CREATE}>+ Create new custom field…</option>
                                    <option value={SKIP}>Skip this column (do not import)</option>
                                  </optgroup>
                                </Select>
                                {target?.hint && status === 'mapped' && <p className="mt-1 text-[11px] text-slate-500">{target.hint}</p>}
                              </td>
                              <td className="px-3 py-1.5 align-top">
                                <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>
                                {target?.lookup && status === 'mapped' && <p className="mt-1 text-[11px] text-slate-500">values in step 3</p>}
                              </td>
                            </tr>
                            {creatingFor === c.header && (
                              <tr>
                                <td colSpan={4} className="bg-brand-50/40 px-3 py-3" data-testid="cp-import-create-field">
                                  <p className="mb-2 text-xs font-semibold text-slate-700">New custom field for “{c.header}”</p>
                                  <CpCustomFieldForm
                                    compact
                                    initial={{ label: titleCase(c.header), type: c.suggestedType ?? 'text', options: c.values }}
                                    saving={creatingField}
                                    submitLabel="Create and map"
                                    errors={createErrors}
                                    onSubmit={(body) => onCreateField(c.header, body)}
                                    onCancel={() => setCreatingFor(null)}
                                  />
                                </td>
                              </tr>
                            )}
                            </Fragment>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </Card>

              {lookupFields.length > 0 && (
                <Card
                  title={`${steps.values} · Match values`}
                  actions={unresolved > 0 ? <Badge tone="amber">{unresolved} unmatched</Badge> : <Badge tone="green">All values matched</Badge>}
                >
                  <div className="space-y-4" data-testid="cp-import-values">
                    <p className="text-xs text-slate-600">
                      Each value in these columns is matched where the name is the same (any letter case). Pick the right one for
                      the rest, or leave the field empty for that value.
                    </p>
                    <div className="grid gap-4 lg:grid-cols-2">
                      {lookupFields.map((f) => {
                        const block = preview.values[f.key]
                        const open = preview.unresolved[f.key] ?? 0
                        const restEmpty = ANY in (values[f.key] ?? {})
                        const options = preview.options[f.key] ?? []
                        return (
                          <div key={f.key} className="min-w-0 rounded-lg border border-slate-200" data-testid={`cp-values-${f.key}`}>
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
                              <p className="text-xs font-semibold text-slate-700">
                                {f.label} <span className="font-normal text-slate-500">← “{mapping[f.key]}”</span>
                              </p>
                              {open > 0 ? <Badge tone="amber">{open} unmatched</Badge> : <Badge tone="green">Matched</Badge>}
                            </div>
                            <div className="max-h-72 overflow-y-auto">
                              <table className="w-full text-xs">
                                <tbody className="divide-y divide-slate-100">
                                  {block.items.map((item) => {
                                    const shown = valueOf(f.key, item)
                                    return (
                                      <tr key={item.text} className={cn(!shown && 'bg-amber-50/60')}>
                                        <td className="px-3 py-1.5 align-middle">
                                          <p className="font-medium text-slate-800">{item.text}</p>
                                          <p className="text-[11px] text-slate-400">
                                            {item.count} row{item.count === 1 ? '' : 's'}
                                            {item.match && !(item.text in (values[f.key] ?? {})) ? ' · same name' : ''}
                                          </p>
                                        </td>
                                        <td className="w-56 px-3 py-1.5">
                                          <Select
                                            value={shown}
                                            onChange={(e) => chooseValue(f.key, item.text, e.target.value)}
                                            aria-label={`${f.label}: ${item.text}`}
                                          >
                                            {!item.match && <option value="">Choose…</option>}
                                            {options.map((o) => (
                                              <option key={o.value} value={o.value}>
                                                {o.label}
                                              </option>
                                            ))}
                                            <option value={EMPTY}>{f.key === 'source' ? 'Leave empty (Default Source)' : 'Leave empty'}</option>
                                          </Select>
                                        </td>
                                      </tr>
                                    )
                                  })}
                                </tbody>
                              </table>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3 py-2 text-[11px] text-slate-500">
                              <span>
                                {block.total > block.items.length
                                  ? `Showing ${block.items.length} of ${block.total} values`
                                  : `${block.total} value${block.total === 1 ? '' : 's'}`}
                              </span>
                              <label className="flex cursor-pointer items-center gap-1.5">
                                <input
                                  type="checkbox"
                                  checked={restEmpty}
                                  onChange={(e) => setRestEmpty(f.key, e.target.checked)}
                                  data-testid={`cp-rest-empty-${f.key}`}
                                />
                                Leave every unmatched value empty
                              </label>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </Card>
              )}

              <Card title={`${steps.options} · Upload options`}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField label="Assign All To" error={errors.owner} hint="Optional · leave empty to keep them unassigned">
                    <Select
                      value={owner}
                      onChange={(e) => {
                        setOwner(e.target.value)
                        setValidation(null)
                      }}
                      disabled={metaLoading}
                      aria-invalid={!!errors.owner}
                    >
                      <option value="">{metaLoading ? 'Loading…' : '—'}</option>
                      {owners.map((o) => (
                        <option key={o._id} value={o._id}>
                          {o.name}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                  <FormField label="Default Source" error={errors.source} hint="For rows whose Source is empty or left empty in step 3">
                    <Select
                      value={source}
                      onChange={(e) => {
                        setSource(e.target.value)
                        setValidation(null)
                      }}
                      disabled={metaLoading}
                      aria-invalid={!!errors.source}
                    >
                      <option value="">{metaLoading ? 'Loading…' : '—'}</option>
                      {sources.map((s) => (
                        <option key={s._id} value={s._id}>
                          {s.name}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                </div>
              </Card>

              <Card title={`${previewStep} · Preview · first ${preview.rows.length} of ${preview.totalRows.toLocaleString()} rows`}>
                <div className="space-y-3">
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-xs" data-testid="cp-import-rows">
                      <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-3 py-1.5">Row</th>
                          {shownFields.map((f) => (
                            <th key={f.key} className="whitespace-nowrap px-3 py-1.5">
                              {f.label}
                            </th>
                          ))}
                          <th className="px-3 py-1.5">Check</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {preview.rows.map((r) => (
                          <tr key={r.row} className={cn(r.errors.length > 0 && 'bg-red-50/50', !r.errors.length && r.duplicate && 'bg-amber-50/50')}>
                            <td className="px-3 py-1.5 text-slate-400">{r.row}</td>
                            {shownFields.map((f) => (
                              <td key={f.key} className="max-w-48 truncate px-3 py-1.5 text-slate-700" title={r.values[f.key]}>
                                {r.values[f.key] || <span className="text-slate-300">—</span>}
                              </td>
                            ))}
                            <td className="whitespace-nowrap px-3 py-1.5">
                              {r.errors.length > 0 ? (
                                <span className="text-red-700">{r.errors.join(' · ')}</span>
                              ) : r.duplicate ? (
                                <Badge tone="amber">{r.duplicate}</Badge>
                              ) : r.alsoStudent ? (
                                <Badge tone="cyan">Also a student lead · flagged</Badge>
                              ) : (
                                <Badge tone="green">OK</Badge>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
                    <Button onClick={onValidate} loading={validating} disabled={!!blocker || previewing} data-testid="cp-import-validate">
                      {!validating && <CheckCircle2 className="h-4 w-4" />} Check file
                    </Button>
                    <span className={cn('text-xs', blocker ? 'text-amber-700' : 'text-slate-500')}>
                      {previewing ? 'Reading your choices…' : blocker ?? 'The whole file is checked first — nothing is added until you confirm.'}
                    </span>
                  </div>
                </div>
              </Card>

              {validation && (
                <Card title="Check result — nothing added yet" className="border-brand-200" bodyClassName="space-y-4">
                  <div data-testid="cp-import-validation" className="space-y-4">
                    <Totals
                      items={[
                        ['Rows in file', validation.total, 'text-slate-800'],
                        ['Will be added', validation.toAdd, 'text-emerald-700'],
                        ['Duplicates skipped', validation.duplicates.length, 'text-amber-700'],
                        ['Invalid rows', validation.invalid.length, 'text-red-700'],
                        ['Also in student Leads (flagged)', validation.alsoInStudentLeads, 'text-sky-700'],
                      ]}
                    />
                    <IssueTables duplicates={validation.duplicates} invalid={validation.invalid} />
                    <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
                      <Button onClick={onConfirm} loading={uploading} disabled={!validation.toAdd} data-testid="cp-import-confirm">
                        {!uploading && <Upload className="h-4 w-4" />} Confirm · add {validation.toAdd.toLocaleString()} lead
                        {validation.toAdd === 1 ? '' : 's'}
                      </Button>
                      <span className="text-xs text-slate-500">
                        {validation.owner ? `Assigned to ${validation.owner}` : 'Unassigned'}
                        {validation.duplicates.length + validation.invalid.length > 0 ? ' · the rows above are left out' : ''}
                      </span>
                    </div>
                  </div>
                </Card>
              )}
            </>
          )}
        </div>
      )}
    </>
  )
}

/** The count tiles of the check and the result. */
function Totals({ items }: { items: [string, number, string][] }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {items.map(([label, value, tone]) => (
        <div key={label} className="rounded-lg border border-slate-200 p-3 text-center">
          <p className={cn('text-xl font-semibold', tone)}>{value.toLocaleString()}</p>
          <p className="text-[11px] leading-4 text-slate-500">{label}</p>
        </div>
      ))}
    </div>
  )
}

/** The rows left out: duplicates (with the reason) and invalid rows (with their problems). */
function IssueTables({ duplicates, invalid }: Pick<CpImportResult, 'duplicates' | 'invalid'>) {
  return (
    <>
      {duplicates.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-semibold text-slate-700">Duplicates skipped ({duplicates.length})</p>
          <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-20 px-3 py-1.5">Row</th>
                  <th className="w-40 px-3 py-1.5">Mobile</th>
                  <th className="px-3 py-1.5">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {duplicates.map((d, i) => (
                  <tr key={`${d.row}-${i}`}>
                    <td className="px-3 py-1.5 text-slate-500">{d.row}</td>
                    <td className="px-3 py-1.5 text-slate-700">{d.mobile}</td>
                    <td className="px-3 py-1.5 text-slate-700">{d.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {invalid.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-semibold text-slate-700">Invalid rows ({invalid.length})</p>
          <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-20 px-3 py-1.5">Row</th>
                  <th className="px-3 py-1.5">Problems</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invalid.map((r, i) => (
                  <tr key={`${r.row}-${i}`}>
                    <td className="px-3 py-1.5 text-slate-500">{r.row}</td>
                    <td className="px-3 py-1.5 text-red-700">{r.errors.join(' · ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  )
}
