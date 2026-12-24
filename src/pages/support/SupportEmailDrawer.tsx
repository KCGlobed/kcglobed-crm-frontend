import { useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Download, ExternalLink, MailOpen, Paperclip, Reply } from 'lucide-react'
import { toast } from 'sonner'
import { authorizedDownload } from '../../lib/download'
import { formatDateTime, parseApiError } from '../../lib/utils'
import { useMarkSupportEmailMutation, useSupportEmailQuery, type SupportEmailDetail, type SupportLeadLink } from '../../services/supportApi'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Drawer } from '../../components/ui/Drawer'
import { ErrorState, Spinner } from '../../components/ui/feedback'

const size = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`)

/** The mail's own HTML in a sandboxed frame: no scripts, no access to the CRM; links open in a new tab. */
function MailBody({ email }: { email: SupportEmailDetail }) {
  const doc = useMemo(() => {
    const body = email.bodyHtml || `<pre style="white-space:pre-wrap;font-family:inherit">${email.bodyText
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</pre>`
    return `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>body{font-family:Arial,sans-serif;font-size:14px;color:#1e293b;margin:12px;word-wrap:break-word}img{max-width:100%;height:auto}</style></head><body>${body}</body></html>`
  }, [email.bodyHtml, email.bodyText])
  return (
    <iframe
      title="Email"
      srcDoc={doc}
      sandbox="allow-popups allow-popups-to-escape-sandbox"
      className="h-[50vh] w-full rounded-lg border border-slate-200 bg-white"
    />
  )
}

function LeadCard({ link }: { link: SupportLeadLink }) {
  const path = link.kind === 'student' ? `/app/leads/${link._id}` : `/app/consultants/leads/${link._id}`
  return (
    <div className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2">
      <div className="min-w-0 text-xs">
        <p className="font-medium text-slate-800">
          {link.leadNo} · {link.name}
          {link.firmName ? <span className="font-normal text-slate-500"> · {link.firmName}</span> : null}
        </p>
        <p className="mt-0.5 text-slate-500">
          {link.kind === 'student' ? 'Student lead' : 'Partner lead'} · {link.stage ?? 'No stage'} · Assigned to{' '}
          <span className="text-slate-700">{link.assignedTo?.name ?? 'nobody'}</span>
        </p>
        <p className="mt-0.5 text-[11px] text-slate-400">
          {link.notified
            ? `${link.notified.name} was told (bell + push)${link.forwarded === 'sent' ? ' and sent a copy by email' : link.forwarded ? ` · copy ${link.forwarded}` : ''}`
            : 'Nobody was told (no one assigned, or it came before the mailbox was added)'}
        </p>
      </div>
      <Link to={path} className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-brand-700 hover:underline">
        Open lead <ExternalLink className="h-3 w-3" />
      </Link>
    </div>
  )
}

export function SupportEmailDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data, isLoading, isError, refetch } = useSupportEmailQuery(id ?? '', { skip: !id })
  const [mark] = useMarkSupportEmailMutation()
  const email = data?.data
  // opening a mail marks it read
  useEffect(() => {
    if (email && email._id === id && !email.isRead) mark({ id: email._id, read: true })
  }, [email, id, mark])

  const download = (index: number, name: string) =>
    authorizedDownload(`/support/emails/${id}/attachments/${index}`, name).catch((e) => toast.error(parseApiError(e).message))

  const people = (list: { name: string; address: string }[]) => list.map((p) => (p.name ? `${p.name} <${p.address}>` : p.address)).join(', ')

  return (
    <Drawer
      open={!!id}
      onClose={onClose}
      wide
      title={email?.subject || (isLoading ? 'Loading…' : '(no subject)')}
      description={email ? `${email.kind === 'reply' ? 'Reply' : 'New mail'} · received ${formatDateTime(email.receivedAt)}` : undefined}
      footer={
        email ? (
          <div className="flex justify-between gap-2">
            <Button variant="ghost" size="sm" onClick={() => mark({ id: email._id, read: false }).then(onClose)}>
              <MailOpen className="h-3.5 w-3.5" /> Mark unread
            </Button>
            <Button variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        ) : undefined
      }
    >
      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : isError || !email ? (
        <ErrorState message="This email could not be loaded, or it is not in your Support tabs." onRetry={refetch} />
      ) : (
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-[5rem_1fr] gap-x-3 gap-y-1.5 text-xs">
            <dt className="text-slate-500">From</dt>
            <dd className="text-slate-800">{email.fromName ? `${email.fromName} <${email.fromAddress}>` : email.fromAddress}</dd>
            <dt className="text-slate-500">To</dt>
            <dd className="text-slate-800">{people(email.to) || email.mailbox}</dd>
            {email.cc.length > 0 && (
              <>
                <dt className="text-slate-500">Cc</dt>
                <dd className="text-slate-800">{people(email.cc)}</dd>
              </>
            )}
            <dt className="text-slate-500">Mailbox</dt>
            <dd className="text-slate-800">
              {email.mailbox}
              {email.alsoIn.length > 0 && <span className="text-slate-500"> (also in {email.alsoIn.join(', ')})</span>}
            </dd>
            {email.readBy && (
              <>
                <dt className="text-slate-500">Read by</dt>
                <dd className="text-slate-800">{email.readBy.name} · {formatDateTime(email.readAt)}</dd>
              </>
            )}
          </dl>

          {email.leads.length > 0 && (
            <div className="flex flex-col gap-2">
              {email.leads.map((l) => <LeadCard key={`${l.kind}-${l._id}`} link={l} />)}
            </div>
          )}

          {email.repliedTo && (
            <details className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <summary className="flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                <Reply className="h-3.5 w-3.5 text-brand-600" /> In reply to the CRM email “{email.repliedTo.subject || '(no subject)'}”
                {email.repliedTo.sentAt && <span className="font-normal text-slate-500"> · sent {formatDateTime(email.repliedTo.sentAt)}</span>}
                {email.repliedTo.sentBy && <span className="font-normal text-slate-500"> by {email.repliedTo.sentBy}</span>}
              </summary>
              <iframe
                title="CRM email"
                srcDoc={`<!doctype html><html><head><meta charset="utf-8"><base target="_blank"></head><body style="font-family:Arial,sans-serif;font-size:13px">${email.repliedTo.body}</body></html>`}
                sandbox="allow-popups allow-popups-to-escape-sandbox"
                className="mt-2 h-60 w-full rounded border border-slate-200 bg-white"
              />
            </details>
          )}

          <MailBody email={email} />

          {email.attachments.length > 0 && (
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <Paperclip className="h-3.5 w-3.5" /> {email.attachments.length} attachment{email.attachments.length === 1 ? '' : 's'}
              </p>
              <div className="flex flex-wrap gap-2">
                {email.attachments.map((a) => (
                  <Button key={a.index} variant="outline" size="sm" onClick={() => download(a.index, a.name)} title={a.contentType}>
                    <Download className="h-3.5 w-3.5" /> {a.name} <span className="text-slate-400">{size(a.size)}</span>
                    {a.isInline && <Badge tone="slate">in the mail</Badge>}
                  </Button>
                ))}
              </div>
            </div>
          )}
          {email.hasAttachments && email.attachments.length === 0 && (
            <p className="text-xs text-amber-700">This mail has attachments, but they could not be listed from the mailbox.</p>
          )}
        </div>
      )}
    </Drawer>
  )
}
