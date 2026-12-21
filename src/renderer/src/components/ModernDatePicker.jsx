import { useState, useEffect, useRef } from 'react'
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react'

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
]

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec'
]

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

function parseIsoDate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null
  return { year: y, month: m - 1, day: d }
}

function toIsoDate(year, monthIndex, day) {
  const m = String(monthIndex + 1).padStart(2, '0')
  const d = String(day).padStart(2, '0')
  return `${year}-${m}-${d}`
}

function formatDisplayDate(iso) {
  const parsed = parseIsoDate(iso)
  if (!parsed) return ''
  return `${String(parsed.day).padStart(2, '0')} ${SHORT_MONTHS[parsed.month]} ${parsed.year}`
}

function buildCalendarDays(year, monthIndex) {
  const firstDayOfWeek = new Date(year, monthIndex, 1).getDay()
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate()
  const daysInPrevMonth = new Date(year, monthIndex, 0).getDate()

  const cells = []
  for (let i = firstDayOfWeek - 1; i >= 0; i -= 1) {
    const prevMonth = monthIndex === 0 ? 11 : monthIndex - 1
    const prevYear = monthIndex === 0 ? year - 1 : year
    cells.push({
      year: prevYear,
      month: prevMonth,
      day: daysInPrevMonth - i,
      outside: true
    })
  }

  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push({ year, month: monthIndex, day: d, outside: false })
  }

  const remaining = 42 - cells.length
  for (let d = 1; d <= remaining; d += 1) {
    const nextMonth = monthIndex === 11 ? 0 : monthIndex + 1
    const nextYear = monthIndex === 11 ? year + 1 : year
    cells.push({ year: nextYear, month: nextMonth, day: d, outside: true })
  }

  return cells
}

function usePopoverDismiss(open, containerRef, onClose) {
  useEffect(() => {
    if (!open) return undefined
    const handlePointerDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        onClose()
      }
    }
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown, true)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [open, containerRef, onClose])
}

export function ModernDatePicker({
  value,
  onChange,
  placeholder = 'Select date',
  required = false,
  minYear = 1950,
  maxYear = new Date().getFullYear() + 5
}) {
  const containerRef = useRef(null)
  const hiddenInputRef = useRef(null)
  const today = new Date()
  const todayIso = toIsoDate(today.getFullYear(), today.getMonth(), today.getDate())
  const parsed = parseIsoDate(value)

  const [open, setOpen] = useState(false)
  const [openUpward, setOpenUpward] = useState(false)
  const [viewYear, setViewYear] = useState(() => parsed?.year ?? today.getFullYear())
  const [viewMonth, setViewMonth] = useState(() => parsed?.month ?? today.getMonth())

  // Clear stuck native custom validity when a valid date is selected programmatically via the calendar
  useEffect(() => {
    if (hiddenInputRef.current) {
      hiddenInputRef.current.setCustomValidity('')
    }
  }, [value])

  usePopoverDismiss(open, containerRef, () => setOpen(false))

  const effectiveMinYear = parsed ? Math.min(minYear, parsed.year) : minYear
  const effectiveMaxYear = parsed ? Math.max(maxYear, parsed.year) : maxYear

  const toggleOpen = () => {
    if (!open) {
      const target = parseIsoDate(value)
      setViewYear(target?.year ?? today.getFullYear())
      setViewMonth(target?.month ?? today.getMonth())
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect()
        setOpenUpward(window.innerHeight - rect.bottom < 340 && rect.top > 340)
      }
    }
    setOpen((prev) => !prev)
  }

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      if (viewYear <= effectiveMinYear) return
      setViewMonth(11)
      setViewYear((y) => y - 1)
    } else {
      setViewMonth((m) => m - 1)
    }
  }

  const goNextMonth = () => {
    if (viewMonth === 11) {
      if (viewYear >= effectiveMaxYear) return
      setViewMonth(0)
      setViewYear((y) => y + 1)
    } else {
      setViewMonth((m) => m + 1)
    }
  }

  const atMinMonth = viewYear <= effectiveMinYear && viewMonth === 0
  const atMaxMonth = viewYear >= effectiveMaxYear && viewMonth === 11

  const selectCell = (cell) => {
    onChange(toIsoDate(cell.year, cell.month, cell.day))
    setOpen(false)
  }

  const years = []
  for (let y = effectiveMaxYear; y >= effectiveMinYear; y -= 1) {
    years.push(y)
  }

  const cells = buildCalendarDays(viewYear, viewMonth)

  return (
    <div className="date-picker-wrapper" ref={containerRef}>
      {required && (
        <input
          ref={hiddenInputRef}
          type="text"
          value={value || ''}
          onChange={() => {}}
          onInput={(e) => e.target.setCustomValidity('')}
          onInvalid={(e) => e.target.setCustomValidity('Please select a date.')}
          required
          tabIndex={-1}
          aria-hidden="true"
          className="date-picker-hidden-input"
        />
      )}

      <div className={`date-picker-trigger ${open ? 'open' : ''}`}>
        <button type="button" className="date-picker-btn" onClick={toggleOpen}>
          <Calendar size={16} className="date-picker-icon" />
          <span className={value ? 'date-picker-value' : 'date-picker-placeholder'}>
            {value ? formatDisplayDate(value) : placeholder}
          </span>
        </button>
        {value && !required && (
          <button
            type="button"
            className="date-picker-clear"
            aria-label="Clear date"
            onClick={() => {
              onChange('')
              setOpen(false)
            }}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {open && (
        <div className={`calendar-popover ${openUpward ? 'open-upward' : ''}`}>
          <div className="calendar-header">
            <button
              type="button"
              className="calendar-nav-btn"
              onClick={goPrevMonth}
              disabled={atMinMonth}
              aria-label="Previous month"
            >
              <ChevronLeft size={16} />
            </button>

            <div className="calendar-selects">
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                aria-label="Select month"
              >
                {MONTH_NAMES.map((name, idx) => (
                  <option key={name} value={idx}>
                    {name}
                  </option>
                ))}
              </select>
              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                aria-label="Select year"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="calendar-nav-btn"
              onClick={goNextMonth}
              disabled={atMaxMonth}
              aria-label="Next month"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="calendar-weekdays">
            {WEEKDAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>

          <div className="calendar-grid">
            {cells.map((cell) => {
              const iso = toIsoDate(cell.year, cell.month, cell.day)
              const isSelected = value === iso
              const isToday = todayIso === iso
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => selectCell(cell)}
                  className={[
                    'calendar-day',
                    cell.outside ? 'outside' : '',
                    isToday ? 'today' : '',
                    isSelected ? 'selected' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {cell.day}
                </button>
              )
            })}
          </div>

          <div className="calendar-footer">
            <button
              type="button"
              className="calendar-footer-btn"
              onClick={() => {
                onChange(todayIso)
                setOpen(false)
              }}
            >
              Today
            </button>
            {!required && (
              <button
                type="button"
                className="calendar-footer-btn muted"
                onClick={() => {
                  onChange('')
                  setOpen(false)
                }}
              >
                Clear
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export function ModernMonthPicker({
  value,
  onChange,
  minYear = 2020,
  maxYear = new Date().getFullYear() + 5
}) {
  const containerRef = useRef(null)
  const today = new Date()
  const [parsedYear, parsedMonth] =
    value && /^\d{4}-\d{2}$/.test(value)
      ? value.split('-').map(Number)
      : [today.getFullYear(), today.getMonth() + 1]

  const [open, setOpen] = useState(false)
  const [openUpward, setOpenUpward] = useState(false)
  const [viewYear, setViewYear] = useState(parsedYear)

  usePopoverDismiss(open, containerRef, () => setOpen(false))

  const toggleOpen = () => {
    if (!open) {
      setViewYear(parsedYear)
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect()
        setOpenUpward(window.innerHeight - rect.bottom < 270 && rect.top > 270)
      }
    }
    setOpen((prev) => !prev)
  }

  const selectMonth = (monthIndex) => {
    const mm = String(monthIndex + 1).padStart(2, '0')
    onChange(`${viewYear}-${mm}`)
    setOpen(false)
  }

  const years = []
  const effectiveMinYear = Math.min(minYear, parsedYear)
  const effectiveMaxYear = Math.max(maxYear, parsedYear)
  for (let y = effectiveMaxYear; y >= effectiveMinYear; y -= 1) {
    years.push(y)
  }

  const displayLabel = `${SHORT_MONTHS[parsedMonth - 1] || ''} ${parsedYear}`

  return (
    <div className="date-picker-wrapper month-picker-wrapper" ref={containerRef}>
      <div className={`date-picker-trigger ${open ? 'open' : ''}`}>
        <button type="button" className="date-picker-btn" onClick={toggleOpen}>
          <Calendar size={16} className="date-picker-icon" />
          <span className="date-picker-value">{displayLabel}</span>
        </button>
      </div>

      {open && (
        <div className={`calendar-popover month-popover ${openUpward ? 'open-upward' : ''}`}>
          <div className="calendar-header">
            <button
              type="button"
              className="calendar-nav-btn"
              onClick={() => setViewYear((y) => Math.max(effectiveMinYear, y - 1))}
              disabled={viewYear <= effectiveMinYear}
              aria-label="Previous year"
            >
              <ChevronLeft size={16} />
            </button>

            <div className="calendar-selects">
              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                aria-label="Select year"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="calendar-nav-btn"
              onClick={() => setViewYear((y) => Math.min(effectiveMaxYear, y + 1))}
              disabled={viewYear >= effectiveMaxYear}
              aria-label="Next year"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="month-grid">
            {SHORT_MONTHS.map((label, idx) => {
              const mm = String(idx + 1).padStart(2, '0')
              const isSelected = value === `${viewYear}-${mm}`
              const isCurrentMonth = today.getFullYear() === viewYear && today.getMonth() === idx
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => selectMonth(idx)}
                  className={[
                    'month-cell',
                    isCurrentMonth ? 'today' : '',
                    isSelected ? 'selected' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {label}
                </button>
              )
            })}
          </div>

          <div className="calendar-footer">
            <button
              type="button"
              className="calendar-footer-btn"
              onClick={() => {
                const mm = String(today.getMonth() + 1).padStart(2, '0')
                onChange(`${today.getFullYear()}-${mm}`)
                setOpen(false)
              }}
            >
              This Month
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
