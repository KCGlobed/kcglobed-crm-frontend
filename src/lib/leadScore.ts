import type { ScoreRule } from '../types/models'

/** Lead Score rule of a stage / sub-stage (Masters → Lead stages), as "CRM Lead Score Logic" names them */
export const SCORE_RULE_OPTIONS: { value: ScoreRule; label: string }[] = [
  { value: 'score', label: 'Score (A + B + C + D)' },
  { value: 'cap', label: 'Cap (never above the cap %)' },
  { value: 'dead', label: 'Dead (score 0%)' },
  { value: 'won', label: 'Won (score 100%)' },
]
