import { useSearchParams } from 'react-router-dom'
import { useCurrentUser } from '../../../app/hooks'
import { PageHeader } from '../../../components/ui/misc'
import { can } from '../../../constants/permissions'
import { CpAutomationsPanel } from '../../consultants/CpCommunicationPanels'
import { AutomationsTab } from './AutomationsTab'

/**
 * The owner (2026-12-17): only the Workflows here (a workflow's Start picks Students, Partners or Counsellors). The
 * Student / Channel Partners switch is hidden, not deleted: true brings it back. A user who may only edit the
 * Channel Partners communication (no "automation" permission) still gets the partner automations, as before.
 */
const SHOW_AUDIENCE_SWITCH = false

type Audience = 'students' | 'partners'

const AUDIENCES: { key: Audience; label: string; hint: string }[] = [
  { key: 'students', label: 'Student Leads', hint: 'Messages that go out on their own, workflows per lead stage, and the alerts your team gets.' },
  {
    key: 'partners',
    label: 'Channel Partners',
    hint: 'Channel Partners: a template that goes out on its own when a partner lead reaches a stage — straight away or later. Partner leads only, never the student leads.',
  },
]

/**
 * Administration → Automation: its own module (permission "automation"), apart from Communication. The student
 * side holds the lead automations, the workflows and the team alerts; the Channel Partners side the partner
 * automations (for Communication "edit" on Channel Partners, as before). A user with both sees a Student / Partner
 * switch; the part lives in the URL (?for=partners).
 */
export default function AutomationPage() {
  const user = useCurrentUser()
  const students = can(user, 'automation', 'view')
  const partners = can(user, 'consultants.communication', 'edit')
  const [params, setParams] = useSearchParams()
  const audience: Audience =
    partners && ((SHOW_AUDIENCE_SWITCH && params.get('for') === 'partners') || !students) ? 'partners' : 'students'
  const setAudience = (a: Audience) => setParams(a === 'partners' ? { for: 'partners' } : {}, { replace: true })
  const current = AUDIENCES.find((a) => a.key === audience)
  return (
    <>
      <PageHeader
        title="Automation"
        description={
          audience === 'students' && !SHOW_AUDIENCE_SWITCH
            ? 'Workflows for student leads, Channel Partners and counsellors: what comes in, the checks, the waits and the messages.'
            : 'Automatic messages, stage workflows and team alerts.'
        }
      />
      {SHOW_AUDIENCE_SWITCH && students && partners && (
        <div role="tablist" aria-label="Leads" className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5" data-testid="automation-audience">
          {AUDIENCES.map((a) => (
            <button
              key={a.key}
              type="button"
              role="tab"
              aria-selected={audience === a.key}
              data-testid={`automation-for-${a.key}`}
              onClick={() => setAudience(a.key)}
              className={
                audience === a.key
                  ? 'rounded-md bg-white px-3 py-1.5 text-sm font-medium text-brand-700 shadow-sm'
                  : 'rounded-md px-3 py-1.5 text-sm font-medium text-slate-500 hover:text-slate-700'
              }
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
      {(SHOW_AUDIENCE_SWITCH || audience === 'partners') && <p className="mt-3 text-xs text-slate-500">{current?.hint}</p>}
      <div className="mt-3">{audience === 'partners' ? <CpAutomationsPanel /> : <AutomationsTab />}</div>
    </>
  )
}
