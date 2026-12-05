import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Checkbox, Input, Select, Textarea } from '../../components/ui/fields'
import { SCORE_RULE_OPTIONS } from '../../lib/leadScore'
import type { ScoreRule, SubStage } from '../../types/models'

export type SubStageDraft = Partial<Pick<SubStage, '_id'>> &
  Pick<SubStage, 'name' | 'counsellorAction' | 'isActive'> &
  Partial<Pick<SubStage, 'scorePoints' | 'scoreRule' | 'scoreCap'>>

/**
 * Sub-stages of a lead stage with the counsellor action for each (Lead Stages sheet).
 * Saved sub-stages keep their _id — leads point at it — so they are deactivated, not removed.
 */
export function SubStagesEditor({
  value,
  onChange,
  errors,
  onDeactivate,
}: {
  value: SubStageDraft[]
  onChange: (next: SubStageDraft[]) => void
  errors: Record<string, string>
  /**
   * Unticking Active on a saved sub-stage goes through this instead (the parent first
   * moves the sub-stage's leads elsewhere, then unticks it). Return false to untick right away.
   */
  onDeactivate?: (index: number) => boolean
}) {
  const update = (i: number, patch: Partial<SubStageDraft>) =>
    onChange(value.map((s, idx) => (idx === i ? { ...s, ...patch } : s)))
  const move = (i: number, by: -1 | 1) => {
    const next = [...value]
    const [item] = next.splice(i, 1)
    next.splice(i + by, 0, item)
    onChange(next)
  }

  return (
    <div className="space-y-2">
      {value.length === 0 && <p className="text-xs text-slate-400">No sub-stages. Leads in this stage need none.</p>}
      {value.map((s, i) => (
        <div key={s._id ?? `new-${i}`} className="rounded-lg border border-slate-200 p-2.5">
          <div className="flex items-center gap-2">
            <span className="w-5 text-right text-[11px] tabular-nums text-slate-400">{i + 1}</span>
            <Input
              value={s.name}
              placeholder="Sub-stage name"
              aria-invalid={!!errors[`subStages.${i}.name`]}
              onChange={(e) => update(i, { name: e.target.value })}
            />
            <label className="flex shrink-0 items-center gap-1 text-[11px] text-slate-600">
              <Checkbox
                checked={s.isActive}
                onChange={(e) => {
                  if (!e.target.checked && s._id && onDeactivate?.(i)) return
                  update(i, { isActive: e.target.checked })
                }}
              />{' '}
              Active
            </label>
            <Button type="button" variant="ghost" size="sm" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
              <ArrowUp className="h-3.5 w-3.5" />
            </Button>
            <Button type="button" variant="ghost" size="sm" aria-label="Move down" disabled={i === value.length - 1} onClick={() => move(i, 1)}>
              <ArrowDown className="h-3.5 w-3.5" />
            </Button>
            {!s._id && (
              <Button type="button" variant="ghost" size="sm" aria-label="Remove" className="text-red-600" onClick={() => onChange(value.filter((_, idx) => idx !== i))}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
          {errors[`subStages.${i}.name`] && <p className="ml-7 mt-1 text-[11px] text-red-600">{errors[`subStages.${i}.name`]}</p>}
          {/* Lead Score block A: this sub-stage's points out of 40 and the rule for the whole score */}
          <div className="ml-7 mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-600" data-testid={`sub-stage-score-${i}`}>
            <span className="font-medium">Lead Score</span>
            <label className="flex items-center gap-1">
              Points
              <Input
                type="number"
                min={0}
                max={40}
                className="h-7 w-16 text-xs"
                aria-label="Lead Score points (0 to 40)"
                aria-invalid={!!errors[`subStages.${i}.scorePoints`]}
                value={s.scorePoints ?? 0}
                onChange={(e) => update(i, { scorePoints: e.target.value === '' ? 0 : Number(e.target.value) })}
              />
              <span className="text-slate-400">/ 40</span>
            </label>
            <label className="flex items-center gap-1">
              Rule
              <Select
                className="h-7 w-52 py-0 text-xs"
                aria-label="Lead Score rule"
                value={s.scoreRule ?? 'score'}
                onChange={(e) => {
                  const scoreRule = e.target.value as ScoreRule
                  update(i, { scoreRule, scoreCap: scoreRule === 'cap' ? (s.scoreCap ?? 20) : null })
                }}
              >
                {SCORE_RULE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </label>
            {(s.scoreRule ?? 'score') === 'cap' && (
              <label className="flex items-center gap-1">
                Cap %
                <Input
                  type="number"
                  min={1}
                  max={100}
                  className="h-7 w-16 text-xs"
                  aria-label="Lead Score cap %"
                  aria-invalid={!!errors[`subStages.${i}.scoreCap`]}
                  value={s.scoreCap ?? ''}
                  onChange={(e) => update(i, { scoreCap: e.target.value === '' ? null : Number(e.target.value) })}
                />
              </label>
            )}
          </div>
          {(errors[`subStages.${i}.scorePoints`] || errors[`subStages.${i}.scoreCap`]) && (
            <p className="ml-7 mt-1 text-[11px] text-red-600">{errors[`subStages.${i}.scorePoints`] ?? errors[`subStages.${i}.scoreCap`]}</p>
          )}
          <Textarea
            rows={2}
            className="ml-7 mt-2 w-[calc(100%-1.75rem)] text-xs"
            placeholder="Counsellor action"
            value={s.counsellorAction ?? ''}
            onChange={(e) => update(i, { counsellorAction: e.target.value })}
          />
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onChange([...value, { name: '', counsellorAction: '', isActive: true, scorePoints: 0, scoreRule: 'score', scoreCap: null }])}
      >
        <Plus className="h-3.5 w-3.5" /> Add sub-stage
      </Button>
    </div>
  )
}
