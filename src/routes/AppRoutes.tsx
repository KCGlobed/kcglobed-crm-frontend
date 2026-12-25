import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { RequireAuth, RequirePermission } from './guards'
import AppLayout from '../layouts/AppLayout'
import { Spinner } from '../components/ui/feedback'
import { useCurrentUser } from '../app/hooks'
import { NAV_SECTIONS, canSeeNavItem } from '../constants/navigation'

const LoginPage = lazy(() => import('../pages/auth/LoginPage'))
const ForgotPasswordPage = lazy(() => import('../pages/auth/ForgotPasswordPage'))
const ResetPasswordPage = lazy(() => import('../pages/auth/ResetPasswordPage'))
const SetPasswordPage = lazy(() => import('../pages/auth/SetPasswordPage'))
const MessagingPage = lazy(() => import('../pages/admin/messaging/MessagingPage'))
const EmailDesignerPage = lazy(() => import('../pages/admin/messaging/EmailDesignerPage'))
const WhatsAppTemplateBuilder = lazy(() => import('../pages/admin/messaging/WhatsAppTemplateBuilder'))
const AutomationPage = lazy(() => import('../pages/admin/automation/AutomationPage'))
const WorkflowEditorPage = lazy(() => import('../pages/admin/automation/WorkflowEditorPage'))
const RoundRobinPage = lazy(() => import('../pages/admin/RoundRobinPage'))
const DashboardPage = lazy(() => import('../pages/dashboard/DashboardPage'))
const LeadsListPage = lazy(() => import('../pages/leads/LeadsListPage'))
const LeadDetailPage = lazy(() => import('../pages/leads/LeadDetailPage'))
const BulkUploadPage = lazy(() => import('../pages/leads/BulkUploadPage'))
const TasksPage = lazy(() => import('../pages/tasks/TasksPage'))
const CallsPage = lazy(() => import('../pages/calls/CallsPage'))
const TargetsPage = lazy(() => import('../pages/targets/TargetsPage'))
const ReportsPage = lazy(() => import('../pages/reports/ReportsPage'))
const SupportPage = lazy(() => import('../pages/support/SupportPage'))
const AnalyticsPage = lazy(() => import('../pages/analytics/AnalyticsPage'))
const UsersPage = lazy(() => import('../pages/admin/users/UsersPage'))
const TeamsPage = lazy(() => import('../pages/admin/teams/TeamsPage'))
const TeamDetailPage = lazy(() => import('../pages/admin/teams/TeamDetailPage'))
const MastersPage = lazy(() => import('../pages/admin/MastersPage'))
const AuditLogPage = lazy(() => import('../pages/admin/AuditLogPage'))
const AttendancePage = lazy(() => import('../pages/admin/AttendancePage'))
const ProfilePage = lazy(() => import('../pages/ProfilePage'))
const NotificationsPage = lazy(() => import('../pages/NotificationsPage'))
const CpLeadsPage = lazy(() => import('../pages/consultants/CpLeadsPage'))
const CpImportPage = lazy(() => import('../pages/consultants/CpImportPage'))
const CpLeadDetailPage = lazy(() => import('../pages/consultants/CpLeadDetailPage'))
const CpFollowUpsPage = lazy(() => import('../pages/consultants/CpFollowUpsPage'))
const CpStagesPage = lazy(() => import('../pages/consultants/CpStagesPage'))
const CpTargetsPage = lazy(() => import('../pages/consultants/CpTargetsPage'))
const CpReportsPage = lazy(() => import('../pages/consultants/CpReportsPage'))

function PageLoader() {
  return (
    <div className="flex h-64 items-center justify-center">
      <Spinner className="h-7 w-7" />
    </div>
  )
}

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PageLoader />}>{children}</Suspense>
}

/** Sends users to the first module they can actually open. */
function HomeRedirect() {
  const user = useCurrentUser()
  const first = NAV_SECTIONS.flatMap((s) => s.items).find((i) => canSeeNavItem(user, i))
  return <Navigate to={first?.path ?? '/app/profile'} replace />
}

function Forbidden() {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-24 text-center">
      <p className="text-4xl font-bold text-slate-300">403</p>
      <p className="text-sm font-medium text-slate-700">You don't have access to this page</p>
      <p className="text-xs text-slate-500">Ask your administrator to grant the module in your permissions.</p>
    </div>
  )
}

function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-24 text-center">
      <p className="text-4xl font-bold text-slate-300">404</p>
      <p className="text-sm font-medium text-slate-700">Page not found</p>
    </div>
  )
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Lazy><LoginPage /></Lazy>} />
      <Route path="/forgot-password" element={<Lazy><ForgotPasswordPage /></Lazy>} />
      <Route path="/reset-password" element={<Lazy><ResetPasswordPage /></Lazy>} />
      <Route path="/set-password" element={<RequireAuth><Lazy><SetPasswordPage /></Lazy></RequireAuth>} />

      <Route
        path="/app"
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route index element={<HomeRedirect />} />
        <Route path="dashboard" element={<RequirePermission module="dashboard"><Lazy><DashboardPage /></Lazy></RequirePermission>} />
        <Route path="leads" element={<RequirePermission module="leads"><Lazy><LeadsListPage /></Lazy></RequirePermission>} />
        <Route path="leads/import" element={<RequirePermission module="leads" action="import"><Lazy><BulkUploadPage /></Lazy></RequirePermission>} />
        <Route path="leads/:id" element={<RequirePermission module="leads"><Lazy><LeadDetailPage /></Lazy></RequirePermission>} />
        <Route path="calls" element={<RequirePermission module="leads"><Lazy><CallsPage /></Lazy></RequirePermission>} />
        <Route path="tasks" element={<RequirePermission module="tasks"><Lazy><TasksPage /></Lazy></RequirePermission>} />
        <Route path="targets" element={<RequirePermission module="targets"><Lazy><TargetsPage /></Lazy></RequirePermission>} />
        <Route path="reports" element={<RequirePermission module="reports"><Lazy><ReportsPage /></Lazy></RequirePermission>} />
        <Route path="support" element={<RequirePermission module="support"><Lazy><SupportPage /></Lazy></RequirePermission>} />
        <Route path="analytics" element={<RequirePermission module="analytics"><Lazy><AnalyticsPage /></Lazy></RequirePermission>} />
        <Route path="admin/users" element={<RequirePermission module="users"><Lazy><UsersPage /></Lazy></RequirePermission>} />
        <Route path="admin/teams" element={<RequirePermission module="teams"><Lazy><TeamsPage /></Lazy></RequirePermission>} />
        <Route path="admin/teams/:id" element={<RequirePermission module="teams"><Lazy><TeamDetailPage /></Lazy></RequirePermission>} />
        <Route path="admin/masters" element={<RequirePermission module="masters"><Lazy><MastersPage /></Lazy></RequirePermission>} />
        <Route path="admin/messaging" element={<RequirePermission module="communications" action="edit" or={{ module: 'consultants.communication', action: 'edit' }}><Lazy><MessagingPage /></Lazy></RequirePermission>} />
        <Route path="admin/messaging/email/:id" element={<RequirePermission module="communications" action="edit"><Lazy><EmailDesignerPage /></Lazy></RequirePermission>} />
        <Route path="admin/messaging/whatsapp/:id" element={<RequirePermission module="communications" action="edit"><Lazy><WhatsAppTemplateBuilder /></Lazy></RequirePermission>} />
        <Route path="admin/automation" element={<RequirePermission module="automation" action="view" or={{ module: 'consultants.communication', action: 'edit' }}><Lazy><AutomationPage /></Lazy></RequirePermission>} />
        <Route path="admin/automation/workflows/:id" element={<RequirePermission module="automation" action="view"><Lazy><WorkflowEditorPage /></Lazy></RequirePermission>} />
        <Route path="admin/round-robin" element={<RequirePermission module="round_robin"><Lazy><RoundRobinPage /></Lazy></RequirePermission>} />
        <Route path="admin/audit" element={<RequirePermission module="audit"><Lazy><AuditLogPage /></Lazy></RequirePermission>} />
        <Route path="admin/attendance" element={<RequirePermission module="attendance"><Lazy><AttendancePage /></Lazy></RequirePermission>} />
        <Route path="consultants/leads" element={<RequirePermission module="consultants.leads"><Lazy><CpLeadsPage /></Lazy></RequirePermission>} />
        <Route path="consultants/leads/import" element={<RequirePermission module="consultants.leads" action="import"><Lazy><CpImportPage /></Lazy></RequirePermission>} />
        <Route path="consultants/leads/:id" element={<RequirePermission module="consultants.leads"><Lazy><CpLeadDetailPage /></Lazy></RequirePermission>} />
        <Route path="consultants/follow-ups" element={<RequirePermission module="consultants.follow_ups"><Lazy><CpFollowUpsPage /></Lazy></RequirePermission>} />
        <Route path="consultants/stages" element={<RequirePermission module="consultants.stages" or={{ module: 'consultants.pricing' }}><Lazy><CpStagesPage /></Lazy></RequirePermission>} />
        <Route path="consultants/targets" element={<RequirePermission module="consultants.targets"><Lazy><CpTargetsPage /></Lazy></RequirePermission>} />
        {/* Default Pricing is now a tab of Lead Stages */}
        <Route path="consultants/pricing" element={<Navigate to="/app/consultants/stages?tab=pricing" replace />} />
        <Route path="consultants/reports" element={<RequirePermission module="consultants.reports"><Lazy><CpReportsPage /></Lazy></RequirePermission>} />
        {/* the Partner Communication page moved into Communication (Bulk sends / Automation → Channel Partners): old links land there */}
        <Route path="consultants/communication" element={<Navigate to="/app/admin/messaging?tab=campaigns&for=partners" replace />} />
        <Route path="profile" element={<Lazy><ProfilePage /></Lazy>} />
        <Route path="notifications" element={<Lazy><NotificationsPage /></Lazy>} />
        <Route path="forbidden" element={<Forbidden />} />
        <Route path="*" element={<NotFound />} />
      </Route>

      <Route path="/" element={<Navigate to="/app" replace />} />
      <Route path="*" element={<Navigate to="/app" replace />} />
    </Routes>
  )
}
