import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type NodeChange,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { ArrowLeft, Info, Plus, Save } from 'lucide-react'
import { toast } from 'sonner'
import { useCurrentUser } from '../../../app/hooks'
import { Button } from '../../../components/ui/Button'
import { EmptyState, Skeleton } from '../../../components/ui/feedback'
import { FormField, Input, Switch } from '../../../components/ui/fields'
import { can } from '../../../constants/permissions'
import { parseApiError } from '../../../lib/utils'
import { useFilterFieldsQuery } from '../../../services/leadsApi'
import { useMasterBootstrapQuery } from '../../../services/mastersApi'
import { useGetFlowQuery, useListMessageTemplatesQuery, useUpdateFlowMutation } from '../../../services/messagingApi'
import type { FlowBody, FlowChannel, FlowDoc, FlowNodeDoc, MessageTemplate } from '../../../types/models'
import { LeadFilterPanel } from '../../leads/LeadFilterPanel'
import { joinDelay, splitDelay } from './automationTime'
import { RunsList, StepCard, StepPanel } from './workflowParts'
import { WorkflowContext, type StepData, type StepNode } from './workflowShared'

const NODE_TYPES = { step: StepCard }
const EDGE_DEFAULTS = { type: 'smoothstep', markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 }, style: { strokeWidth: 2 } }
const BACK = '/app/admin/messaging?tab=automations'

const toStep = (n: FlowNodeDoc): StepNode => {
  const { amount, unit } = splitDelay(n.delayMinutes)
  return {
    id: n._id,
    type: 'step',
    position: n.position ?? { x: 0, y: 0 },
    data: {
      id: n._id,
      stage: n.stage?._id ?? '',
      subStage: n.subStage?._id ?? '',
      amount,
      unit,
      sms: { template: n.sms.template?._id ?? '', variables: n.sms.variables ?? [] },
      whatsapp: { template: n.whatsapp.template?._id ?? '', variables: n.whatsapp.variables ?? [] },
      email: { template: n.email.template?._id ?? '' },
      conditions: n.conditions ?? [],
      isActive: n.isActive,
      stats: n.stats,
    },
  }
}
const toEdges = (flow: FlowDoc): Edge[] => flow.edges.map((e) => ({ id: e._id, source: e.source, target: e.target, ...EDGE_DEFAULTS }))

/** Communication → Automation → Workflows → one workflow: /app/admin/messaging/workflows/<id> */
export default function WorkflowEditorPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { data, isLoading } = useGetFlowQuery(id, { skip: !id })
  if (isLoading) return <Skeleton className="h-[70vh] w-full" />
  if (!data) {
    return <EmptyState title="Workflow not found" action={<Button variant="outline" onClick={() => navigate(BACK)}>Back to automations</Button>} />
  }
  return (
    <ReactFlowProvider>
      <Editor key={data.data._id} flow={data.data} />
    </ReactFlowProvider>
  )
}

/**
 * The canvas: one card per step (stage + sub-stage, the wait, SMS / WhatsApp / email). Drag a card to move it,
 * drag from its right dot to another card's left dot to link them (the target then fires only for leads coming
 * from the source's stage), select a link or card and press Delete to remove it. Nothing is stored until Save.
 */
function Editor({ flow }: { flow: FlowDoc }) {
  const navigate = useNavigate()
  const user = useCurrentUser()
  const editable = can(user, 'automation', 'edit')
  const { screenToFlowPosition, fitView } = useReactFlow()
  const [update, { isLoading: saving }] = useUpdateFlowMutation()
  const { data: masters } = useMasterBootstrapQuery()
  const { data: meta } = useFilterFieldsQuery()
  const { data: sms } = useListMessageTemplatesQuery({ channel: 'sms', active: true, useFor: 'leads' })
  const { data: whatsapp } = useListMessageTemplatesQuery({ channel: 'whatsapp', active: true, useFor: 'leads' })
  const { data: email } = useListMessageTemplatesQuery({ channel: 'email', active: true, useFor: 'leads' })

  const [nodes, setNodes] = useState<StepNode[]>(() => flow.nodes.map(toStep))
  const [edges, setEdges] = useState<Edge[]>(() => toEdges(flow))
  const [name, setName] = useState(flow.name)
  const [description, setDescription] = useState(flow.description ?? '')
  const [active, setActive] = useState(flow.isActive)
  const [selected, setSelected] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [errors, setErrors] = useState<Record<string, Record<string, string>>>({})
  const [filtering, setFiltering] = useState(false)

  const stages = useMemo(() => (masters?.data.stages ?? []).filter((s) => s.isActive).sort((a, b) => a.order - b.order), [masters])
  const fields = useMemo(() => meta?.data.fields ?? [], [meta])
  const lookups = useMemo(() => {
    const map = (list?: MessageTemplate[]) => new Map((list ?? []).map((t) => [t._id, t]))
    return {
      stages: new Map((masters?.data.stages ?? []).map((s) => [s._id, s])),
      templates: { sms: map(sms?.data), whatsapp: map(whatsapp?.data), email: map(email?.data) } as Record<FlowChannel, Map<string, MessageTemplate>>,
      errors,
    }
  }, [masters, sms, whatsapp, email, errors])

  // leaving with unsaved changes: the browser asks first
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const touch = () => setDirty(true)
  const onNodesChange = useCallback((changes: NodeChange<StepNode>[]) => {
    setNodes((ns) => applyNodeChanges(changes, ns))
    if (changes.some((c) => c.type === 'position' || c.type === 'remove')) setDirty(true)
    const removed = changes.filter((c) => c.type === 'remove').map((c) => c.id)
    if (removed.length) setSelected((s) => (s && removed.includes(s) ? null : s))
  }, [])
  const onEdgesChange = useCallback((changes: EdgeChange[]) => {
    setEdges((es) => applyEdgeChanges(changes, es))
    if (changes.some((c) => c.type === 'remove')) setDirty(true)
  }, [])
  const onConnect = useCallback((c: Connection) => {
    if (c.source === c.target) return
    setEdges((es) => addEdge({ ...c, id: `link-${c.source}-${c.target}`, ...EDGE_DEFAULTS }, es))
    setDirty(true)
  }, [])

  const patchNode = (key: string, patch: Partial<StepData>) => {
    setNodes((ns) => ns.map((n) => (n.id === key ? { ...n, data: { ...n.data, ...patch } } : n)))
    setErrors((e) => (e[key] ? { ...e, [key]: {} } : e))
    touch()
  }

  const addStep = () => {
    const key = `new-${Date.now()}`
    const centre = screenToFlowPosition({ x: window.innerWidth / 2 - 200, y: window.innerHeight / 2 })
    const last = nodes[nodes.length - 1]
    const position = last ? { x: last.position.x + 320, y: last.position.y } : centre
    const step: StepNode = {
      id: key,
      type: 'step',
      position,
      selected: true,
      data: { stage: '', subStage: '', amount: 0, unit: 1, sms: { template: '', variables: [] }, whatsapp: { template: '', variables: [] }, email: { template: '' }, conditions: [], isActive: true },
    }
    setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), step])
    setSelected(key)
    touch()
    // bring the new card into view
    setTimeout(() => fitView({ padding: 0.3, maxZoom: 1, duration: 300 }), 50)
  }

  const deleteStep = (key: string) => {
    setNodes((ns) => ns.filter((n) => n.id !== key))
    setEdges((es) => es.filter((e) => e.source !== key && e.target !== key))
    setSelected(null)
    touch()
  }

  const body = (isActive: boolean): FlowBody => ({
    name: name.trim(),
    description: description.trim() || null,
    isActive,
    nodes: nodes.map((n) => ({
      ...(n.data.id ? { _id: n.data.id } : {}),
      key: n.id,
      stage: n.data.stage,
      subStage: n.data.subStage || null,
      delayMinutes: joinDelay(n.data.amount, n.data.unit),
      sms: { template: n.data.sms.template || null, variables: n.data.sms.variables },
      whatsapp: { template: n.data.whatsapp.template || null, variables: n.data.whatsapp.variables },
      email: { template: n.data.email.template || null },
      conditions: n.data.conditions,
      isActive: n.data.isActive,
      position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
    })),
    edges: edges.map((e) => ({ source: e.source, target: e.target })),
  })

  const save = async (isActive = active) => {
    const order = nodes.map((n) => n.id)
    const selectedIndex = selected ? order.indexOf(selected) : -1
    try {
      const res = await update({ id: flow._id, body: body(isActive) }).unwrap()
      const saved = res.data
      setNodes(saved.nodes.map(toStep).map((n, i) => ({ ...n, selected: i === selectedIndex })))
      setEdges(toEdges(saved))
      setActive(saved.isActive)
      setSelected(selectedIndex >= 0 ? (saved.nodes[selectedIndex]?._id ?? null) : null)
      setErrors({})
      setDirty(false)
      toast.success(isActive !== flow.isActive && isActive !== active ? (isActive ? 'Workflow saved and switched on' : 'Workflow saved and switched off') : 'Workflow saved')
    } catch (err) {
      const parsed = parseApiError(err)
      // "nodes.2.sms.variables.0" → the step's key → { "sms.variables.0": … }
      const perStep: Record<string, Record<string, string>> = {}
      const other: string[] = []
      Object.entries(parsed.errors).forEach(([k, v]) => {
        const m = /^nodes\.(\d+)\.?(.*)$/.exec(k)
        const key = m ? order[Number(m[1])] : undefined
        if (key) perStep[key] = { ...perStep[key], [m![2] || 'step']: v }
        else other.push(k === 'name' ? `Name: ${v}` : v)
      })
      setErrors(perStep)
      const first = Object.keys(perStep)[0]
      if (first && !selected) setSelected(first)
      const count = Object.keys(perStep).length
      toast.error(count ? `${count} step${count === 1 ? ' needs' : 's need'} attention — ${Object.values(perStep[first])[0]}` : other[0] ?? parsed.message)
    }
  }

  const toggleActive = (next: boolean) => {
    if (!editable) return
    void save(next)
  }

  const goBack = () => {
    if (dirty && !window.confirm('Leave without saving? Your changes to this workflow will be lost.')) return
    navigate(BACK)
  }

  const current = nodes.find((n) => n.id === selected)
  const stageName = (key: string) => {
    const n = nodes.find((x) => x.id === key)
    const stage = n ? lookups.stages.get(n.data.stage) : undefined
    const sub = stage?.subStages?.find((s) => s._id === n?.data.subStage)
    return stage ? `${stage.name}${sub ? ` / ${sub.name}` : ''}` : 'A step without a stage'
  }
  const parents = current ? edges.filter((e) => e.target === current.id).map((e) => ({ edgeId: e.id, label: stageName(e.source) })) : []

  return (
    <WorkflowContext.Provider value={lookups}>
      <div className="flex h-[calc(100vh-8rem)] min-h-[32rem] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {/* top bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
          <Button variant="ghost" size="sm" onClick={goBack}>
            <ArrowLeft className="h-3.5 w-3.5" /> Automations
          </Button>
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              touch()
            }}
            disabled={!editable}
            maxLength={150}
            aria-label="Workflow name"
            className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 py-1 text-base font-semibold text-slate-800 hover:border-slate-200 focus:border-brand-400 focus:outline-none sm:max-w-sm"
          />
          {dirty && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-700">Unsaved changes</span>}
          <div className="ml-auto flex items-center gap-3">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
              <Switch checked={active} onChange={toggleActive} loading={saving} disabled={!editable} label={active ? 'Workflow on' : 'Workflow off'} />
              {active ? 'On' : 'Off'}
            </label>
            {editable && (
              <>
                <Button size="sm" variant="outline" onClick={addStep}>
                  <Plus className="h-3.5 w-3.5" /> Add step
                </Button>
                <Button size="sm" onClick={() => save()} loading={saving} disabled={!dirty && !Object.keys(errors).length}>
                  <Save className="h-3.5 w-3.5" /> Save
                </Button>
              </>
            )}
          </div>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* canvas */}
          <div className="relative min-w-0 flex-1 bg-slate-50">
            <ReactFlow<StepNode, Edge>
              nodes={nodes}
              edges={edges}
              nodeTypes={NODE_TYPES}
              onNodesChange={editable ? onNodesChange : undefined}
              onEdgesChange={editable ? onEdgesChange : undefined}
              onConnect={editable ? onConnect : undefined}
              onNodeClick={(_, n) => setSelected(n.id)}
              onPaneClick={() => setSelected(null)}
              nodesDraggable={editable}
              nodesConnectable={editable}
              deleteKeyCode={editable ? ['Backspace', 'Delete'] : null}
              isValidConnection={(c) => c.source !== c.target}
              fitView
              fitViewOptions={{ maxZoom: 1, padding: 0.3 }}
              minZoom={0.2}
              proOptions={{ hideAttribution: true }}
            >
              <Background gap={20} />
              <Controls showInteractive={false} />
            </ReactFlow>
            {nodes.length === 0 && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                <div className="pointer-events-auto max-w-sm rounded-xl border border-slate-200 bg-white p-5 text-center shadow-sm">
                  <p className="text-sm font-semibold text-slate-800">Add the first step</p>
                  <p className="mt-1 text-xs text-slate-500">A step is a lead stage. When a counsellor moves a lead into it, the step sends its SMS, WhatsApp and email.</p>
                  {editable && (
                    <Button size="sm" className="mt-3" onClick={addStep}>
                      <Plus className="h-3.5 w-3.5" /> Add step
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* side panel: the selected step, or the workflow and its latest leads */}
          <aside className="hidden w-[24rem] shrink-0 border-l border-slate-200 bg-white md:block">
            {current ? (
              <StepPanel
                key={current.id}
                node={current}
                stages={stages}
                fields={fields}
                parents={parents}
                errors={errors[current.id] ?? {}}
                editable={editable}
                onChange={(patch) => patchNode(current.id, patch)}
                onDelete={() => deleteStep(current.id)}
                onUnlink={(edgeId) => {
                  setEdges((es) => es.filter((e) => e.id !== edgeId))
                  touch()
                }}
                onClose={() => setSelected(null)}
                onEditConditions={() => setFiltering(true)}
                flowId={flow._id}
              />
            ) : (
              <div className="flex h-full flex-col">
                <div className="space-y-4 border-b border-slate-200 px-4 py-4">
                  <FormField label="Description" hint="Optional — what this workflow is for">
                    <Input
                      value={description}
                      maxLength={500}
                      disabled={!editable}
                      onChange={(e) => {
                        setDescription(e.target.value)
                        touch()
                      }}
                    />
                  </FormField>
                  <div className="flex gap-2 rounded-lg bg-brand-50/60 p-3 text-xs leading-5 text-slate-600">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                    <div className="space-y-1">
                      <p>Each step is a stage (and optionally one sub-stage). When a lead enters it, the step sends its messages after the wait you set.</p>
                      <p>Link two steps to fire the second only for leads coming from the first step's stage.</p>
                      <p>A step reaches a lead at most once a day. Opted-out channels and leads that leave the stage before the wait is over are skipped.</p>
                    </div>
                  </div>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Recent leads</p>
                  <RunsList flowId={flow._id} />
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
      {filtering && current && (
        <LeadFilterPanel
          open
          title="Only some leads"
          onClose={() => setFiltering(false)}
          fields={fields}
          value={current.data.conditions}
          onApply={(next) => patchNode(current.id, { conditions: next })}
        />
      )}
    </WorkflowContext.Provider>
  )
}
