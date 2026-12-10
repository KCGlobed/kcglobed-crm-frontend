import { useState } from 'react'
import { ArrowDown, ArrowUp, Pencil, Plus } from 'lucide-react'
import { toast } from 'sonner'
import {
  useCpCreateCustomFieldMutation,
  useCpCustomFieldsQuery,
  useCpReorderCustomFieldsMutation,
  useCpUpdateCustomFieldMutation,
} from '../../services/consultantsApi'
import { DataTable, type Column } from '../../components/ui/DataTable'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Switch } from '../../components/ui/fields'
import { Modal } from '../../components/ui/Modal'
import { cn, parseApiError } from '../../lib/utils'
import type { CpCustomField, CpCustomFieldBody } from '../../types/consultants'
import { CpCustomFieldForm } from './CpCustomFieldForm'
import { CUSTOM_TYPE_LABEL } from './cpCustomFields'

/**
 * Lead Stages → Custom Fields: extra partner-lead fields (never the student ones). They show in Additional Details on
 * the lead page and the Add / Edit form, in the list's Columns menu, in Bulk Upload and in the Excel export. A field's
 * type is fixed once made; switched off it is hidden everywhere and its values are kept.
 */
export function CpCustomFieldsTab({ canEdit }: { canEdit: boolean }) {
  const { data, isLoading, isFetching, isError, error, refetch } = useCpCustomFieldsQuery()
  const [createField, { isLoading: creating }] = useCpCreateCustomFieldMutation()
  const [updateField, { isLoading: updating }] = useCpUpdateCustomFieldMutation()
  const [reorder, { isLoading: reordering }] = useCpReorderCustomFieldsMutation()
  const [editing, setEditing] = useState<CpCustomField | 'new' | null>(null)
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [toggling, setToggling] = useState<string | null>(null)
  const fields = data?.data.fields

  const close = () => {
    setEditing(null)
    setFormErrors({})
  }
  const onSave = async (body: CpCustomFieldBody) => {
    try {
      if (editing === 'new') {
        await createField(body).unwrap()
        toast.success(`Custom field added: ${body.label}`)
      } else if (editing) {
        // the type is fixed once made: only the name and a Dropdown's options go
        await updateField({ id: editing._id, body: { label: body.label, ...(body.options ? { options: body.options } : {}) } }).unwrap()
        toast.success(`Custom field saved: ${body.label}`)
      }
      close()
    } catch (err) {
      const { message, errors } = parseApiError(err)
      setFormErrors(errors)
      toast.error(message)
    }
  }
  const onToggle = async (f: CpCustomField) => {
    setToggling(f._id)
    try {
      await updateField({ id: f._id, body: { isActive: !f.isActive } }).unwrap()
      toast.success(f.isActive ? `${f.label} switched off` : `${f.label} switched on`)
    } catch (err) {
      toast.error(parseApiError(err).message)
    } finally {
      setToggling(null)
    }
  }
  const onMove = async (f: CpCustomField, by: -1 | 1) => {
    if (!fields) return
    const ids = fields.map((x) => x._id)
    const at = ids.indexOf(f._id)
    const to = at + by
    if (to < 0 || to >= ids.length) return
    ;[ids[at], ids[to]] = [ids[to], ids[at]]
    try {
      await reorder(ids).unwrap()
    } catch (err) {
      toast.error(parseApiError(err).message)
    }
  }

  const columns: Column<CpCustomField>[] = [
    ...(canEdit
      ? [
          {
            key: 'order',
            header: '',
            className: 'w-16',
            render: (f: CpCustomField) => {
              const i = fields?.indexOf(f) ?? 0
              return (
                <span className="flex items-center gap-0.5">
                  <Button variant="ghost" size="icon" className="!h-6 !w-6" aria-label={`Move ${f.label} up`} disabled={reordering || i === 0} onClick={() => onMove(f, -1)}>
                    <ArrowUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="!h-6 !w-6"
                    aria-label={`Move ${f.label} down`}
                    disabled={reordering || i === (fields?.length ?? 0) - 1}
                    onClick={() => onMove(f, 1)}
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </Button>
                </span>
              )
            },
          },
        ]
      : []),
    {
      key: 'label',
      header: 'Field',
      render: (f) => <span className={cn('text-sm font-medium', f.isActive ? 'text-slate-800' : 'text-slate-400')}>{f.label}</span>,
    },
    { key: 'type', header: 'Type', render: (f) => <Badge tone="blue">{CUSTOM_TYPE_LABEL[f.type] ?? f.type}</Badge> },
    {
      key: 'options',
      header: 'Options',
      render: (f) =>
        f.type === 'select' ? (
          <span className="block max-w-72 truncate text-xs text-slate-600" title={f.options.join(', ')}>
            {f.options.join(', ')}
          </span>
        ) : (
          <span className="text-xs text-slate-300">—</span>
        ),
    },
    {
      key: 'isActive',
      header: 'Status',
      render: (f) =>
        canEdit ? (
          <span className="flex items-center gap-2">
            <Switch
              checked={f.isActive}
              loading={toggling === f._id}
              label={f.isActive ? `Switch off ${f.label}` : `Switch on ${f.label}`}
              onChange={() => onToggle(f)}
            />
            <span className={cn('text-xs', f.isActive ? 'text-emerald-700' : 'text-slate-400')}>{f.isActive ? 'On' : 'Off'}</span>
          </span>
        ) : (
          <Badge tone={f.isActive ? 'green' : 'slate'}>{f.isActive ? 'On' : 'Off'}</Badge>
        ),
    },
    ...(canEdit
      ? [
          {
            key: 'actions',
            header: '',
            align: 'right' as const,
            render: (f: CpCustomField) => (
              <Button variant="ghost" size="sm" data-testid="cp-custom-field-edit" onClick={() => setEditing(f)}>
                <Pencil className="h-3.5 w-3.5" /> Edit
              </Button>
            ),
          },
        ]
      : []),
  ]

  return (
    <div className="max-w-4xl">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-xs leading-5 text-slate-500">
          Extra fields for partner leads, shown in Additional Details on the lead and in the Add / Edit form, in the list's Columns menu, Bulk
          Upload and the Excel export. Student leads never see them. The type cannot change once a field is made; a field switched off is
          hidden but its values are kept.
        </p>
        {canEdit && (
          <Button size="sm" onClick={() => setEditing('new')} data-testid="cp-custom-field-add">
            <Plus className="h-3.5 w-3.5" /> Add custom field
          </Button>
        )}
      </div>
      <DataTable
        columns={columns}
        rows={fields}
        rowKey={(f) => f._id}
        loading={isLoading || (isFetching && !fields)}
        error={isError}
        errorMessage={isError ? parseApiError(error).message : undefined}
        errorDetail={error}
        onRetry={refetch}
        emptyTitle="No custom fields yet"
        emptyDescription={canEdit ? 'Add one here, or from a Bulk Upload column ("+ Create new custom field").' : undefined}
        rowClassName={(f) => (f.isActive ? undefined : 'bg-slate-50/70')}
      />
      {editing && (
        <Modal
          open
          onClose={close}
          title={editing === 'new' ? 'Add custom field' : `Edit ${editing.label}`}
          description="Partner leads only"
          size="sm"
        >
          <CpCustomFieldForm
            initial={editing === 'new' ? undefined : editing}
            lockType={editing !== 'new'}
            saving={creating || updating}
            submitLabel={editing === 'new' ? 'Add field' : 'Save'}
            errors={formErrors}
            onSubmit={onSave}
            onCancel={close}
          />
        </Modal>
      )}
    </div>
  )
}
