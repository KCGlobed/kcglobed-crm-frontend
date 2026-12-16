import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Search } from 'lucide-react'
import { cn } from '../../lib/utils'
import { filterOptions, type SearchOption } from '../../lib/searchOptions'

export type { SearchOption }

const MENU_MIN_WIDTH = 224
const LIST_MAX_HEIGHT = 288

/**
 * A single-choice dropdown with a search box: looks like Select, opens a list that filters as you type.
 * Arrow keys move, Enter picks, Esc closes. The list floats above the page (a portal), so a scrolling panel
 * never cuts it off; it opens below the field, or above it when there is more room there.
 */
export function SearchSelect({
  options,
  value,
  onChange,
  placeholder = 'Choose…',
  emptyOption,
  searchPlaceholder = 'Search…',
  ariaLabel,
  invalid,
  disabled,
  className,
}: {
  options: SearchOption[]
  value: string
  onChange: (value: string) => void
  /** the field text while nothing is chosen (and no `emptyOption`) */
  placeholder?: string
  /** a "nothing" choice listed first, its value '' (e.g. "Any sub-stage", "Don't send SMS") */
  emptyOption?: string
  searchPlaceholder?: string
  ariaLabel?: string
  invalid?: boolean
  disabled?: boolean
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [active, setActive] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)

  const all: SearchOption[] = emptyOption !== undefined ? [{ value: '', label: emptyOption }, ...options] : options
  const shown = filterOptions(all, search)
  const chosen = all.find((o) => o.value === value)

  // keep the list under (or over) the field while the page or a panel scrolls
  useEffect(() => {
    if (!open) return
    const place = () => button.current && setRect(button.current.getBoundingClientRect())
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])

  // the highlighted option stays in view while the arrow keys move it
  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  const show = () => {
    if (disabled) return
    setSearch('')
    setActive(Math.max(0, all.findIndex((o) => o.value === value)))
    setOpen(true)
  }
  const close = (refocus = true) => {
    setOpen(false)
    if (refocus) button.current?.focus()
  }
  const pick = (o: SearchOption) => {
    if (o.value !== value) onChange(o.value)
    close()
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      setActive((i) => (shown.length ? (i + step + shown.length) % shown.length : 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (shown[active]) pick(shown[active])
    } else if (e.key === 'Escape') {
      // only the list closes, not a modal or the canvas around it
      e.preventDefault()
      e.stopPropagation()
      close()
    } else if (e.key === 'Tab') {
      close(false)
    }
  }

  let menu = null
  if (open && rect) {
    const below = window.innerHeight - rect.bottom
    const above = rect.top
    const down = below >= 320 || below >= above
    const width = Math.max(rect.width, MENU_MIN_WIDTH)
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
    const room = (down ? below : above) - 64
    menu = createPortal(
      <>
        <div className="fixed inset-0 z-[60]" onMouseDown={() => close(false)} />
        <div
          className="fixed z-[61] rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl"
          style={{ left, width, ...(down ? { top: rect.bottom + 4 } : { bottom: window.innerHeight - rect.top + 4 }) }}
        >
          <div className="relative mb-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              autoFocus
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setActive(0)
              }}
              onKeyDown={onKey}
              placeholder={searchPlaceholder}
              aria-label={`Search ${ariaLabel ?? 'options'}`}
              className="h-8 w-full rounded-lg border border-slate-200 pl-7 pr-2 text-sm focus:border-brand-400 focus:outline-none"
            />
          </div>
          <ul ref={list} role="listbox" aria-label={ariaLabel} className="space-y-0.5 overflow-y-auto" style={{ maxHeight: Math.max(120, Math.min(LIST_MAX_HEIGHT, room)) }}>
            {shown.length === 0 && <li className="px-2 py-1.5 text-xs text-slate-400">No match for “{search.trim()}”</li>}
            {shown.map((o, i) => (
              <li key={o.value || '__empty__'}>
                {o.group && o.group !== shown[i - 1]?.group && (
                  <p className="px-2 pb-0.5 pt-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">{o.group}</p>
                )}
                <button
                  type="button"
                  role="option"
                  aria-selected={o.value === value}
                  data-index={i}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(o)}
                  className={cn(
                    'flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm',
                    i === active ? 'bg-brand-50 text-brand-800' : 'text-slate-700',
                    o.value === '' && 'text-slate-500'
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{o.label}</span>
                    {o.hint && <span className="block truncate text-[11px] text-slate-400">{o.hint}</span>}
                  </span>
                  {o.value === value && <Check className="h-3.5 w-3.5 shrink-0 text-brand-600" />}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </>,
      document.body
    )
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        title={chosen?.label}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault()
            show()
          }
        }}
        className={cn(
          'flex h-9 w-full cursor-pointer items-center gap-2 rounded-lg border bg-white px-3 text-left text-sm shadow-sm transition-colors',
          'focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400',
          invalid ? 'border-red-400' : 'border-slate-300 hover:border-slate-400',
          open && 'border-brand-400 ring-2 ring-brand-500/20',
          className
        )}
      >
        <span className={cn('min-w-0 flex-1 truncate', !chosen || chosen.value === '' ? 'text-slate-500' : 'text-slate-800')}>
          {chosen ? chosen.label : value ? '(not in the list)' : placeholder}
        </span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-slate-400 transition-transform', open && 'rotate-180')} />
      </button>
      {menu}
    </>
  )
}
