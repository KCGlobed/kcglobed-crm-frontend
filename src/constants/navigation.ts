import {
  BarChart3,
  ChartPie,
  CalendarCheck,
  CalendarClock,
  ClipboardList,
  Clock3,
  Handshake,
  Layers,
  MessageSquareText,
  LayoutDashboard,
  LifeBuoy,
  Settings2,
  ShieldCheck,
  Shuffle,
  Target,
  UserCog,
  Users,
  Workflow,
} from 'lucide-react'
import type { ActionKey, ModuleKey } from '../types/models'
import { can } from './permissions'

export interface NavItem {
  label: string
  path: string
  module: ModuleKey
  /** permission action needed to see the item (default view) */
  action?: ActionKey
  /** a second permission that shows the item too (Communication: the student side, or Channel Partners) */
  or?: { module: ModuleKey; action?: ActionKey }
  superAdminOnly?: boolean
  icon: typeof LayoutDashboard
}

/** Whether a user sees a nav item: its own permission, or its `or` one. */
export function canSeeNavItem(user: Parameters<typeof can>[0], item: NavItem): boolean {
  return can(user, item.module, item.action) || (!!item.or && can(user, item.or.module, item.or.action))
}

export const NAV_SECTIONS: { title?: string; items: NavItem[] }[] = [
  {
    items: [
      { label: 'Dashboard', path: '/app/dashboard', module: 'dashboard', icon: LayoutDashboard },
      { label: 'Leads', path: '/app/leads', module: 'leads', icon: ClipboardList },
      { label: 'Follow-ups', path: '/app/tasks', module: 'tasks', icon: CalendarClock },
      { label: 'Target Manager', path: '/app/targets', module: 'targets', icon: Target },
      { label: 'Reports', path: '/app/reports', module: 'reports', icon: BarChart3 },
      // the mail that comes into the support mailboxes (replies and new mails), matched to the leads
      { label: 'Support', path: '/app/support', module: 'support', icon: LifeBuoy },
    ],
  },
  {
    // its own section: consultant leads, apart from the student modules above (only Channel Partners users see it)
    title: 'Channel Partners',
    items: [
      { label: 'Partner Leads', path: '/app/consultants/leads', module: 'consultants.leads', icon: Handshake },
      { label: 'Partner Follow-ups', path: '/app/consultants/follow-ups', module: 'consultants.follow_ups', icon: CalendarCheck },
      { label: 'Partner Targets', path: '/app/consultants/targets', module: 'consultants.targets', icon: Target },
      { label: 'Partner Reports', path: '/app/consultants/reports', module: 'consultants.reports', icon: BarChart3 },
      // also Default Pricing as one of its tabs: shown to those with Pricing Structure only, too
      { label: 'Lead Stages', path: '/app/consultants/stages', module: 'consultants.stages', or: { module: 'consultants.pricing' }, icon: Layers },
    ],
  },
  {
    title: 'Administration',
    items: [
      { label: 'Users & Access', path: '/app/admin/users', module: 'users', icon: UserCog },
      { label: 'Teams', path: '/app/admin/teams', module: 'teams', icon: Users },
      // also the Partnership Manager's (Channel Partners Communication "edit"): Bulk sends → Channel Partners
      { label: 'Communication', path: '/app/admin/messaging', module: 'communications', action: 'edit',
        or: { module: 'consultants.communication', action: 'edit' }, icon: MessageSquareText },
      // its own module: lead automations, workflows, team alerts; also the Partnership Manager's partner automations
      { label: 'Automation', path: '/app/admin/automation', module: 'automation',
        or: { module: 'consultants.communication', action: 'edit' }, icon: Workflow },
      { label: 'Round Robin', path: '/app/admin/round-robin', module: 'round_robin', icon: Shuffle },
      { label: 'Masters', path: '/app/admin/masters', module: 'masters', icon: Settings2 },
      { label: 'Activity Log', path: '/app/admin/audit', module: 'audit', icon: ShieldCheck },
      { label: 'Attendance', path: '/app/admin/attendance', module: 'attendance', icon: Clock3 },
    ],
  },
  {
    title: 'Analytics',
    items: [{ label: 'Sales & Counsellor', path: '/app/analytics', module: 'analytics', icon: ChartPie }],
  },
]
