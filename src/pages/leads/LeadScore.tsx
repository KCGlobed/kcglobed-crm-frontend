import { useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Modal } from '../../components/ui/Modal'
import { ProgressRing } from '../../components/ui/ProgressRing'
import type { BadgeTone } from '../../lib/status'
import { cn } from '../../lib/utils'
import type { Lead, ScoreBand, ScoreBlock, ScoreBreakdown } from '../../types/models'

const BAND_TONE: Record<ScoreBand, BadgeTone> = {
  Won: 'green',
  Hot: 'green',
  Warm: 'amber',
  Cold: 'cyan',
  Nurture: 'blue',
  Dead: 'slate',
}

/** What each band asks of the counsellor ("CRM Lead Score Logic" → Score bands) */
const BAND_ACTION: Record<ScoreBand, string> = {
  Won: 'Enrolled. Hand over to onboarding',
  Hot: 'Call the same day, push for the next sub stage',
  Warm: 'Follow up within 2 days, fix the weakest block',
  Cold: 'Nurture by WhatsApp and email, call weekly',
  Nurture: 'Future batch: nurture until the next intake',
  Dead: 'No calls. Kept for reports only',
}

/** Hidden from the UI for now (code kept): set to true to show again */
const SHOW_SCORE_SPLIT: boolean = false // Stage / Discussion / Calls / Profile bars + the "Dead: ..." rule line
const SHOW_SCORE_BAND: boolean = false // Hot / Warm / Cold / ... badge under the ring

const BLOCKS: { key: 'a' | 'b' | 'c' | 'd'; label: string; name: string }[] = [
  { key: 'a', label: 'Stage', name: 'Lead Stage and Sub Stage' },
  { key: 'b', label: 'Discussion', name: 'Counsellor Discussion' },
  { key: 'c', label: 'Calls', name: 'Call Response' },
  { key: 'd', label: 'Profile', name: 'Student Profile' },
]

const PART_LABELS: Record<string, string> = {
  intent: 'Intent',
  decision: 'Decision power',
  fee: 'Fee capacity',
  career: 'Career fit',
  completeness: 'Completeness',
  firstCall: 'First call response',
  recent: 'Recent response (last 7 days)',
  talkTime: 'Talk time',
  reachedOut: 'Candidate reached out (last 7 days)',
  graduation: 'Graduation',
  ugMarks: 'Graduation marks',
  class12: 'Class 12th marks',
  medium: 'English medium',
  higher: 'Higher qualification',
  documents: 'Documents',
}

function blockTitle(name: string, block: ScoreBlock, split: ScoreBreakdown, key: string): string {
  const lines = [`${name}: ${block.points} of ${block.max}`]
  if (key === 'a') {
    const where = [split.a.stage, split.a.subStage].filter(Boolean).join(' › ')
    if (where) lines.push(where)
  }
  for (const [part, value] of Object.entries(block.parts ?? {})) lines.push(`${PART_LABELS[part] ?? part}: ${value.points} / ${value.max}`)
  return lines.join('\n')
}

/** The stage rule that replaced or capped the plain sum, in one line */
function ruleNote(split: ScoreBreakdown, sum: number): string | null {
  if (split.rule === 'won') return 'Won: enrolled, score 100%'
  if (split.rule === 'dead') return 'Dead: this stage scores 0%'
  if (split.rule === 'cap' && split.cap != null) return sum > split.cap ? `${sum} capped at ${split.cap}% for this stage` : `Capped at ${split.cap}% for this stage`
  return null
}

const percent = (points: number, max: number) => (max ? Math.round((points / max) * 100) : 0)

/** Bar and figure colour by how much of the maximum was earned */
function strength(pct: number): { bar: string; text: string } {
  if (pct >= 70) return { bar: 'bg-emerald-500', text: 'text-emerald-700' }
  if (pct >= 40) return { bar: 'bg-gold-400', text: 'text-amber-700' }
  return { bar: 'bg-slate-400', text: 'text-slate-600' }
}

function Bar({ pct, className }: { pct: number; className?: string }) {
  return (
    <span className={cn('block overflow-hidden rounded-full bg-slate-100', className)}>
      <span className={cn('block h-full rounded-full transition-[width] duration-500', strength(pct).bar)} style={{ width: `${pct}%` }} />
    </span>
  )
}

/** Opened from the ring: the total and the four blocks, each as a progress bar with its % */
function ScoreDetails({ split, score, note, band }: { split: ScoreBreakdown; score: number; note: string | null; band?: ScoreBand }) {
  return (
    <div className="space-y-4" data-testid="lead-score-details">
      <div className="flex flex-col items-center gap-1">
        <ProgressRing value={score} tone="brand" size={96} stroke={8}>
          <span className="text-2xl font-bold tabular-nums text-slate-800">{score}%</span>
        </ProgressRing>
        {band && (
          <span data-testid="lead-score-details-band">
            <Badge tone={BAND_TONE[band]}>{band}</Badge>
          </span>
        )}
        {note && (
          <p className="text-xs text-slate-500" data-testid="lead-score-details-rule">
            {note}
          </p>
        )}
      </div>
      <ul className="space-y-3">
        {BLOCKS.map(({ key, name }) => {
          const block = split[key]
          const pct = percent(block.points, block.max)
          return (
            <li key={key} data-testid={`lead-score-details-${key}`}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-slate-700">{name}</span>
                <span className={cn('shrink-0 font-semibold tabular-nums', strength(pct).text)}>{pct}%</span>
              </div>
              <Bar pct={pct} className="mt-1.5 h-2" />
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/**
 * Lead Score at the lead page's right corner: the stored score in the ring, its band, and the
 * A / B / C / D split so the counsellor sees which block is weak. An older backend (or a role the
 * score is masked for) sends no split — then only the ring shows, as before.
 */
export function LeadScore({ lead }: { lead: Lead }) {
  const split = lead.scoreBreakdown
  const band = lead.scoreBand
  const score = typeof lead.score === 'number' ? lead.score : 0
  const sum = split ? BLOCKS.reduce((n, b) => n + split[b.key].points, 0) : 0
  const note = split ? ruleNote(split, sum) : null
  const [open, setOpen] = useState(false)
  const ring = (
    <ProgressRing
      value={score}
      tone="brand"
      label="Lead Score"
      testId="lead-score-ring"
      title={
        split
          ? BLOCKS.map(({ key, label }) => `${label} ${split[key].points}/${split[key].max}`).join(' + ') + (note ? `\n${note}` : '') + '\nClick for the full breakdown'
          : undefined
      }
    >
      <span className="text-lg font-bold tabular-nums text-slate-800">{lead.score ?? 0}</span>
    </ProgressRing>
  )
  return (
    <div className="flex items-center gap-4" data-testid="lead-scores">
      {SHOW_SCORE_SPLIT && split && (
        <div className="w-44 space-y-1" data-testid="lead-score-split">
          {BLOCKS.map(({ key, label, name }) => {
            const block = split[key]
            const pct = block.max ? Math.round((block.points / block.max) * 100) : 0
            return (
              <div key={key} className="flex items-center gap-2 text-[11px]" title={blockTitle(name, block, split, key)} data-testid={`lead-score-block-${key}`}>
                <span className="w-16 shrink-0 text-slate-500">{label}</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-brand-100">
                  <span className="block h-full rounded-full bg-brand-600 transition-[width] duration-500" style={{ width: `${pct}%` }} />
                </span>
                <span className="w-10 shrink-0 text-right tabular-nums text-slate-700">
                  {block.points}/{block.max}
                </span>
              </div>
            )
          })}
          {note && (
            <p className="text-[10px] leading-tight text-slate-500" data-testid="lead-score-rule">
              {note}
            </p>
          )}
        </div>
      )}
      <div className="flex flex-col items-center gap-1">
        {split ? (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Lead Score: see the full breakdown"
            className="cursor-pointer rounded-lg p-1 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            data-testid="lead-score-open"
          >
            {ring}
          </button>
        ) : (
          ring
        )}
        {SHOW_SCORE_BAND && band && (
          <span title={BAND_ACTION[band]} data-testid="lead-score-band">
            <Badge tone={BAND_TONE[band]}>{band}</Badge>
          </span>
        )}
      </div>
      {split && (
        <Modal open={open} onClose={() => setOpen(false)} title="Lead Score" size="sm">
          <ScoreDetails split={split} score={score} note={note} band={band} />
        </Modal>
      )}
    </div>
  )
}
