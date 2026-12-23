import { useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ChevronRight, Download, Mail, MessageCircle, Pause, Play, Plus, RefreshCw, Search, Square, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  useCampaignRecipientsQuery,
  useCancelCampaignMutation,
  useDeleteMessageTemplateMutation,
  useGetCampaignQuery,
  useListCampaignsQuery,
  useListMessageTemplatesQuery,
  useMessagingOptionsQuery,
  usePauseCampaignMutation,
  useResumeCampaignMutation,
  useSaveMessageTemplateMutation,
  useSyncWhatsAppTemplatesMutation,
} from '../../../services/messagingApi'
import { statusTone } from '../../../lib/status'
import { useCurrentUser } from '../../../app/hooks'
import { can } from '../../../constants/permissions'
import { CpBulkSendsPanel } from '../../consultants/CpCommunicationPanels'
import { ConfirmDialog } from '../../../components/ui/feedback'
import { PageHeader, Tabs } from '../../../components/ui/misc'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Checkbox, FormField, Input, Select, Textarea } from '../../../components/ui/fields'
import { Drawer } from '../../../components/ui/Drawer'
import { Modal } from '../../../components/ui/Modal'
import { EmptyState, Skeleton } from '../../../components/ui/feedback'
import { WhatsAppStatusBadge } from '../../../components/whatsapp/TemplateStatusBadge'
import { formatDateTime, parseApiError } from '../../../lib/utils'
import { authorizedDownload } from '../../../lib/download'
import { searchRank } from '../../../lib/search'
import { Highlight } from '../../../components/ui/Highlight'
import type { CampaignRecipient, CampaignRow, MessageStep, MessageTemplate, MetricStatus, TemplateUse } from '../../../types/models'
import { TEMPLATE_USES, placeholdersFor, templateUseLabel } from '../../../lib/templateUse'
import { DLT_VARIABLES } from '../../../lib/smsTemplate'
import { MetricCell, ReasonBreakdown } from './deliveryMetrics'
import { REASON_STATUS_LABELS, STATUS_COLUMNS, metricsOf } from './deliveryStatus'
import { CallingTab } from './CallingTab'
import { CreditsStrip } from './CreditsStrip'
import { NotificationsTab } from './NotificationsTab'
import { TextsTab } from './TextsTab'

function TemplateDrawer({ template, onClose }: { template?: MessageTemplate; onClose: () => void }) {
  const navigate = useNavigate()
  const { data: options } = useMessagingOptionsQuery()
  const [save, { isLoading }] = useSaveMessageTemplateMutation()
  const [channel, setChannel] = useState<'sms' | 'email'>(template?.channel === 'email' ? 'email' : 'sms')
  const [name, setName] = useState(template?.name ?? '')
  const [subject, setSubject] = useState(template?.subject ?? '')
  const [body, setBody] = useState(template?.body ?? '')
  const [dlt, setDlt] = useState(template?.dltTemplateId ?? '')
  const [sender, setSender] = useState(template?.senderId ?? '')
  const [dltType, setDltType] = useState<'implicit' | 'explicit' | 'promo'>(template?.dltType ?? 'implicit')
  const [active, setActive] = useState(template?.isActive ?? true)
  const [useFor, setUseFor] = useState<TemplateUse>(template?.useFor ?? 'leads')
  const [errors, setErrors] = useState<Record<string, string>>({})

  const onSave = async () => {
    try {
      await save({
        id: template?._id,
        body: {
          name,
          channel,
          body,
          isActive: active,
          useFor,
          ...(channel === 'sms' ? { dltTemplateId: dlt, senderId: sender, dltType } : { subject }),
        },
      }).unwrap()
      toast.success('Template saved')
      onClose()
    } catch (err) {
      const parsed = parseApiError(err)
      setErrors(parsed.errors)
      toast.error(parsed.message)
    }
  }

  const insert = (p: string) => setBody((b) => `${b}{${p}}`)
  const [showVars, setShowVars] = useState(false)

  return (
    <Drawer
      open
      wide
      onClose={onClose}
      title={template ? `Edit template · ${template.name}` : 'New template'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={onSave} loading={isLoading}>
            Save template
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <FormField label="Name" required error={errors.name}>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
          </FormField>
          <FormField label="Channel" required error={errors.channel}>
            <Select value={channel} disabled={!!template} onChange={(e) => setChannel(e.target.value as 'sms' | 'email')}>
              <option value="sms">SMS</option>
              <option value="email">Email</option>
            </Select>
          </FormField>
          <FormField label="Use for" required error={errors.useFor}>
            <Select value={useFor} aria-label="Use for" onChange={(e) => setUseFor(e.target.value as TemplateUse)}>
              {TEMPLATE_USES.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label}
                </option>
              ))}
            </Select>
          </FormField>
        </div>
        {channel === 'sms' ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <FormField label="DLT Template ID" required error={errors.dltTemplateId} hint="From the DLT portal (TRAI)">
              <Input value={dlt} onChange={(e) => setDlt(e.target.value.replace(/\D/g, ''))} />
            </FormField>
            <FormField label="Sender ID" required error={errors.senderId} hint="6-letter DLT header, e.g. GCCSCH">
              <Input value={sender} maxLength={6} onChange={(e) => setSender(e.target.value.toUpperCase())} />
            </FormField>
            <FormField
              label="DLT Template Type"
              required
              error={errors.dltType}
              hint={dltType !== 'implicit' ? 'Promotional channel · delivered 10 am – 9 pm, not to DND numbers' : 'Service / OTP · any time, DND numbers too'}
            >
              <Select value={dltType} onChange={(e) => setDltType(e.target.value as 'implicit' | 'explicit' | 'promo')}>
                <option value="implicit">Implicit</option>
                <option value="explicit">Explicit</option>
                <option value="promo">Promotional</option>
              </Select>
            </FormField>
          </div>
        ) : (
          <FormField label="Subject" required error={errors.subject}>
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} />
          </FormField>
        )}
        <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
          Placeholders:
          {placeholdersFor(useFor, options?.data.placeholders ?? []).map((p) => (
            <button key={p} type="button" onClick={() => insert(p)} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700 hover:bg-brand-50">
              {`{${p}}`}
            </button>
          ))}
          <span>· a missing value is removed, never sent raw</span>
        </div>
        {channel === 'sms' && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 text-[11px] text-slate-500">
            <div className="flex flex-wrap items-center gap-1">
              DLT variables:
              {Object.values(DLT_VARIABLES).map((v) => (
                <button
                  key={v.tag}
                  type="button"
                  title={`${v.label} · ${v.purpose} · max ${v.min > 1 ? `${v.min}–` : ''}${v.max} characters`}
                  onClick={() => setBody((b) => `${b}{#${v.tag}#}`)}
                  className="rounded bg-white px-1.5 py-0.5 font-mono text-slate-700 ring-1 ring-slate-200 hover:bg-brand-50"
                >
                  {`{#${v.tag}#}`}
                </button>
              ))}
              <span>· use the tag the template was approved with on the DLT portal; values are typed when sending</span>
              <button type="button" onClick={() => setShowVars((o) => !o)} className="ml-auto font-medium text-brand-700 hover:underline">
                {showVars ? 'Hide details' : 'What does each tag take?'}
              </button>
            </div>
            {showVars && (
              <div className="mt-2 overflow-x-auto rounded-md border border-slate-200 bg-white">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-2.5 py-1.5 font-semibold">Variable tag</th>
                      <th className="px-2.5 py-1.5 font-semibold">Purpose / usage</th>
                      <th className="px-2.5 py-1.5 font-semibold">Sample template</th>
                      <th className="px-2.5 py-1.5 text-right font-semibold">Max length</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-600">
                    {Object.values(DLT_VARIABLES).map((v) => (
                      <tr key={v.tag}>
                        <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-slate-800">{`{#${v.tag}#}`}</td>
                        <td className="px-2.5 py-1.5">
                          <span className="font-medium text-slate-700">{v.label}</span> — {v.purpose}
                        </td>
                        <td className="px-2.5 py-1.5">{v.sample}</td>
                        <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums">{v.min > 1 ? `${v.min} – ${v.max}` : v.max}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
        <FormField
          label={channel === 'sms' ? 'SMS text (must match the DLT-approved format)' : 'Email body'}
          required
          error={errors.body}
        >
          {channel === 'sms' ? (
            <Textarea rows={5} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} />
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
              Emails are built in the email designer: visual editor or pasted HTML, images, call-to-action buttons and a live desktop / phone preview.
              <div className="mt-3">
                <Button size="sm" variant="outline" onClick={() => navigate(template ? `/app/admin/messaging/email/${template._id}` : '/app/admin/messaging/email/new')}>
                  <Mail className="h-3.5 w-3.5" /> Open the email designer
                </Button>
              </div>
            </div>
          )}
        </FormField>
        {channel === 'sms' && <p className="text-right text-[11px] text-slate-400">{body.length} characters</p>}
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <Checkbox checked={active} onChange={(e) => setActive(e.target.checked)} /> Active
        </label>
      </div>
    </Drawer>
  )
}

function TemplatesTab() {
  const navigate = useNavigate()
  const user = useCurrentUser()
  const { data, isLoading } = useListMessageTemplatesQuery({})
  const { data: options } = useMessagingOptionsQuery()
  const [sync, { isLoading: syncing }] = useSyncWhatsAppTemplatesMutation()
  const [remove, { isLoading: removing }] = useDeleteMessageTemplateMutation()
  const [editing, setEditing] = useState<MessageTemplate | 'new' | null>(null)
  const [deleting, setDeleting] = useState<MessageTemplate | null>(null)
  const [channel, setChannel] = useState<'all' | MessageTemplate['channel']>('all')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all')
  type SortKey = 'name' | 'channel' | 'useFor' | 'detail' | 'status' | 'updated'
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' } | null>(null)
  const languageLabel = (code?: string) => options?.data.whatsappLanguages?.find((l) => l.value === code)?.label ?? code ?? 'en'
  const categoryLabel = (code?: string) => options?.data.whatsappCategories?.find((c) => c.value === code)?.label ?? code
  // the text shown in the "DLT / WhatsApp / Subject" cell
  const detailText = (t: MessageTemplate) =>
    t.channel === 'sms'
      ? `${t.dltTemplateId} · ${t.senderId}`
      : t.channel === 'whatsapp'
        ? [t.waTemplateName, languageLabel(t.waLanguage), categoryLabel(t.waCategory)].filter(Boolean).join(' · ')
        : t.subject
  // search: any part of any word, every word somewhere, best match first — name > WhatsApp name > subject > DLT id /
  // sender > the message text (HTML stripped)
  const channelRows = useMemo(() => (data?.data ?? []).filter((t) => channel === 'all' || t.channel === channel), [data, channel])
  const inChannel = useMemo(
    () => channelRows.filter((t) => status === 'all' || !!t.isActive === (status === 'active')),
    [channelRows, status]
  )
  const ranked = useMemo(
    () =>
      searchRank(inChannel, search, (t) => [
        { text: t.name, weight: 10 },
        { text: t.waTemplateName, weight: 6 },
        { text: t.subject, weight: 5 },
        { text: t.dltTemplateId, weight: 4 },
        { text: t.senderId, weight: 4 },
        { text: t.body, weight: 1 },
      ]),
    [inChannel, search]
  )
  // header click sorting: asc → desc → off (off = the default order above)
  const rows = useMemo(() => {
    if (!sort) return ranked
    const cmp = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true })
    const valueOf = (t: MessageTemplate): string | number => {
      switch (sort.key) {
        case 'name':
          return t.name ?? ''
        case 'channel':
          return t.channel ?? ''
        case 'useFor':
          return templateUseLabel(t.useFor) ?? ''
        case 'detail':
          return detailText(t) ?? ''
        case 'status':
          return t.isActive ? 0 : 1
        case 'updated':
          return t.updatedAt ? new Date(t.updatedAt).getTime() || 0 : 0
      }
    }
    const sign = sort.dir === 'asc' ? 1 : -1
    return [...ranked].sort((a, b) => {
      const va = valueOf(a)
      const vb = valueOf(b)
      const diff = typeof va === 'number' && typeof vb === 'number' ? va - vb : cmp(String(va), String(vb))
      return diff !== 0 ? diff * sign : cmp(a.name ?? '', b.name ?? '')
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ranked, sort, options])
  const toggleSort = (key: SortKey) =>
    setSort((s) => (!s || s.key !== key ? { key, dir: 'asc' } : s.dir === 'asc' ? { key, dir: 'desc' } : null))
  const sortHeader = (key: SortKey, label: string) => {
    const active = sort?.key === key
    return (
      <th className="px-4 py-2" aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
        <button
          type="button"
          className={`inline-flex items-center gap-1 uppercase hover:text-slate-800 ${active ? 'text-slate-800' : ''}`}
          onClick={() => toggleSort(key)}
          title="Sort ascending / descending"
        >
          {label}
          {active ? (
            sort.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />
          ) : (
            <ArrowUpDown className="h-3 w-3 opacity-40" />
          )}
        </button>
      </th>
    )
  }
  // the buttons above the list belong to the selected channel; "All" shows every channel's
  const shows = (c: MessageTemplate['channel']) => channel === 'all' || channel === c
  const open = (t: MessageTemplate) =>
    t.channel === 'email' ? navigate(`/app/admin/messaging/email/${t._id}`) : t.channel === 'whatsapp' ? navigate(`/app/admin/messaging/whatsapp/${t._id}`) : setEditing(t)
  const onDelete = async () => {
    if (!deleting) return
    try {
      const res = await remove(deleting._id).unwrap()
      toast.success(res.message)
      setDeleting(null)
    } catch (err) {
      toast.error(parseApiError(err).message)
      setDeleting(null)
    }
  }
  const syncWhatsApp = async () => {
    try {
      const res = await sync().unwrap()
      const c = res.data
      toast.success(
        `WhatsApp templates synced: ${c.created} new, ${c.updated} updated, ${c.approved} approved${c.removed ? `, ${c.removed} removed (not in the connected account)` : ''}${c.skipped ? `, ${c.skipped} skipped (no text body)` : ''}`
      )
    } catch (err) {
      toast.error(parseApiError(err).message)
    }
  }
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
        <div className="mr-auto flex overflow-hidden rounded-md border border-slate-300 text-xs font-medium">
          {(
            [
              ['all', 'All'],
              ['sms', 'SMS'],
              ['email', 'Email'],
              ['whatsapp', 'WhatsApp'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setChannel(key)}
              className={key === channel ? 'bg-brand-600 px-3 py-1.5 text-white' : 'bg-white px-3 py-1.5 text-slate-600 hover:bg-slate-100'}
            >
              {label}
              {key !== 'all' && data ? ` (${data.data.filter((t) => t.channel === key).length})` : ''}
            </button>
          ))}
        </div>
        <Select
          value={status}
          onChange={(e) => setStatus(e.target.value as 'all' | 'active' | 'inactive')}
          aria-label="Filter by status"
          className="!h-8 !w-40 !py-0 !text-xs"
        >
          {(
            [
              ['all', 'All status'],
              ['active', 'Active'],
              ['inactive', 'Inactive'],
            ] as const
          ).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
              {key !== 'all' && data ? ` (${channelRows.filter((t) => !!t.isActive === (key === 'active')).length})` : ''}
            </option>
          ))}
        </Select>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, subject, text…"
            aria-label="Search templates"
            className="!h-8 !w-56 !py-0 !pl-8 !text-xs"
          />
        </div>
        {/* always shown on All / WhatsApp; without WhatsApp (Meta) connected the server answers with what to set up */}
        {shows('whatsapp') && (
          <Button size="sm" variant="outline" onClick={syncWhatsApp} loading={syncing} title="Pull the templates approved in WhatsApp Manager">
            <RefreshCw className="h-3.5 w-3.5" /> Sync from WhatsApp
          </Button>
        )}
        {shows('email') && (
          <Button size="sm" variant={channel === 'email' ? 'primary' : 'outline'} onClick={() => navigate('/app/admin/messaging/email/new')} title="Email designer: visual editor, HTML, images, preview">
            <Mail className="h-3.5 w-3.5" /> New email template
          </Button>
        )}
        {shows('whatsapp') && (
          <Button
            size="sm"
            variant={channel === 'whatsapp' ? 'primary' : 'outline'}
            onClick={() => navigate('/app/admin/messaging/whatsapp/new')}
            title="WhatsApp builder: build a template and submit it to Meta for approval"
          >
            <MessageCircle className="h-3.5 w-3.5" /> New WhatsApp template
          </Button>
        )}
        {shows('sms') && (
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus className="h-3.5 w-3.5" /> New SMS template
          </Button>
        )}
      </div>
      {isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : !rows.length ? (
        <EmptyState
          title={
            inChannel.length
              ? `No templates match "${search.trim()}"`
              : channelRows.length && status !== 'all'
                ? `No ${status} templates`
                : data?.data.length
                  ? 'No templates on this channel yet'
                  : 'No templates yet'
          }
          action={
            inChannel.length ? (
              <Button size="sm" variant="outline" onClick={() => setSearch('')}>Clear search</Button>
            ) : channelRows.length && status !== 'all' ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSearch('')
                  setStatus('all')
                }}
              >
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500">
              <tr>
                {sortHeader('name', 'Name')}
                {sortHeader('channel', 'Channel')}
                {sortHeader('useFor', 'Use for')}
                {sortHeader('detail', 'DLT / WhatsApp / Subject')}
                {sortHeader('status', 'Status')}
                {sortHeader('updated', 'Updated')}
                {user?.isSuperAdmin && <th className="px-4 py-2" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((t) => (
                <tr key={t._id} className="cursor-pointer hover:bg-slate-50" onClick={() => open(t)}>
                  <td className="px-4 py-2 font-medium text-slate-800">
                    <Highlight text={t.name} query={search} />
                  </td>
                  <td className="px-4 py-2">
                    <Badge tone={t.channel === 'sms' ? 'blue' : t.channel === 'whatsapp' ? 'green' : 'violet'}>{t.channel.toUpperCase()}</Badge>
                  </td>
                  <td className="px-4 py-2">
                    <Badge tone={t.useFor === 'partners' ? 'amber' : t.useFor === 'both' ? 'violet' : 'slate'}>{templateUseLabel(t.useFor)}</Badge>
                  </td>
                  <td className="px-4 py-2 text-xs text-slate-600">
                    <Highlight query={search} text={detailText(t)} />
                  </td>
                  <td className="px-4 py-2">
                    {t.channel === 'whatsapp' ? (
                      <span className="inline-flex flex-wrap items-center gap-1">
                        <WhatsAppStatusBadge status={t.waStatus} reason={t.waRejectedReason} />
                        {['APPROVED', 'FLAGGED'].includes(t.waStatus ?? '') && !t.isActive && <Badge tone="slate">Switched off</Badge>}
                        {!t.waStatus && <Badge tone={t.isActive ? 'green' : 'slate'}>{t.isActive ? 'Active' : 'Inactive'}</Badge>}
                      </span>
                    ) : (
                      <Badge tone={t.isActive ? 'green' : 'slate'}>{t.isActive ? 'Active' : 'Inactive'}</Badge>
                    )}
                  </td>
                  <td className="px-4 py-2 text-xs text-slate-500">{formatDateTime(t.updatedAt)}</td>
                  {user?.isSuperAdmin && (
                    <td className="px-4 py-2 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-red-600"
                        title="Delete template (Super Admin)"
                        onClick={(e) => {
                          e.stopPropagation()
                          setDeleting(t)
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && <TemplateDrawer template={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={onDelete}
        title="Delete Template"
        message={`Delete "${deleting?.name}" (${deleting?.channel.toUpperCase()}) permanently? If campaigns or automations use it, the delete is refused — deactivate it instead.${deleting?.waTemplateId ? ' It is deleted from your WhatsApp account too, and Meta blocks its name for 30 days.' : ''
          }`}
        confirmLabel="Delete"
        danger
        loading={removing}
      />
    </>
  )
}

/** A 'sending' bulk send whose run died with a server restart shows as 'stalled' (Resume or Stop moves it on). */
const campaignState = (c: CampaignRow) => (c.status === 'sending' && c.stalled ? 'stalled' : c.status)

const safeFileName = (name: string) => name.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'bulk-send'

function downloadCsv(path: string, filename: string) {
  authorizedDownload(path, filename).catch((e) => toast.error(parseApiError(e).message || 'Download failed'))
}

type ReportRow = {
  _id?: string
  leadId?: string
  lead: string
  name: string
  to: string
  status?: string
  reason: string
  detail?: string
  hint?: string
  steps?: MessageStep[]
}

const STATUS_WORDS: Record<string, string> = { ...REASON_STATUS_LABELS, sent: 'Accepted', delivered: 'Delivered', read: 'Read', queued: 'Queued' }

/** One lead of a bulk send report; opened, it shows what happened to the message, why, and what to do. */
function ReportRowView({ row: f, open, failed, onToggle }: { row: ReportRow; open: boolean; failed: boolean; onToggle: () => void }) {
  return (
    <>
      <tr className={`cursor-pointer hover:bg-slate-50 ${open ? 'bg-slate-50' : ''}`} onClick={onToggle} title="See what happened to this message">
        <td className="px-2 py-1.5 text-slate-400">{open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}</td>
        <td className="whitespace-nowrap px-3 py-1.5 text-slate-500">{f.lead}</td>
        <td className="px-3 py-1.5 text-slate-700">{f.name}</td>
        <td className="px-3 py-1.5 text-slate-500">{f.to}</td>
        <td className="px-3 py-1.5 text-slate-600">{f.status ? STATUS_WORDS[f.status] ?? f.status : ''}</td>
        <td className="px-3 py-1.5">
          <p className={failed ? 'text-red-600' : 'text-slate-700'}>{f.reason}</p>
          {f.detail && f.detail !== f.reason && <p className="text-[11px] text-slate-400">{f.detail}</p>}
        </td>
      </tr>
      {open && (
        <tr className="bg-slate-50">
          <td />
          <td colSpan={5} className="px-3 pb-3 pt-1">
            <div className="space-y-2 rounded-md border border-slate-200 bg-white p-3">
              {f.hint && (
                <div className={`rounded-md px-3 py-2 ${failed ? 'bg-amber-50 text-amber-900' : 'bg-slate-50 text-slate-700'}`}>
                  <p className="text-[10px] font-semibold uppercase tracking-wide opacity-70">What it means / what to do</p>
                  <p className="mt-0.5">{f.hint}</p>
                </div>
              )}
              {!!f.steps?.length && (
                <div>
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">What happened</p>
                  <ol className="relative space-y-1.5 border-l border-slate-200 pl-3">
                    {f.steps.map((step, i) => (
                      <li key={i} className="relative">
                        <span className={`absolute -left-[17px] top-1 h-2 w-2 rounded-full ${i === f.steps!.length - 1 && failed ? 'bg-red-500' : 'bg-slate-400'}`} />
                        <p className="text-slate-800">
                          <span className="font-medium">{step.title}</span>
                          <span className="ml-2 text-slate-400">{formatDateTime(step.at)}</span>
                        </p>
                        {step.detail && <p className="text-slate-500">{step.detail}</p>}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              {f.detail && (
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Exact reply from the server</p>
                  <p className="break-all font-mono text-[11px] text-slate-600">{f.detail}</p>
                </div>
              )}
              {f.leadId && (
                <Link to={`/app/leads/${f.leadId}`} className="inline-block text-brand-700 hover:underline" onClick={(e) => e.stopPropagation()}>
                  Open the lead to correct the email ID / mobile →
                </Link>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

/** Email bulk send: each link in it with how many leads clicked it (and the clicks in all), most clicked first. */
function LinkClicks({ links, botClicks }: { links: { url: string; leads: number; clicks: number }[]; botClicks: number }) {
  return (
    <div className="rounded-lg border border-slate-200">
      <p className="flex items-center justify-between border-b border-slate-100 px-3 py-2 text-xs font-semibold text-slate-700">
        <span>Links clicked</span>
        {botClicks > 0 && (
          <span className="font-normal text-slate-400" title="Mail scanners (Outlook Safe Links, spam filters …) open links on their own">
            {botClicks} scanner click{botClicks === 1 ? '' : 's'} not counted
          </span>
        )}
      </p>
      {links.length ? (
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-left text-[10px] uppercase text-slate-500">
            <tr>
              <th className="px-3 py-1.5">Link</th>
              <th className="px-3 py-1.5 text-right" title="Leads who clicked this link at least once">Leads</th>
              <th className="px-3 py-1.5 text-right" title="Every click, a lead clicking twice counts twice">Clicks</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {links.map((l) => (
              <tr key={l.url}>
                <td className="max-w-0 px-3 py-1.5">
                  <a href={l.url} target="_blank" rel="noreferrer" className="block truncate text-brand-700 hover:underline" title={l.url}>
                    {l.url}
                  </a>
                </td>
                <td className="px-3 py-1.5 text-right font-semibold text-indigo-700">{l.leads}</td>
                <td className="px-3 py-1.5 text-right text-slate-600">{l.clicks}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="px-3 py-2 text-xs text-slate-500">No lead has clicked a link in this email yet.</p>
      )}
    </div>
  )
}

/** The Clicked list of an email bulk send: each lead once, most clicks first, with when and which links. */
function ClickedLeads({ rows, total, loading }: { rows: CampaignRecipient[]; total: number; loading: boolean }) {
  return (
    <div className="rounded-lg border border-slate-200">
      <p className="flex items-center justify-between border-b border-slate-100 px-3 py-2 text-xs font-semibold text-slate-700">
        <span>
          Leads who clicked
          <span className="ml-1 font-normal text-slate-400">· each lead counted once in Clicked, however many times they clicked</span>
        </span>
        <span className="font-normal text-slate-500">
          {loading ? 'Loading…' : rows.length < total ? `first ${rows.length} of ${total}` : `${rows.length}`}
        </span>
      </p>
      <div className="max-h-[50vh] overflow-y-auto">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-slate-50 text-left text-[10px] uppercase text-slate-500">
            <tr>
              <th className="whitespace-nowrap px-3 py-1.5">Lead</th>
              <th className="px-3 py-1.5">Name</th>
              <th className="px-3 py-1.5">Email</th>
              <th className="px-3 py-1.5 text-right" title="Every click by this lead (a lead clicking 4 times shows 4 here, 1 in Clicked)">Clicks</th>
              <th className="whitespace-nowrap px-3 py-1.5">First click</th>
              <th className="whitespace-nowrap px-3 py-1.5">Last click</th>
              <th className="px-3 py-1.5">Links clicked</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r._id} className="align-top">
                <td className="whitespace-nowrap px-3 py-1.5">
                  {r.lead?._id ? (
                    <Link to={`/app/leads/${r.lead._id}`} className="text-brand-700 hover:underline">
                      {r.lead.leadNo}
                    </Link>
                  ) : (
                    r.lead?.leadNo
                  )}
                </td>
                <td className="px-3 py-1.5 text-slate-700">{r.lead?.name}</td>
                <td className="px-3 py-1.5 text-slate-500">{r.to}</td>
                <td className="px-3 py-1.5 text-right font-semibold text-indigo-700">{r.clickCount ?? 1}</td>
                <td className="whitespace-nowrap px-3 py-1.5 text-slate-500">{formatDateTime(r.clickedAt)}</td>
                <td className="whitespace-nowrap px-3 py-1.5 text-slate-500">{formatDateTime(r.lastClickedAt ?? r.clickedAt)}</td>
                <td className="max-w-0 px-3 py-1.5">
                  {(r.links ?? []).map((l) => (
                    <span key={l.url} className="block truncate text-slate-600" title={l.url}>
                      {l.url} <span className="text-slate-400">· {l.clicks}×</span>
                    </span>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function CampaignReport({ id, initialStatus, onClose }: { id: string; initialStatus?: MetricStatus; onClose: () => void }) {
  // the recipients CSV lists full numbers / emails: the Super Admin's alone (the server refuses everyone else)
  const isSuperAdmin = Boolean(useCurrentUser()?.isSuperAdmin)
  const { data } = useGetCampaignQuery(id, { pollingInterval: 5000 })
  const c = data?.data
  // a reason picked in the breakdown, or a count clicked above it, lists those leads (paged by the backend)
  const [reason, setReason] = useState<string | undefined>()
  const [statusPick, setStatusPick] = useState<MetricStatus | undefined>(initialStatus)
  const [openRow, setOpenRow] = useState<string | null>(null)
  const filtered = Boolean(reason || statusPick)
  const { data: picked, isFetching } = useCampaignRecipientsQuery(
    { id, reason, status: statusPick, page_size: 200 },
    { skip: !filtered }
  )
  const metrics = c ? metricsOf(c) : null
  // who clicked a link (email): always listed under the links, most clicks first, refreshed while the report is open
  const clickedTotal = c?.channel === 'email' ? metrics?.clicked ?? 0 : 0
  const { data: clickedData, isFetching: clickedFetching } = useCampaignRecipientsQuery(
    { id, status: 'clicked', page_size: 200 },
    { skip: !clickedTotal, pollingInterval: 15000 }
  )
  const rows: ReportRow[] = filtered
    ? (picked?.data ?? []).map((r) => ({
        _id: r._id, leadId: r.lead?._id, lead: r.lead?.leadNo ?? '', name: r.lead?.name ?? '', to: r.to ?? '', status: r.status,
        // the Clicked list says when and how often; the other lists say why it did not go through
        reason:
          statusPick === 'clicked' && r.clickedAt
            ? `Clicked ${r.clickCount ?? 1}× · first ${formatDateTime(r.clickedAt)}`
            : r.reason ?? '',
        detail: r.error ?? '', hint: r.hint, steps: r.steps,
      }))
    : (c?.failures ?? [])
  const total = filtered ? picked?.pagination.total_results ?? 0 : rows.length
  const pickStatus = (key: MetricStatus) => {
    setReason(undefined)
    setOpenRow(null)
    setStatusPick((cur) => (cur === key ? undefined : key))
  }
  const pickReason = (code: string | undefined) => {
    setStatusPick(undefined)
    setOpenRow(null)
    setReason(code)
  }
  const pickedLabel = statusPick ? STATUS_COLUMNS.find((s) => s.key === statusPick)?.label : undefined
  return (
    <Modal open onClose={onClose} size="2xl" title={c?.name ?? 'Campaign'} description={c ? `${c.channel.toUpperCase()} · ${c.template} · ${campaignState(c)}` : undefined}>
      {!c || !metrics ? (
        <Skeleton className="h-32 w-full" />
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-9">
            {STATUS_COLUMNS.map((s) => {
              // a count above 0 lists those leads (Sent is the total, so it has no list of its own)
              const clickable = s.key !== 'totalSent' && (metrics[s.key] ?? 0) > 0
              const on = statusPick === s.key
              return (
                <button
                  key={s.key}
                  type="button"
                  disabled={!clickable}
                  onClick={() => pickStatus(s.key)}
                  className={`rounded-lg border p-2 text-center ${on ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500' : 'border-slate-200'} ${
                    clickable ? 'cursor-pointer hover:border-brand-400 hover:bg-slate-50' : 'cursor-default'
                  }`}
                  title={clickable ? `${s.title}. Click to list these leads.` : s.title}
                >
                  <p className="text-lg font-semibold">
                    <MetricCell value={metrics[s.key]} channel={c.channel} status={s.key} />
                  </p>
                  <p className="text-[11px] text-slate-500">{s.label}</p>
                </button>
              )
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              Selected {c.counts.selected} · excluded {c.counts.excluded?.optedOut ?? 0} opted out, {c.counts.excluded?.invalid ?? 0} invalid,{' '}
              {c.counts.excluded?.duplicate ?? 0} duplicate · final {c.counts.final}
            </p>
            {isSuperAdmin && (
              <Button
                variant="outline"
                size="sm"
                title="Every recipient with status, sent / delivered / read time and the reason"
                onClick={() => downloadCsv(`/messaging/campaigns/${c._id}/recipients/export`, `${safeFileName(c.name)}-recipients.csv`)}
              >
                <Download className="h-3.5 w-3.5" /> Download recipients (CSV)
              </Button>
            )}
          </div>
          {c.channel === 'email' && c.notReported?.includes('delivered') && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Delivered and Bounced show 0: the mail server only tells the CRM that it accepted the email, so every accepted email stays in
              Pending. Bounces come back to the sender mailbox and are not read by the CRM yet.
            </p>
          )}
          {c.channel === 'email' && <LinkClicks links={c.links ?? []} botClicks={c.botClicks ?? 0} />}
          <ReasonBreakdown reasons={c.reasons ?? []} active={reason} onPick={pickReason} />
          {!!clickedTotal && !!clickedData?.data.length && (
            <ClickedLeads rows={clickedData.data} total={clickedData.pagination.total_results} loading={clickedFetching} />
          )}
          {!!rows.length && statusPick !== 'clicked' && (
            <div className="rounded-lg border border-slate-200">
              <p className="flex items-center justify-between border-b border-slate-100 px-3 py-2 text-xs font-semibold text-slate-700">
                <span>
                  {statusPick ? `${pickedLabel} leads` : reason ? 'Leads with this reason' : 'Leads it did not reach'}
                  <span className="ml-1 font-normal text-slate-400">· click a lead to see what happened</span>
                </span>
                <span className="font-normal text-slate-500">
                  {isFetching ? 'Loading…' : rows.length < total ? `first ${rows.length} of ${total}` : `${rows.length}`}
                  {!filtered && rows.length >= 200 ? ' (first 200 — download for all)' : ''}
                </span>
              </p>
              <div className="max-h-[50vh] overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-left text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="w-6 px-2 py-1.5" />
                      <th className="whitespace-nowrap px-3 py-1.5">Lead</th>
                      <th className="px-3 py-1.5">Name</th>
                      <th className="px-3 py-1.5">To</th>
                      <th className="px-3 py-1.5">Status</th>
                      <th className="w-1/2 px-3 py-1.5">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((f, i) => {
                      const key = f._id ?? String(i)
                      const open = openRow === key
                      const failed = f.status !== 'cancelled' && !['sent', 'delivered', 'read'].includes(f.status ?? '')
                      return (
                        <ReportRowView key={key} row={f} open={open} failed={failed} onToggle={() => setOpenRow(open ? null : key)} />
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {filtered && !isFetching && !rows.length && <p className="text-xs text-slate-500">No leads in this list.</p>}
        </div>
      )}
    </Modal>
  )
}

function CampaignsTab() {
  const { data, isLoading } = useListCampaignsQuery(undefined, { pollingInterval: 15000 })
  const [cancel, { isLoading: cancelling }] = useCancelCampaignMutation()
  const [pause] = usePauseCampaignMutation()
  const [resume, { isLoading: resuming }] = useResumeCampaignMutation()
  const [open, setOpen] = useState<string | null>(null)
  const [openStatus, setOpenStatus] = useState<MetricStatus | undefined>()
  // Stop and Resume ask first: one cancels the rest for good, the other sends to everyone still queued
  const [confirm, setConfirm] = useState<{ kind: 'stop' | 'resume'; campaign: CampaignRow } | null>(null)
  const act = async (call: () => { unwrap: () => Promise<unknown> }, done: string) => {
    try {
      await call().unwrap()
      toast.success(done)
    } catch (err) {
      toast.error(parseApiError(err).message)
    }
  }
  if (isLoading) return <Skeleton className="h-40 w-full" />
  if (!data?.data.length)
    return <EmptyState title="No bulk sends yet" description="Select leads on the lead list, then Bulk SMS or Bulk Email." />
  // Delivered = Sent − Undelivered − Bounced − Failed − Cancelled − Pending (Pending = went out, no final word yet); N/A = the channel cannot report it
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          N/A = this channel cannot report that status (hover it for why). Click a row for the reasons and the leads it did not reach.
        </p>
        <Button variant="outline" size="sm" onClick={() => downloadCsv('/messaging/campaigns/export', 'bulk-sends-report.csv')}>
          <Download className="h-3.5 w-3.5" /> Download report (CSV)
        </Button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500">
            <tr>
              <th className="px-4 py-2">Campaign</th>
              <th className="px-4 py-2">Status</th>
              <th className="px-4 py-2">Scheduled</th>
              <th className="px-3 py-2">Final</th>
              {STATUS_COLUMNS.map((s) => (
                <th key={s.key} className="px-3 py-2" title={s.title}>
                  {s.label}
                </th>
              ))}
              <th className="px-4 py-2">By</th>
              <th />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.data.map((c) => {
              const state = campaignState(c)
              const metrics = metricsOf(c)
              return (
              <tr key={c._id} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpen(c._id)}>
                <td className="px-4 py-2 font-medium text-slate-800">{c.name}</td>
                <td className="px-4 py-2">
                  <Badge
                    tone={statusTone(state)}
                    title={state === 'stalled' ? 'Nothing has gone out for over 10 minutes — the send stopped with a server restart. Resume or Stop it.' : undefined}
                  >
                    {state}
                  </Badge>
                </td>
                <td className="px-4 py-2 text-xs text-slate-500">{formatDateTime(c.scheduledAt)}</td>
                <td className="px-3 py-2 text-xs text-slate-700">{c.counts.final}</td>
                {STATUS_COLUMNS.map((s) =>
                  s.key === 'clicked' && (metrics.clicked ?? 0) > 0 ? (
                    <td key={s.key} className="px-3 py-2 text-xs">
                      <button
                        type="button"
                        className="font-semibold text-indigo-700 underline decoration-dotted underline-offset-2 hover:text-indigo-900"
                        title="Leads who clicked a link (each lead once). Click to see who, and how many times."
                        onClick={(e) => {
                          e.stopPropagation()
                          setOpenStatus('clicked')
                          setOpen(c._id)
                        }}
                      >
                        {metrics.clicked}
                      </button>
                    </td>
                  ) : (
                    <td key={s.key} className="px-3 py-2 text-xs">
                      <MetricCell value={metrics[s.key]} channel={c.channel} status={s.key} />
                    </td>
                  )
                )}
                <td className="px-4 py-2 text-xs text-slate-500">{c.createdBy}</td>
                <td className="px-4 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                  <div className="flex justify-end gap-1">
                    {state === 'scheduled' && (
                      <Button variant="ghost" size="sm" className="text-red-600" onClick={() => act(() => cancel(c._id), 'Bulk send cancelled')}>
                        Cancel
                      </Button>
                    )}
                    {state === 'sending' && (
                      <Button variant="ghost" size="sm" title="Pause sending" onClick={() => act(() => pause(c._id), 'Bulk send paused')}>
                        <Pause className="h-3.5 w-3.5" /> Pause
                      </Button>
                    )}
                    {(state === 'paused' || state === 'stalled') && (
                      <Button variant="ghost" size="sm" title="Send to the leads still queued" onClick={() => setConfirm({ kind: 'resume', campaign: c })}>
                        <Play className="h-3.5 w-3.5" /> Resume
                      </Button>
                    )}
                    {(state === 'sending' || state === 'paused' || state === 'stalled') && (
                      <Button variant="ghost" size="sm" className="text-red-600" title="Stop for good" onClick={() => setConfirm({ kind: 'stop', campaign: c })}>
                        <Square className="h-3.5 w-3.5" /> Stop
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {open && (
        <CampaignReport
          key={`${open}-${openStatus ?? ''}`}
          id={open}
          initialStatus={openStatus}
          onClose={() => {
            setOpen(null)
            setOpenStatus(undefined)
          }}
        />
      )}
      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          if (!confirm) return
          const id = confirm.campaign._id
          if (confirm.kind === 'stop') await act(() => cancel(id), 'Bulk send stopped')
          else await act(() => resume(id), 'Bulk send resumed')
          setConfirm(null)
        }}
        title={confirm?.kind === 'stop' ? 'Stop Bulk Send' : 'Resume Bulk Send'}
        message={
          confirm?.kind === 'stop'
            ? `Stop "${confirm.campaign.name}"? The ${confirm.campaign.report.queued} message(s) still queued are cancelled and never sent. Messages that already went out stay as they are. This cannot be undone.`
            : `Resume "${confirm?.campaign.name}"? The ${confirm?.campaign.report.queued ?? 0} message(s) still queued go out now — only those, so nobody gets it twice. Bulk sends run between 9 am and 9 pm.`
        }
        confirmLabel={confirm?.kind === 'stop' ? 'Stop sending' : 'Resume sending'}
        danger={confirm?.kind === 'stop'}
        loading={cancelling || resuming}
      />
    </>
  )
}

type Audience = 'students' | 'partners'

// each tab with the one line that says what it is for. `split`: Bulk sends holds a Student Leads part and a Channel
// Partners part (Communication phase 3), picked with ?for=partners — the student part for Communication "edit" on the
// student leads, the partner part for Communication "edit" on Channel Partners. The other tabs are the student side's
// only. Automation is its own module now (AutomationPage, /app/admin/automation).
const PAGE_TABS: { key: string; label: string; hint: string; partnersHint?: string; superAdminOnly?: boolean; split?: boolean }[] = [
  { key: 'templates', label: 'Templates', hint: 'The SMS, email and WhatsApp messages you can send to leads.' },
  { key: 'notifications', label: 'Notifications', hint: 'Every alert and email the CRM sends — to your team, to new accounts and to leads — with its channels, wording and on/off switch.' },
  { key: 'campaigns', label: 'Bulk sends', split: true, hint: 'Messages sent to many leads at once, with how each one went.',
    partnersHint: 'Channel Partners: messages sent to many partner leads at once (started from Partner Leads: tick leads → Send message), with how each one went.' },
  { key: 'texts', label: 'Texts', hint: 'Saved values — a link, a date, a venue — to fill in template variables.' },
  // the dialer (Smartflo) set-up: Super Admin only
  { key: 'calling', label: 'Calling', hint: 'The dialer: counsellors as agents, inbound number routing, webhooks and the call log.', superAdminOnly: true },
]
// the separate Partner tabs this page had before: an old link opens the same part
const OLD_PARTNER_TABS: Record<string, string> = { 'cp-campaigns': 'campaigns' }
// the Automation tab this page had before (student and partner parts): an old link opens the Automation module
const OLD_AUTOMATION_TABS = ['automations', 'cp-automations']
const AUDIENCES: { key: Audience; label: string }[] = [
  { key: 'students', label: 'Student Leads' },
  { key: 'partners', label: 'Channel Partners' },
]

/**
 * Admin: SMS / email / WhatsApp templates, notifications, bulk-send reports and the dialer set-up (Go-live §8, GL-39).
 * Bulk sends has a Student Leads and a Channel Partners part. A Partnership Manager (Channel Partners only) sees just
 * Bulk sends, with the partner part; a student-side admin without Channel Partners access, everything as before (no
 * Student / Partner switch). Automation lives in its own module (/app/admin/automation).
 */
export default function MessagingPage() {
  const user = useCurrentUser()
  const students = can(user, 'communications', 'edit')
  const partners = can(user, 'consultants.communication', 'edit')
  const tabs = PAGE_TABS.filter(
    (t) => (students || (t.split && partners)) && (!t.superAdminOnly || user?.isSuperAdmin)
  )
  // the open tab (and part) live in the URL (?tab=campaigns&for=partners): a refresh or a shared link opens the same
  const [params, setParams] = useSearchParams()
  const first = tabs[0]?.key ?? 'templates'
  const asked = params.get('tab') ?? ''
  const tab = tabs.find((t) => t.key === (OLD_PARTNER_TABS[asked] ?? asked))?.key ?? first
  const current = tabs.find((t) => t.key === tab)
  const wantsPartners = params.get('for') === 'partners' || asked in OLD_PARTNER_TABS
  const audience: Audience = current?.split && partners && (wantsPartners || !students) ? 'partners' : 'students'
  const setTab = (key: string) => setParams(key === first ? {} : { tab: key }, { replace: true })
  const setAudience = (a: Audience) => setParams(a === 'partners' ? { tab, for: 'partners' } : tab === first ? {} : { tab }, { replace: true })
  if (OLD_AUTOMATION_TABS.includes(asked)) {
    const toPartners = asked === 'cp-automations' || params.get('for') === 'partners'
    return <Navigate to={toPartners ? '/app/admin/automation?for=partners' : '/app/admin/automation'} replace />
  }
  return (
    <>
      <PageHeader
        title="SMS, Email & WhatsApp"
        description={students ? 'Message templates, notifications and bulk sends to your leads.' : 'Bulk sends to partner leads.'}
      />
      {can(user, 'communications', 'view') && <CreditsStrip />}
      <Tabs tabs={tabs.map(({ key, label }) => ({ key, label }))} active={tab} onChange={setTab} />
      {current?.split && students && partners && (
        <div role="tablist" aria-label="Leads" className="mt-3 inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5" data-testid="comm-audience">
          {AUDIENCES.map((a) => (
            <button
              key={a.key}
              type="button"
              role="tab"
              aria-selected={audience === a.key}
              data-testid={`comm-for-${a.key}`}
              onClick={() => setAudience(a.key)}
              className={
                audience === a.key
                  ? 'rounded-md bg-white px-3 py-1.5 text-sm font-medium text-brand-700 shadow-sm'
                  : 'rounded-md px-3 py-1.5 text-sm font-medium text-slate-500 hover:text-slate-700'
              }
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">{audience === 'partners' ? current?.partnersHint : current?.hint}</p>
      <div className="mt-3">
        {tab === 'templates' ? (
          <TemplatesTab />
        ) : tab === 'campaigns' && audience === 'partners' ? (
          <CpBulkSendsPanel />
        ) : tab === 'notifications' ? (
          <NotificationsTab />
        ) : tab === 'texts' ? (
          <TextsTab />
        ) : tab === 'calling' ? (
          <CallingTab />
        ) : (
          <CampaignsTab />
        )}
      </div>
    </>
  )
}
