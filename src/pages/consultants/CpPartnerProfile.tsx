import { useState, type ReactNode } from 'react'
import { Building2, Copy, Info, Pencil, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { useCpProfileQuery, useCpSaveProfileMutation } from '../../services/consultantsApi'
import { Button } from '../../components/ui/Button'
import { Drawer } from '../../components/ui/Drawer'
import { FieldGroup, FormField, Input, Select, Textarea } from '../../components/ui/fields'
import { ErrorState, Skeleton } from '../../components/ui/feedback'
import { cn, formatDateTime, parseApiError } from '../../lib/utils'
import type { CpOrgType, CpProfile, CpProfileValues } from '../../types/consultants'

/**
 * Partner Profile tab: the "Admission Consultant & Teacher Profile Registration Form" — the authorised person and,
 * optionally, the organization. Its own values: saving it does not change the lead's contact details. The form's
 * uploads (photo, ID / address proof, certificates, logo) stay on the Documents tab for now.
 */

type Key = keyof CpProfileValues

/** PAN for a Company or Partnership, CIN for a Company only (the backend clears them for any other type) */
const takesPan = (t: CpOrgType | null | '') => t === 'company' || t === 'partnership'
const takesCin = (t: CpOrgType | null | '') => t === 'company'
const withProtocol = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`)
const ORG_KEYS: Key[] = [
  'orgType', 'legalName', 'tradeName', 'officialEmail', 'website', 'officePhone', 'gstNumber', 'panNumber', 'tanNumber',
  'cinNumber', 'regAddress', 'regLandmark', 'regCity', 'regState', 'regPinCode', 'regCountry',
]

function Row({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-xs">
      <span className="shrink-0 text-slate-400">{label}</span>
      <span className="min-w-0 whitespace-pre-line break-words text-right font-medium text-slate-700">{children || '—'}</span>
    </div>
  )
}

function Card({ icon: Icon, title, badge, children, testId }: {
  icon: typeof UserRound
  title: string
  badge?: ReactNode
  children: ReactNode
  testId: string
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" data-testid={testId}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <Icon className="h-3.5 w-3.5 text-brand-600" /> {title}
        </h3>
        {badge}
      </div>
      <div className="divide-y divide-slate-100">{children}</div>
    </div>
  )
}

const SubHeading = ({ children }: { children: ReactNode }) => (
  <p className="pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wide text-slate-400">{children}</p>
)

function CompleteMeter({ complete, required }: { complete: number; required: number }) {
  const done = complete >= required
  return (
    <div className="flex items-center gap-2" data-testid="cp-profile-complete">
      <div className="h-1.5 w-28 overflow-hidden rounded-full bg-slate-100">
        <div
          className={cn('h-full rounded-full', done ? 'bg-green-500' : 'bg-gold-400')}
          style={{ width: `${Math.round((complete / required) * 100)}%` }}
        />
      </div>
      <span className={cn('text-xs font-medium', done ? 'text-green-700' : 'text-slate-600')}>
        {done ? 'Profile complete' : `Profile ${complete} / ${required}`}
      </span>
    </div>
  )
}

export function PartnerProfileTab({ leadId, canEdit }: { leadId: string; canEdit: boolean }) {
  const { data, isLoading, isError, error, refetch } = useCpProfileQuery(leadId)
  const [editing, setEditing] = useState(false)
  if (isLoading) return <Skeleton className="h-64 w-full" />
  if (isError || !data) return <ErrorState message={parseApiError(error).message} onRetry={refetch} error={error} />
  const profile = data.data
  const v = profile.values
  const typeLabel = profile.orgTypes.find((t) => t.value === v.orgType)?.label
  const hasOrg = ORG_KEYS.some((k) => v[k])
  const place = (city: string | null, state: string | null, pin: string | null, country: string | null) =>
    [[city, state].filter(Boolean).join(', '), pin, country].filter(Boolean).join(' · ')

  return (
    <div className="space-y-4" data-testid="cp-profile-tab">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <CompleteMeter complete={profile.complete} required={profile.required} />
          {profile.saved ? (
            <span className="text-xs text-slate-500">
              Updated {profile.updatedAt ? formatDateTime(profile.updatedAt) : ''}
              {profile.updatedBy ? ` by ${profile.updatedBy.name}` : ''}
            </span>
          ) : (
            <span className="flex items-center gap-1 text-xs text-amber-700" data-testid="cp-profile-unsaved">
              <Info className="h-3.5 w-3.5" /> Not saved yet. Showing the lead's own details.
            </span>
          )}
        </div>
        {canEdit && (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)} data-testid="cp-profile-edit">
            <Pencil className="h-3.5 w-3.5" /> {profile.saved ? 'Edit Profile' : 'Complete Profile'}
          </Button>
        )}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card icon={UserRound} title="Authorised Person" testId="cp-profile-person">
          <Row label="Name">{[v.firstName, v.lastName].filter(Boolean).join(' ')}</Row>
          <Row label="Mobile">{v.mobile}</Row>
          <Row label="Email">{v.email}</Row>
          <Row label="Alternate email">{v.altEmail}</Row>
          <Row label="Address">{v.address}</Row>
          <Row label="Landmark">{v.landmark}</Row>
          <Row label="City / State">{[v.city, v.state].filter(Boolean).join(', ')}</Row>
          <Row label="PIN code">{v.pinCode}</Row>
          <Row label="Country">{v.country}</Row>
        </Card>

        <Card
          icon={Building2}
          title="Organization"
          testId="cp-profile-org"
          badge={
            typeLabel ? (
              <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">{typeLabel}</span>
            ) : (
              <span className="text-[11px] text-slate-400">Optional</span>
            )
          }
        >
          {!hasOrg ? (
            <p className="py-6 text-center text-xs text-slate-400">
              No organization added. Add it if the partner works as a Company, Partnership or Sole Proprietor.
            </p>
          ) : (
            <>
              <Row label="Legal name">{v.legalName}</Row>
              <Row label="Trade / brand name">{v.tradeName}</Row>
              <Row label="Official email">{v.officialEmail}</Row>
              <Row label="Website">
                {v.website ? (
                  <a href={withProtocol(v.website)} target="_blank" rel="noreferrer" className="text-brand-700 hover:underline">
                    {v.website}
                  </a>
                ) : undefined}
              </Row>
              <Row label="Office number">{v.officePhone}</Row>
              <SubHeading>Tax &amp; registration</SubHeading>
              <Row label="GST / sales tax no.">{v.gstNumber}</Row>
              {takesPan(v.orgType) && <Row label="PAN">{v.panNumber}</Row>}
              <Row label="TAN">{v.tanNumber}</Row>
              {takesCin(v.orgType) && <Row label="CIN">{v.cinNumber}</Row>}
              <SubHeading>Registered address</SubHeading>
              <Row label="Address">{v.regAddress}</Row>
              <Row label="Landmark">{v.regLandmark}</Row>
              <Row label="Place">{place(v.regCity, v.regState, v.regPinCode, v.regCountry)}</Row>
            </>
          )}
        </Card>
      </div>

      {editing && <ProfileDrawer leadId={leadId} profile={profile} onClose={() => setEditing(false)} />}
    </div>
  )
}

// ---------------------------------------------------------------- edit drawer

type Form = Record<Key, string>

function ProfileDrawer({ leadId, profile, onClose }: { leadId: string; profile: CpProfile; onClose: () => void }) {
  const [form, setForm] = useState<Form>(
    () => Object.fromEntries(Object.entries(profile.values).map(([k, val]) => [k, val ?? ''])) as Form
  )
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({})
  const [save, { isLoading }] = useCpSaveProfileMutation()
  const set = (key: Key) => (e: { target: { value: string } }) => {
    setForm((f) => ({ ...f, [key]: e.target.value }))
    if (errors[key]) setErrors((x) => ({ ...x, [key]: undefined }))
  }
  const field = (key: Key, label: string, opts: { hint?: string; placeholder?: string; className?: string; upper?: boolean } = {}) => (
    <FormField label={label} error={errors[key]} hint={opts.hint} className={opts.className}>
      <Input
        value={form[key]}
        onChange={set(key)}
        placeholder={opts.placeholder}
        className={opts.upper ? 'uppercase' : undefined}
        data-testid={`cp-profile-${key}`}
      />
    </FormField>
  )
  const orgType = form.orgType as CpOrgType | ''
  const copyAddress = () =>
    setForm((f) => ({
      ...f, regAddress: f.address, regLandmark: f.landmark, regCity: f.city, regState: f.state, regPinCode: f.pinCode,
      regCountry: f.country,
    }))

  const onSubmit = async () => {
    try {
      await save({ id: leadId, body: form }).unwrap()
      toast.success('Partner profile saved')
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
      title="Partner Profile"
      description="The Admission Consultant & Teacher registration details. Saving here does not change the lead's contact details."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={onSubmit} loading={isLoading} data-testid="cp-profile-save">
            Save Profile
          </Button>
        </>
      }
    >
      <form className="space-y-6" noValidate onSubmit={(e) => { e.preventDefault(); onSubmit() }} data-testid="cp-profile-form">
        <FieldGroup title="Authorised Person" description="Required details on the registration form">
          <div className="grid gap-3 sm:grid-cols-2">
            {field('firstName', 'First Name')}
            {field('lastName', 'Last Name')}
            {field('mobile', 'Mobile Number', { hint: 'With the country code', placeholder: '+91 98765 43210' })}
            {field('email', 'Email ID')}
            {field('altEmail', 'Alternate Email ID')}
            {field('landmark', 'Landmark')}
            <FormField label="Address" error={errors.address} className="sm:col-span-2">
              <Textarea rows={2} value={form.address} onChange={set('address')} data-testid="cp-profile-address" />
            </FormField>
            {field('city', 'City')}
            {field('state', 'State')}
            {field('pinCode', 'PIN Code')}
            {field('country', 'Country')}
          </div>
        </FieldGroup>

        <FieldGroup title="Organization" description="Optional: only if the partner works through an organization">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Type of Organization" error={errors.orgType} className="sm:col-span-2">
              <Select value={form.orgType} onChange={set('orgType')} data-testid="cp-profile-orgType">
                <option value="">Not set</option>
                {profile.orgTypes.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </FormField>
            {field('legalName', 'Legal Name of Organization')}
            {field('tradeName', 'Trade / Brand Name')}
            {field('officialEmail', 'Official Email ID')}
            {field('website', 'Website Link')}
            {field('officePhone', 'Office Number', { hint: 'With the country code' })}
            {field('gstNumber', 'GST / Sales Tax Number', { upper: true })}
            {takesPan(orgType) && field('panNumber', 'PAN Number', { placeholder: 'ABCDE1234F', upper: true })}
            {field('tanNumber', 'TAN Number', { placeholder: 'DELA12345B', upper: true })}
            {takesCin(orgType) && field('cinNumber', 'CIN Number', { placeholder: 'U80301DL2020PTC123456', upper: true })}
          </div>
          {orgType === 'sole_proprietor' && (
            <p className="text-[11px] text-slate-500">PAN and CIN are not needed for a Sole Proprietor.</p>
          )}
          {orgType === 'partnership' && <p className="text-[11px] text-slate-500">CIN is only for a Company.</p>}
        </FieldGroup>

        <FieldGroup title="Registered Address">
          <div className="-mt-1 flex justify-end">
            <Button type="button" size="sm" variant="ghost" onClick={copyAddress} data-testid="cp-profile-copy-address">
              <Copy className="h-3.5 w-3.5" /> Same as authorised person
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Registered Address" error={errors.regAddress} className="sm:col-span-2">
              <Textarea rows={2} value={form.regAddress} onChange={set('regAddress')} data-testid="cp-profile-regAddress" />
            </FormField>
            {field('regLandmark', 'Landmark')}
            {field('regCity', 'City')}
            {field('regState', 'State')}
            {field('regPinCode', 'PIN Code')}
            {field('regCountry', 'Country')}
          </div>
        </FieldGroup>
      </form>
    </Drawer>
  )
}
