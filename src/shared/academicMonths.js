const ACADEMIC_MONTH_ORDER = [
  { num: '04', label: 'April', short: 'Apr', yearOffset: 0 },
  { num: '05', label: 'May', short: 'May', yearOffset: 0 },
  { num: '06', label: 'June', short: 'Jun', yearOffset: 0 },
  { num: '07', label: 'July', short: 'Jul', yearOffset: 0 },
  { num: '08', label: 'August', short: 'Aug', yearOffset: 0 },
  { num: '09', label: 'September', short: 'Sep', yearOffset: 0 },
  { num: '10', label: 'October', short: 'Oct', yearOffset: 0 },
  { num: '11', label: 'November', short: 'Nov', yearOffset: 0 },
  { num: '12', label: 'December', short: 'Dec', yearOffset: 0 },
  { num: '01', label: 'January', short: 'Jan', yearOffset: 1 },
  { num: '02', label: 'February', short: 'Feb', yearOffset: 1 },
  { num: '03', label: 'March', short: 'Mar', yearOffset: 1 }
]

export const JOINING_MONTH_OPTIONS = ACADEMIC_MONTH_ORDER.map((m) => m.label)

export function getLocalDateIso(referenceDate = new Date()) {
  const y = referenceDate.getFullYear()
  const m = String(referenceDate.getMonth() + 1).padStart(2, '0')
  const d = String(referenceDate.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getAcademicSessionMonths(academicSession, joiningMonth = '') {
  const trimmed = typeof academicSession === 'string' ? academicSession.trim() : ''
  const match4 = trimmed.match(/^(\d{4})/)
  const match2 = !match4 ? trimmed.match(/^(\d{2})(?:-(\d{2}))?$/) : null
  const now = new Date()
  const fallbackStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1
  const startYear = match4
    ? Number(match4[1])
    : match2
      ? 2000 + Number(match2[1])
      : fallbackStartYear
  const endYear = startYear + 1
  const sessionLabel = trimmed || `${startYear}-${String(endYear).slice(-2)}`

  const normalizedJoining =
    typeof joiningMonth === 'string' ? joiningMonth.trim().toLowerCase() : ''
  const startIndex = normalizedJoining
    ? Math.max(
        0,
        ACADEMIC_MONTH_ORDER.findIndex(
          (m) => m.label.toLowerCase() === normalizedJoining || m.num === normalizedJoining
        )
      )
    : 0

  const months = ACADEMIC_MONTH_ORDER.slice(startIndex).map((m) => {
    const year = startYear + m.yearOffset
    return {
      key: `${year}-${m.num}`,
      label: m.label,
      shortLabel: `${m.short} ${year}`,
      year: String(year)
    }
  })

  return { startYear, endYear, sessionLabel, months }
}

export function getCurrentMonthKey(referenceDate = new Date()) {
  const y = referenceDate.getFullYear()
  const m = String(referenceDate.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

export function getLastCompletedMonthKey(referenceDate = new Date()) {
  const prevMonthDate = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - 1, 1)
  return getCurrentMonthKey(prevMonthDate)
}

export function computeMonthlyPendingDues({
  academicSession,
  joiningMonth = '',
  expectedFee = 0,
  paidMonthKeys = new Set(),
  referenceDate = new Date()
}) {
  const lastCompletedKey = getLastCompletedMonthKey(referenceDate)
  const { months } = getAcademicSessionMonths(academicSession, joiningMonth)
  const dueMonths = months.filter(
    (m) => m.key <= lastCompletedKey && !paidMonthKeys.has(m.key)
  )

  return {
    due_count: dueMonths.length,
    due_months: dueMonths.map((m) => m.shortLabel),
    due_month_keys: dueMonths.map((m) => m.key),
    total_due: dueMonths.length * (Number(expectedFee) || 0)
  }
}
