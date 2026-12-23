import type { CampaignRow, DeliveryMetrics, MetricStatus, ReasonCount } from '../../../types/models'

/** Every status a message report shows, in column order (the backend's METRIC_STATUSES, without Bounced: an email
 * bounce counts as Failed, with "Bounced: …" as its reason, and SMS / WhatsApp never report one). */
export const STATUS_COLUMNS: { key: MetricStatus; label: string; title: string; color: string }[] = [
  { key: 'queued', label: 'Queued', title: 'Waiting to go out', color: 'text-amber-600' },
  {
    key: 'totalSent',
    label: 'Sent',
    title:
      'SMS / WhatsApp: every message processed, Delivered = Sent − Undelivered − Failed − Cancelled − Pending. Email: every email that went out, Delivered = Sent − Failed',
    color: 'text-slate-800',
  },
  { key: 'delivered', label: 'Delivered', title: 'Reached the phone / inbox', color: 'text-green-700' },
  { key: 'read', label: 'Read', title: 'WhatsApp: the lead opened it (blue ticks), part of Delivered', color: 'text-emerald-700' },
  {
    key: 'clicked',
    label: 'Clicked',
    title: 'Email: leads who clicked a link in it at least once (each lead counted once, mail scanners left out)',
    color: 'text-indigo-700',
  },
  { key: 'undelivered', label: 'Undelivered', title: 'Accepted, but the operator could not deliver it (DND, expired, switched off …)', color: 'text-orange-600' },
  {
    key: 'failed',
    label: 'Failed',
    title:
      'Did not reach the lead: never went out (template problem, not on WhatsApp, no credits, wrong email format, mail server issue …) or, for email, bounced back (wrong ID, mailbox full, spam block …)',
    color: 'text-red-600',
  },
  { key: 'cancelled', label: 'Cancelled', title: 'Stopped before it went out (bulk send stopped, schedule cancelled …)', color: 'text-slate-500' },
  {
    key: 'sent',
    label: 'Pending',
    title: 'Went out (accepted by the gateway / Meta), the delivery report has not come yet. Email has no Pending: accepted = Delivered.',
    color: 'text-blue-700',
  },
]

/** Why a status reads N/A for a channel. */
export function naReason(channel: string, key: MetricStatus): string {
  if (channel === 'email' && key === 'sent') return 'Email: accepted by the mail server counts as Delivered; a bounce moves it to Failed'
  if (channel === 'email' && key === 'bounced') return 'Email: a bounce counts as Failed (its reason says "Bounced: …")'
  if (key === 'read') return channel === 'sms' ? 'SMS has no read receipt' : 'Email opens are not tracked'
  if (key === 'clicked') return channel === 'email' ? 'Link clicks were not tracked for this send' : 'Link clicks are tracked for email only'
  if (key === 'undelivered') return channel === 'whatsapp' ? 'WhatsApp reports a non-delivery as Failed' : 'Email reports a non-delivery as Failed'
  if (key === 'bounced') return channel === 'sms' ? 'SMS reports a non-delivery as Undelivered' : 'WhatsApp reports a non-delivery as Failed'
  return 'This channel does not report it'
}

/** The counts of a bulk send: `metrics` from the backend, or the older `report` (no N/A) as a fallback. */
export function metricsOf(c: Pick<CampaignRow, 'metrics' | 'report'> & { channel?: string }): DeliveryMetrics {
  if (c.metrics) return c.metrics
  const r = c.report
  if (c.channel === 'email') {
    // email: Sent = Delivered + Failed (cancelled never went out), accepted = Delivered, a bounce = Failed
    const delivered = (r.sent ?? 0) + (r.delivered ?? 0)
    const failed = (r.failed ?? 0) + (r.bounced ?? 0) + (r.undelivered ?? 0)
    return {
      queued: r.queued ?? 0, totalSent: delivered + failed, sent: null, delivered, read: null, clicked: null, undelivered: null,
      bounced: null, failed, cancelled: r.cancelled ?? 0,
    }
  }
  return {
    queued: r.queued ?? 0,
    totalSent: (r.sent ?? 0) + (r.delivered ?? 0) + (r.undelivered ?? 0) + (r.bounced ?? 0) + (r.failed ?? 0) + (r.cancelled ?? 0),
    sent: r.sent ?? 0, delivered: r.delivered ?? 0, read: null, clicked: null, undelivered: r.undelivered ?? 0,
    bounced: r.bounced ?? 0, failed: r.failed ?? 0, cancelled: r.cancelled ?? 0,
  }
}

export const REASON_STATUS_LABELS: Record<ReasonCount['status'], string> = {
  undelivered: 'Undelivered',
  bounced: 'Bounced',
  failed: 'Failed',
  cancelled: 'Cancelled',
}
