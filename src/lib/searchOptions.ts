/** One choice of a SearchSelect */
export interface SearchOption {
  value: string
  label: string
  /** listed under this heading; also matched by the search */
  group?: string
  /** a second, smaller line under the label; also matched by the search */
  hint?: string
}

/** "  Pre Scr " → "pre scr": case, extra spaces and accents don't matter */
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

/**
 * The options a search keeps, in their order: every word typed must appear in the label, group or hint
 * ("slot book" finds "Prescreening Slot Booked"). A blank search keeps them all.
 */
export function filterOptions<T extends SearchOption>(options: T[], search: string): T[] {
  const words = fold(search).split(' ').filter(Boolean)
  if (!words.length) return options
  return options.filter((o) => {
    const text = fold(`${o.label} ${o.group ?? ''} ${o.hint ?? ''}`)
    return words.every((w) => text.includes(w))
  })
}
