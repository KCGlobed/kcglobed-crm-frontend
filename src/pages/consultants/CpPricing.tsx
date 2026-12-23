import { useState, type ReactNode } from 'react'
import { IndianRupee, Info, Lock, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  useCpDefaultPricingQuery,
  useCpPricingQuery,
  useCpResetPricingMutation,
  useCpSaveDefaultPricingMutation,
  useCpSavePricingMutation,
} from '../../services/consultantsApi'
import { Button } from '../../components/ui/Button'
import { Drawer } from '../../components/ui/Drawer'
import { FieldGroup, FormField, Input } from '../../components/ui/fields'
import { ConfirmDialog, ErrorState, Skeleton } from '../../components/ui/feedback'
import { PageHeader } from '../../components/ui/misc'
import { cn, formatDate, formatDateTime, parseApiError } from '../../lib/utils'
import type { CpPricing, CpPricingValues } from '../../types/consultants'
import { CP_LEADS_PATH } from './cpShared'

/**
 * Pricing Structure: the payout per admission GCC School gives a partner, by programme, and its terms. Every partner
 * follows the default (Channel Partners › Default Pricing) until their own is set on the lead's Pricing Structure tab;
 * "Reset to default" goes back. The partner sees it, view only, on the GCC portal. Who may change a partner's pricing
 * is decided by the backend (`canEdit`): the lead's owner, their managers up the reporting line, pricing admins.
 */

const rupees = (n: number | null | undefined) =>
  n == null ? '—' : `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`

const TERMS: { key: keyof Omit<CpPricingValues, 'programmes'>; label: string }[] = [
  { key: 'applicableTo', label: 'Applicable to' },
  { key: 'effectiveFrom', label: 'Effective from' },
  { key: 'definedBy', label: 'Defined by' },
  { key: 'payoutBasis', label: 'Payout basis' },
  { key: 'payoutDue', label: 'Payout due' },
  { key: 'taxes', label: 'Taxes' },
]

function PricingCard({ pricing, badge, actions, intro }: {
  pricing: CpPricing
  badge: ReactNode
  actions?: ReactNode
  intro: string
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm" data-testid="cp-pricing-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <span className="flex h-7 w-7 items-center justify-center rounded-full border border-brand-200 text-brand-700">
            <IndianRupee className="h-3.5 w-3.5" />
          </span>
          Pricing Structure
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {badge}
          {actions}
        </div>
      </div>
      <div className="space-y-4 p-4">
        <p className="text-xs text-slate-500">{intro}</p>
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[420px] text-sm" data-testid="cp-pricing-table">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2.5 text-left font-semibold">Programme</th>
                <th className="px-4 py-2.5 text-left font-semibold">Qualification</th>
                <th className="px-4 py-2.5 text-right font-semibold">Payout per admission</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pricing.programmes.map((p) => (
                <tr key={p.programme}>
                  <td className="px-4 py-2.5 font-semibold text-slate-800">{p.programme}</td>
                  <td className="px-4 py-2.5 text-slate-600">{p.qualification || '—'}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-brand-700">{rupees(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {TERMS.map((t) => (
            <div key={t.key} className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5">
              <p className="text-[11px] text-slate-500">{t.label}</p>
              <p className="mt-0.5 text-sm font-semibold text-slate-800">
                {(t.key === 'effectiveFrom' ? (pricing.effectiveFrom ? formatDate(pricing.effectiveFrom) : null) : pricing[t.key]) || '—'}
              </p>
            </div>
          ))}
        </div>
        {pricing.updatedAt && (
          <p className="text-[11px] text-slate-400">
            Updated {formatDateTime(pricing.updatedAt)}
            {pricing.updatedBy ? ` by ${pricing.updatedBy.name}` : ''}
          </p>
        )}
      </div>
    </div>
  )
}

const Badge = ({ custom }: { custom: boolean }) => (
  <span
    className={cn(
      'rounded-md px-2 py-1 text-[11px] font-semibold',
      custom ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-600'
    )}
    data-testid="cp-pricing-badge"
  >
    {custom ? 'Set for this partner' : 'Default pricing'}
  </span>
)

const ViewOnly = () => (
  <span className="flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-500">
    <Lock className="h-3 w-3" /> View only
  </span>
)

// ---------------------------------------------------------------- the lead's tab

export function PricingTab({ leadId }: { leadId: string }) {
  const { data, isLoading, isError, error, refetch } = useCpPricingQuery(leadId)
  const [editing, setEditing] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [save, { isLoading: saving }] = useCpSavePricingMutation()
  const [reset, { isLoading: resetting }] = useCpResetPricingMutation()
  if (isLoading) return <Skeleton className="h-72 w-full" />
  if (isError || !data) return <ErrorState message={parseApiError(error).message} onRetry={refetch} error={error} />
  const pricing = data.data

  const onReset = async () => {
    try {
      await reset(leadId).unwrap()
      toast.success('Pricing reset to default')
      setConfirmReset(false)
    } catch (err) {
      toast.error(parseApiError(err).message)
    }
  }

  return (
    <div className="space-y-3" data-testid="cp-pricing-tab">
      {!pricing.custom && (
        <p className="flex items-center gap-1.5 text-xs text-slate-500">
          <Info className="h-3.5 w-3.5" /> This partner follows the default pricing. A change to the default reaches them too.
        </p>
      )}
      <PricingCard
        pricing={pricing}
        intro="GCC School pays this partner the amounts below for every admission they bring. The partner sees it, view only, on the GCC portal."
        badge={<Badge custom={pricing.custom} />}
        actions={
          pricing.canEdit ? (
            <>
              {pricing.custom && (
                <Button size="sm" variant="ghost" onClick={() => setConfirmReset(true)} data-testid="cp-pricing-reset">
                  <RotateCcw className="h-3.5 w-3.5" /> Reset to default
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => setEditing(true)} data-testid="cp-pricing-edit">
                <Pencil className="h-3.5 w-3.5" /> {pricing.custom ? 'Edit pricing' : 'Set pricing for this partner'}
              </Button>
            </>
          ) : (
            <ViewOnly />
          )
        }
      />
      {editing && (
        <PricingDrawer
          title="Pricing for this partner"
          description="Only this partner gets these values. Other partners keep the default."
          pricing={pricing}
          saving={saving}
          onClose={() => setEditing(false)}
          onSave={(body) => save({ id: leadId, body }).unwrap()}
        />
      )}
      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={onReset}
        loading={resetting}
        title="Reset to default pricing?"
        message="This partner's own pricing is removed and they follow the default again. History keeps the old values."
        confirmLabel="Reset"
      />
    </div>
  )
}

// ---------------------------------------------------------------- the default (Channel Partners › Default Pricing)

export default function CpDefaultPricingPage() {
  const { data, isLoading, isError, error, refetch } = useCpDefaultPricingQuery()
  const [editing, setEditing] = useState(false)
  const [save, { isLoading: saving }] = useCpSaveDefaultPricingMutation()
  const pricing = data?.data

  return (
    <>
      <PageHeader
        title="Default Pricing"
        description="The pricing every Channel Partner follows until their own is set on the lead's Pricing Structure tab."
        breadcrumbs={[{ label: 'Channel Partners', to: CP_LEADS_PATH }, { label: 'Default Pricing' }]}
      />
      {isLoading ? (
        <Skeleton className="h-72 w-full" />
      ) : isError || !pricing ? (
        <ErrorState message={parseApiError(error).message} onRetry={refetch} error={error} />
      ) : (
        <div className="max-w-4xl">
          <PricingCard
            pricing={pricing}
            intro="A change here reaches every partner who has no pricing of their own. Partners with their own pricing keep it."
            badge={<Badge custom={false} />}
            actions={
              pricing.canEdit ? (
                <Button size="sm" variant="outline" onClick={() => setEditing(true)} data-testid="cp-pricing-edit">
                  <Pencil className="h-3.5 w-3.5" /> Edit default
                </Button>
              ) : (
                <ViewOnly />
              )
            }
          />
        </div>
      )}
      {editing && pricing && (
        <PricingDrawer
          title="Default pricing"
          description="Every partner without their own pricing follows these values."
          pricing={pricing}
          saving={saving}
          onClose={() => setEditing(false)}
          onSave={(body) => save(body).unwrap()}
        />
      )}
    </>
  )
}

// ---------------------------------------------------------------- edit drawer

type Row = { programme: string; qualification: string; amount: string }
const ROW_GRID = { gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.4fr) minmax(0,1fr) auto' }

function Cell({ error, children }: { error?: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      {children}
      {error && <p role="alert" className="text-[11px] font-medium leading-4 text-red-600">{error}</p>}
    </div>
  )
}
type Terms = Record<(typeof TERMS)[number]['key'], string>

function PricingDrawer({ title, description, pricing, saving, onClose, onSave }: {
  title: string
  description: string
  pricing: CpPricing
  saving: boolean
  onClose: () => void
  onSave: (body: CpPricingValues) => Promise<unknown>
}) {
  const [rows, setRows] = useState<Row[]>(() =>
    pricing.programmes.map((p) => ({ programme: p.programme, qualification: p.qualification ?? '', amount: String(p.amount) }))
  )
  const [terms, setTerms] = useState<Terms>(
    () => Object.fromEntries(TERMS.map((t) => [t.key, pricing[t.key] ?? ''])) as Terms
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const clearError = (key: string) => errors[key] && setErrors((e) => ({ ...e, [key]: '' }))
  const setRow = (i: number, key: keyof Row, value: string) => {
    setRows((r) => r.map((row, j) => (j === i ? { ...row, [key]: value } : row)))
    clearError(`programmes.${i}.${key}`)
  }

  const onSubmit = async () => {
    const body: CpPricingValues = {
      programmes: rows.map((r) => ({
        programme: r.programme,
        qualification: r.qualification || null,
        amount: r.amount as unknown as number, // the backend checks it and accepts "60,000"
      })),
      ...(Object.fromEntries(TERMS.map((t) => [t.key, terms[t.key] || null])) as Omit<CpPricingValues, 'programmes'>),
    }
    try {
      await onSave(body)
      toast.success('Pricing saved')
      onClose()
    } catch (err) {
      const { message, errors: fieldErrors } = parseApiError(err)
      if (fieldErrors && Object.keys(fieldErrors).length) {
        setErrors(Object.fromEntries(Object.entries(fieldErrors).map(([k, m]) => [k, String(m)])))
        toast.error('Check the highlighted fields')
      } else toast.error(message)
    }
  }

  return (
    <Drawer
      open
      onClose={onClose}
      wide
      title={title}
      description={description}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={onSubmit} loading={saving} data-testid="cp-pricing-save">
            Save Pricing
          </Button>
        </>
      }
    >
      <form className="space-y-6" noValidate onSubmit={(e) => { e.preventDefault(); onSubmit() }} data-testid="cp-pricing-form">
        <FieldGroup title="Programmes" description="Payout per admission, in rupees">
          {errors.programmes && <p className="text-xs text-red-600">{errors.programmes}</p>}
          <div className="space-y-2">
            <div className="grid gap-2 text-xs font-medium text-slate-700" style={ROW_GRID}>
              <span>Programme</span>
              <span>Qualification</span>
              <span>Payout (₹)</span>
              <span className="w-8" />
            </div>
            {rows.map((row, i) => (
              <div key={i} className="grid items-start gap-2" style={ROW_GRID} data-testid="cp-pricing-row">
                <Cell error={errors[`programmes.${i}.programme`]}>
                  <Input value={row.programme} onChange={(e) => setRow(i, 'programme', e.target.value)} placeholder="AEUAP" aria-label="Programme" />
                </Cell>
                <Cell error={errors[`programmes.${i}.qualification`]}>
                  <Input value={row.qualification} onChange={(e) => setRow(i, 'qualification', e.target.value)} placeholder="US CPA" aria-label="Qualification" />
                </Cell>
                <Cell error={errors[`programmes.${i}.amount`]}>
                  <Input
                    inputMode="numeric"
                    value={row.amount}
                    onChange={(e) => setRow(i, 'amount', e.target.value)}
                    placeholder="60000"
                    aria-label="Payout in rupees"
                    data-testid={`cp-pricing-amount-${i}`}
                  />
                </Cell>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="mt-0.5 text-slate-400 hover:text-red-600"
                  disabled={rows.length === 1}
                  onClick={() => setRows((r) => r.filter((_, j) => j !== i))}
                  aria-label={`Remove ${row.programme || 'programme'}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setRows((r) => [...r, { programme: '', qualification: '', amount: '' }])}
            data-testid="cp-pricing-add-row"
          >
            <Plus className="h-3.5 w-3.5" /> Add programme
          </Button>
        </FieldGroup>

        <FieldGroup title="Terms">
          <div className="grid gap-3 sm:grid-cols-2">
            {TERMS.map((t) => (
              <FormField key={t.key} label={t.label} error={errors[t.key]}>
                <Input
                  type={t.key === 'effectiveFrom' ? 'date' : 'text'}
                  value={terms[t.key]}
                  onChange={(e) => {
                    setTerms((x) => ({ ...x, [t.key]: e.target.value }))
                    clearError(t.key)
                  }}
                  data-testid={`cp-pricing-${t.key}`}
                />
              </FormField>
            ))}
          </div>
        </FieldGroup>
      </form>
    </Drawer>
  )
}
