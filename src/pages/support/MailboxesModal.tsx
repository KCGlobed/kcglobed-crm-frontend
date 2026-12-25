import { useState } from 'react'
import { AlertTriangle, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { formatDateTime, parseApiError } from '../../lib/utils'
import { useAddSupportMailboxMutation, useSupportMailboxesQuery, useUpdateSupportMailboxMutation } from '../../services/supportApi'
import { Button } from '../../components/ui/Button'
import { Input, Switch } from '../../components/ui/fields'
import { Modal } from '../../components/ui/Modal'
import { Spinner } from '../../components/ui/feedback'

/** Super Admin: the mailboxes Support reads. A new one lists its last few days of mail, without alerts. */
export function MailboxesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, isLoading } = useSupportMailboxesQuery(undefined, { skip: !open })
  const [add, adding] = useAddSupportMailboxMutation()
  const [update] = useUpdateSupportMailboxMutation()
  const [address, setAddress] = useState('')
  const [label, setLabel] = useState('')
  const info = data?.data

  const submit = async () => {
    try {
      await add({ address, label }).unwrap()
      toast.success('Mailbox added')
      setAddress('')
      setLabel('')
    } catch (e) {
      toast.error(parseApiError(e).message)
    }
  }

  const toggle = async (id: string, isActive: boolean) => {
    try {
      await update({ id, isActive }).unwrap()
    } catch (e) {
      toast.error(parseApiError(e).message)
    }
  }

  return (
    <Modal open={open} onClose={onClose} size="lg" title="Support mailboxes"
      description="The CRM reads each mailbox's Inbox every 2 minutes through Microsoft Graph. Nothing in the mailbox is moved, marked or deleted.">
      {isLoading || !info ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : (
        <div className="flex flex-col gap-4">
          {!info.configured && (
            <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Microsoft Graph is not set up yet: MS_GRAPH_TENANT_ID, MS_GRAPH_CLIENT_ID and MS_GRAPH_CLIENT_SECRET in the server
              .env (an Entra app with the Mail.Read application permission). Until then no mailbox is read.
            </p>
          )}
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {info.mailboxes.length === 0 && <li className="px-3 py-3 text-xs text-slate-500">No mailbox yet.</li>}
            {info.mailboxes.map((m) => (
              <li key={m._id} className="flex items-start justify-between gap-3 px-3 py-2.5">
                <div className="min-w-0 text-xs">
                  <p className="font-medium text-slate-800">
                    {m.address}
                    {m.label && <span className="font-normal text-slate-500"> · {m.label}</span>}
                  </p>
                  <p className="mt-0.5 text-slate-500">
                    {m.emails} email{m.emails === 1 ? '' : 's'} · last read {m.coveredUntil ? formatDateTime(m.coveredUntil) : 'never'}
                  </p>
                  {m.lastError && (
                    <p className="mt-0.5 break-words text-red-600" title={m.lastError}>
                      Could not read ({formatDateTime(m.lastErrorAt)}): {m.lastError.slice(0, 200)}
                    </p>
                  )}
                </div>
                <Switch checked={m.isActive} onChange={(v: boolean) => toggle(m._id, v)} label={m.isActive ? 'On' : 'Off'} />
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-end gap-2">
            <Input className="!w-64" placeholder="support@gccschool.com" value={address} onChange={(e) => setAddress(e.target.value)} aria-label="Mailbox address" />
            <Input className="!w-44" placeholder="Label (optional)" value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Label" />
            <Button size="sm" onClick={submit} loading={adding.isLoading} disabled={!address.trim()}>
              <Plus className="h-3.5 w-3.5" /> Add mailbox
            </Button>
          </div>
          <p className="text-[11px] text-slate-400">
            The Entra app must be allowed to read the new mailbox too (if access is limited to some mailboxes). Mail that came before a mailbox was
            added is listed without alerts.
          </p>
        </div>
      )}
    </Modal>
  )
}
