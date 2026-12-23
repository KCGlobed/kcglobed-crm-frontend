import { Bell, BellOff, Mail, MailX, MessageSquareOff, MessageSquareText, Smartphone, type LucideIcon } from 'lucide-react'
import type { MyAlerts } from '../types/models'

/**
 * The four alert channels a user can switch off (Users & Access form, a Super Admin's profile menu). Checked when an
 * alert fires: an off channel gets nothing, then or later; all four off = no alert at all.
 */
export const ALERT_CHANNELS: { key: keyof MyAlerts; label: string; on: LucideIcon; off: LucideIcon }[] = [
  { key: 'email', label: 'Email', on: Mail, off: MailX },
  { key: 'sms', label: 'SMS', on: MessageSquareText, off: MessageSquareOff },
  { key: 'push', label: 'Push', on: Smartphone, off: Smartphone },
  { key: 'bell', label: 'Bell', on: Bell, off: BellOff },
]
