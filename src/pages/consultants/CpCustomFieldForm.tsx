import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { FormField, Input, Select, Textarea } from '../../components/ui/fields'
import type { CpCustomFieldBody, CpCustomFieldKind } from '../../types/consultants'
import { CUSTOM_TYPE_LABEL, optionList } from './cpCustomFields'

const KINDS = Object.keys(CUSTOM_TYPE_LABEL) as CpCustomFieldKind[]

/**
 * A Custom Field's name, type and (for a Dropdown) options: Lead Stages → Custom Fields (add / edit) and Bulk Upload →
 * "+ Create new custom field…" for a column. `lockType`: an existing field keeps its type (its stored values follow it).
 * The server's field errors come back through `errors` (label / type / options).
 */
export function CpCustomFieldForm({
  initial,
  lockType,
  saving,
  submitLabel,
  errors: serverErrors = {},
  onSubmit,
  onCancel,
  compact,
}: {
  initial?: Partial<CpCustomFieldBody>
  lockType?: boolean
  saving?: boolean
  submitLabel: string
  errors?: Record<string, string>
  onSubmit: (body: CpCustomFieldBody) => void
  onCancel: () => void
  /** one row of fields (the upload's inline panel) instead of a stacked form */
  compact?: boolean
}) {
  const [label, setLabel] = useState(initial?.label ?? '')
  const [type, setType] = useState<CpCustomFieldKind>(initial?.type ?? 'text')
  const [options, setOptions] = useState((initial?.options ?? []).join('\n'))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const shown: Record<string, string | undefined> = { ...serverErrors }
  Object.entries(errors).forEach(([k, v]) => (shown[k] = v || undefined))

  const submit = (e?: FormEvent) => {
    e?.preventDefault()
    const next: Record<string, string> = {}
    if (!label.trim()) next.label = 'Enter a field name'
    const list = optionList(options)
    if (type === 'select' && !list.length) next.options = 'Add at least one option'
    setErrors(next)
    if (Object.keys(next).length) return
    onSubmit({ label: label.trim(), type, ...(type === 'select' ? { options: list } : {}) })
  }

  return (
    <form onSubmit={submit} className="space-y-3" data-testid="cp-custom-field-form" noValidate>
      <div className={compact ? 'grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]' : 'space-y-3'}>
        <FormField label="Field name" required error={shown.label}>
          <Input
            autoFocus
            value={label}
            maxLength={100}
            placeholder="e.g. Office Address"
            aria-invalid={!!shown.label}
            data-testid="cp-custom-field-label"
            onChange={(e) => {
              setLabel(e.target.value)
              setErrors((e) => ({ ...e, label: '' }))
            }}
          />
        </FormField>
        <FormField label="Type" required error={shown.type} hint={lockType ? 'Fixed once the field is made' : undefined}>
          <Select
            value={type}
            disabled={lockType}
            data-testid="cp-custom-field-type"
            onChange={(e) => setType(e.target.value as CpCustomFieldKind)}
          >
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {CUSTOM_TYPE_LABEL[k]}
              </option>
            ))}
          </Select>
        </FormField>
      </div>
      {type === 'select' && (
        <FormField label="Options" required error={shown.options} hint="One per line">
          <Textarea
            rows={compact ? 3 : 5}
            value={options}
            placeholder={'Gold\nSilver\nBronze'}
            aria-invalid={!!shown.options}
            data-testid="cp-custom-field-options"
            onChange={(e) => {
              setOptions(e.target.value)
              setErrors((e) => ({ ...e, options: '' }))
            }}
          />
        </FormField>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" loading={saving} data-testid="cp-custom-field-save">
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}
