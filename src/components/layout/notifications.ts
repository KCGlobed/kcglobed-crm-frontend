import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlarmClock,
  ArrowRightLeft,
  Bell,
  CalendarClock,
  Download,
  Headset,
  Hourglass,
  Inbox,
  Languages,
  Mail,
  MessageCircle,
  PhoneIncoming,
  PhoneMissed,
  PlugZap,
  Repeat,
  Send,
  Sparkles,
  UserPlus,
} from 'lucide-react'
import { toast } from 'sonner'
import { authorizedDownload } from '../../lib/download'
import type { Notification as CrmNotification } from '../../types/models'

/** Shared by the bell and the Notifications page: each alert type's icon and tint. */
export const NOTIFICATION_ICONS: Record<string, { icon: typeof Bell; className: string }> = {
  lead_assigned: { icon: UserPlus, className: 'bg-brand-50 text-brand-600' },
  lead_reassigned: { icon: ArrowRightLeft, className: 'bg-amber-50 text-amber-700' },
  task_due: { icon: CalendarClock, className: 'bg-amber-50 text-amber-700' },
  task_overdue: { icon: AlarmClock, className: 'bg-red-50 text-red-600' },
  consultant_assigned: { icon: UserPlus, className: 'bg-brand-50 text-brand-600' },
  consultant_follow_up: { icon: CalendarClock, className: 'bg-amber-50 text-amber-700' },
  consultant_whatsapp: { icon: MessageCircle, className: 'bg-emerald-50 text-emerald-700' },
  // Channel Partners › Support handover: a partner to onboard, or the sales owner's lead handed over
  consultant_handover: { icon: Headset, className: 'bg-pink-50 text-pink-700' },
  re_enquiry: { icon: Repeat, className: 'bg-sky-50 text-sky-700' },
  unassigned_pool: { icon: Inbox, className: 'bg-amber-50 text-amber-700' },
  untouched: { icon: Hourglass, className: 'bg-amber-50 text-amber-700' },
  language_barrier: { icon: Languages, className: 'bg-pink-50 text-pink-600' },
  bulk_done: { icon: Send, className: 'bg-emerald-50 text-emerald-700' },
  whatsapp_reply: { icon: MessageCircle, className: 'bg-emerald-50 text-emerald-700' },
  team_alert: { icon: Bell, className: 'bg-brand-50 text-brand-600' },
  whatsapp_unknown: { icon: MessageCircle, className: 'bg-amber-50 text-amber-700' },
  whatsapp_template: { icon: MessageCircle, className: 'bg-emerald-50 text-emerald-700' },
  export_ready: { icon: Download, className: 'bg-emerald-50 text-emerald-700' },
  integration_error: { icon: PlugZap, className: 'bg-red-50 text-red-600' },
  incoming_call: { icon: PhoneIncoming, className: 'bg-emerald-50 text-emerald-700' },
  missed_call: { icon: PhoneMissed, className: 'bg-red-50 text-red-600' },
  // Support: a lead emailed one of the support mailboxes
  support_email: { icon: Mail, className: 'bg-indigo-50 text-indigo-600' },
  system: { icon: Sparkles, className: 'bg-slate-100 text-slate-500' },
}

/** Where a click on a notification goes: the lead, a filtered list, or a file. */
export function useOpenNotification() {
  const navigate = useNavigate()
  return useCallback(
    (n: CrmNotification) => {
      // a WhatsApp reply opens the lead's chat; a message from a number not in the CRM, its Activity Log entries
      if (n.type === 'support_email' && n.data?.supportEmailId) navigate(`/app/support?email=${n.data.supportEmailId}`)
      else if (n.type === 'whatsapp_reply' && n.data?.leadId) navigate(`/app/leads/${n.data.leadId}?tab=whatsapp`)
      else if (n.type === 'consultant_whatsapp' && n.data?.consultantLeadId)
        navigate(`/app/consultants/leads/${n.data.consultantLeadId}?tab=whatsapp`)
      else if (n.type === 'whatsapp_unknown') navigate('/app/admin/audit?tab=communications&action=whatsapp_unknown_reply')
      else if (n.data?.leadId) navigate(`/app/leads/${n.data.leadId}`)
      else if (n.data?.consultantLeadId) navigate(`/app/consultants/leads/${n.data.consultantLeadId}`)
      else if (n.data?.cpReportRunId) navigate('/app/consultants/reports?tab=history')
      else if (n.data?.cpCampaignId) navigate('/app/admin/messaging?tab=campaigns&for=partners')
      else if (n.data?.consultants) navigate('/app/consultants/leads')
      else if (n.data?.smart) navigate(`/app/leads?smart=${n.data.smart}`)
      else if (n.data?.templateId) navigate(`/app/admin/messaging/whatsapp/${n.data.templateId}`)
      else if (n.data?.url)
        authorizedDownload(n.data.url, 'leads-export.xlsx').catch(() => toast.error('This download link has expired'))
      else if (n.data?.errorFile)
        authorizedDownload(`/leads/import/errors/${n.data.errorFile}`, 'upload-errors.xlsx').catch(() =>
          toast.error('Error file not found')
        )
      else if (n.type === 'integration_error') navigate('/app/admin/integrations')
    },
    [navigate]
  )
}
