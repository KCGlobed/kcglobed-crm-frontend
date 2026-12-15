import { createContext } from 'react'
import type { Node } from '@xyflow/react'
import { Mail, MessageCircle, MessageSquareText, type LucideIcon } from 'lucide-react'
import type { FilterCondition, FlowChannel, FlowNodeStats, MessageTemplate, Stage } from '../../../types/models'

/** Communication → Automation → Workflows: what the list, the canvas page and its parts share. */
export const workflowPath = (id: string) => `/app/admin/messaging/workflows/${id}`

/** A step on the canvas, as the editor keeps it until Save */
export type StepData = {
  /** the server id once saved */
  id?: string
  stage: string
  subStage: string
  amount: number
  unit: number
  sms: { template: string; variables: string[] }
  whatsapp: { template: string; variables: string[] }
  email: { template: string }
  conditions: FilterCondition[]
  isActive: boolean
  stats?: FlowNodeStats | null
}
export type StepNode = Node<StepData, 'step'>

export const CHANNEL_LOOK: Record<FlowChannel, { label: string; icon: LucideIcon; tint: string }> = {
  sms: { label: 'SMS', icon: MessageSquareText, tint: 'text-brand-600' },
  whatsapp: { label: 'WhatsApp', icon: MessageCircle, tint: 'text-emerald-600' },
  email: { label: 'Email', icon: Mail, tint: 'text-pink-600' },
}
export const FLOW_CHANNELS: FlowChannel[] = ['sms', 'whatsapp', 'email']

/** "10 min", "2 h", "1 day" */
export function delayLabel(minutes: number): string {
  if (minutes > 0 && minutes % 1440 === 0) return `${minutes / 1440} day${minutes === 1440 ? '' : 's'}`
  if (minutes > 0 && minutes % 60 === 0) return `${minutes / 60} h`
  return `${minutes} min`
}

/** What the canvas cards need besides their own data */
export interface WorkflowLookups {
  stages: Map<string, Stage>
  templates: Record<FlowChannel, Map<string, MessageTemplate>>
  /** server errors per step key, field keys relative to the step ("sms.variables.0", "stage" …) */
  errors: Record<string, Record<string, string>>
}
export const WorkflowContext = createContext<WorkflowLookups>({
  stages: new Map(),
  templates: { sms: new Map(), whatsapp: new Map(), email: new Map() },
  errors: {},
})
