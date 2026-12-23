import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Info, Plus, Search } from 'lucide-react'
import { useCurrentUser } from '../../../app/hooks'
import { Button } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/fields'
import { SegmentedTabs, StatusFilterButtons } from '../../../components/ui/segmented'
import { can } from '../../../constants/permissions'
import { useListAutomationsQuery, useListFlowsQuery, useListStaffAlertsQuery } from '../../../services/messagingApi'
import { AutomationEditor } from '../messaging/AutomationEditor'
import { AUTOMATION_RULES } from '../messaging/automationText'
import { LeadAutomationsList } from '../messaging/LeadAutomationsList'
import type { StatusFilter } from '../messaging/notifications'
import { StaffAlertsSection } from '../messaging/StaffAlertsSection'
import { WorkflowsList } from './WorkflowsList'

type View = 'automations' | 'workflows' | 'alerts'
const VIEWS: View[] = ['automations', 'workflows', 'alerts']
/**
 * The owner (2026-12-17): Automation shows only the Workflows. The Lead automations and Team alerts views are hidden,
 * not deleted — set this to true to bring their tabs back. Hidden ones that are switched On still run on the server.
 */
const SHOW_OTHER_VIEWS = false

/**
 * Automation (its own module), student side, in three views: the lead automations (messages that go out on their own), the
 * workflows (node-based automations, one step per lead stage, each on its own canvas page) and the
 * team alerts (what the team gets before a follow-up, on an untouched lead, on a new assignment). One
 * toolbar: the view switch, then — for the automations — search, the On / Off filter and New. The view lives in
 * the URL (?view=workflows), so a refresh or the workflow page's Back opens the same one.
 */
export function AutomationsTab() {
  const user = useCurrentUser()
  const editable = can(user, 'automation', 'edit')
  const [params, setParams] = useSearchParams()
  const asked = params.get('view') as View | null
  const view: View = !SHOW_OTHER_VIEWS ? 'workflows' : asked && VIEWS.includes(asked) ? asked : 'automations'
  const setView = (next: View) => {
    const query = new URLSearchParams(params)
    if (next === 'automations') query.delete('view')
    else query.set('view', next)
    setParams(query, { replace: true })
  }
  const [creating, setCreating] = useState(false)
  const [addingAlert, setAddingAlert] = useState(false)
  const [creatingFlow, setCreatingFlow] = useState(false)
  const [status, setStatus] = useState<StatusFilter>('all')
  const [search, setSearch] = useState('')
  const { data: automations } = useListAutomationsQuery(undefined, { pollingInterval: 30000, skip: !SHOW_OTHER_VIEWS })
  const { data: alerts } = useListStaffAlertsQuery(undefined, { skip: !SHOW_OTHER_VIEWS })
  const { data: flows } = useListFlowsQuery()

  const rows = automations?.data ?? []
  const onCount = rows.filter((r) => r.isActive).length
  const views: { key: View; label: string; count?: number }[] = [
    { key: 'automations', label: 'Lead automations', count: automations?.data.length },
    { key: 'workflows', label: 'Workflows', count: flows?.data.length },
    { key: 'alerts', label: 'Team alerts', count: alerts?.data.items.length },
  ]
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {SHOW_OTHER_VIEWS && <SegmentedTabs tabs={views} active={view} onChange={(key) => setView(key as View)} />}
        {view === 'automations' && (
          <span className="text-slate-400" title={AUTOMATION_RULES} aria-label={AUTOMATION_RULES}>
            <Info className="h-4 w-4" />
          </span>
        )}
        {view === 'workflows' && editable && (flows?.data.length ?? 0) > 0 && (
          <Button size="sm" className="ml-auto" onClick={() => setCreatingFlow(true)}>
            <Plus className="h-3.5 w-3.5" /> New workflow
          </Button>
        )}
        {view === 'alerts' && editable && (
          <Button size="sm" className="ml-auto" onClick={() => setAddingAlert(true)}>
            <Plus className="h-3.5 w-3.5" /> Add alert
          </Button>
        )}
        {view === 'automations' && rows.length > 0 && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search" aria-label="Search automations" className="w-44 pl-8" />
            </div>
            <StatusFilterButtons value={status} onChange={setStatus} total={rows.length} on={onCount} />
            {editable && (
              <Button size="sm" onClick={() => setCreating(true)}>
                <Plus className="h-3.5 w-3.5" /> New automation
              </Button>
            )}
          </div>
        )}
      </div>
      {view === 'alerts' ? (
        <StaffAlertsSection adding={addingAlert} onAddClose={() => setAddingAlert(false)} />
      ) : view === 'workflows' ? (
        <WorkflowsList editable={editable} creating={creatingFlow} onCreateClose={() => setCreatingFlow(false)} onNew={() => setCreatingFlow(true)} />
      ) : (
        <LeadAutomationsList editable={editable} status={status} search={search} onNew={() => setCreating(true)} />
      )}
      {creating && <AutomationEditor onClose={() => setCreating(false)} />}
    </>
  )
}
