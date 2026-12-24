import { useState } from 'react'
import { Outlet } from 'react-router-dom'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { Header } from '../components/layout/Header'
import { AlertStrip } from '../components/layout/AlertStrip'
import { PunchReminder } from '../components/layout/PunchReminder'
import { PushNotifications } from '../components/layout/PushNotifications'
import { CallDock } from '../features/telephony/CallDock'
import { CallPopover } from '../features/telephony/CallPopover'
import { CrmPhone } from '../features/telephony/CrmPhone'
import { DialerPanel } from '../features/telephony/DialerPanel'
import { Sidebar } from '../components/layout/Sidebar'
import { useSessionSync } from '../features/auth/useSessionSync'

const COLLAPSE_KEY = 'crm.sidebar.collapsed'

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === '1'
  } catch {
    return false
  }
}

export default function AppLayout() {
  useSessionSync()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(readCollapsed)

  const toggleCollapsed = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1')
      } catch {
        // storage blocked — the choice just isn't remembered
      }
      return !c
    })

  return (
    <div className="flex h-screen overflow-hidden bg-white">
      <PushNotifications />
      <CallPopover />
      <DialerPanel />
      <CallDock />
      <CrmPhone />
      <Sidebar
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
        collapsed={collapsed}
        onToggleCollapsed={toggleCollapsed}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header onOpenMenu={() => setMobileOpen(true)} />
        <PunchReminder />
        <AlertStrip />
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1600px] p-4 sm:p-6">
            <ErrorBoundary>
              <Outlet />
            </ErrorBoundary>
          </div>
        </main>
      </div>
    </div>
  )
}
