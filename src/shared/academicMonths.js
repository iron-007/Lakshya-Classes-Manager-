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

export function getCurrentAcademicSession(referenceDate = new Date()) {
  const startYear =
    referenceDate.getMonth() >= 3 ? referenceDate.getFullYear() : referenceDate.getFullYear() - 1
  return `${startYear}-${String(startYear + 1).slice(-2)}`
}

export function getAcademicSessionOptions(referenceDate = new Date()) {
  const startYear =
    referenceDate.getMonth() >= 3 ? referenceDate.getFullYear() : referenceDate.getFullYear() - 1
  return [startYear - 1, startYear, startYear + 1].map(
    (year) => `${year}-${String(year + 1).slice(-2)}`
  )
}

export function isValidAcademicSession(academicSession) {
  const trimmed = typeof academicSession === 'string' ? academicSession.trim() : ''
  if (!trimmed) return false

  const fullMatch = trimmed.match(/^(\d{4})-(\d{2}|\d{4})$/)
  if (fullMatch) {
    const startYear = Number(fullMatch[1])
    const endRaw = fullMatch[2]
    const endYear =
      endRaw.length === 2 ? Math.floor(startYear / 100) * 100 + Number(endRaw) : Number(endRaw)
    // Handle century rollover such as 1999-00 or 2099-00
    const normalizedEnd = endRaw.length === 2 && endYear < startYear ? endYear + 100 : endYear
    return normalizedEnd === startYear + 1
  }

  const shortMatch = trimmed.match(/^(\d{2})-(\d{2})$/)
  if (shortMatch) {
    const startShort = Number(shortMatch[1])
    const endShort = Number(shortMatch[2])
    return endShort === (startShort + 1) % 100
  }

  return false
}

export function normalizeSessionStartYear(academicSession) {
  const trimmed = typeof academicSession === 'string' ? academicSession.trim() : ''
  if (!trimmed) return null
  const match4 = trimmed.match(/^(\d{4})(?:-(\d{2}|\d{4}))?$/)
  if (match4) return Number(match4[1])
  const match2 = trimmed.match(/^(\d{2})(?:-(\d{2}))?$/)
  if (match2) return 2000 + Number(match2[1])
  return null
}

export function canonicalizeAcademicSession(academicSession) {
  if (!isValidAcademicSession(academicSession)) return null
  const startYear = normalizeSessionStartYear(academicSession)
  if (startYear === null) return null
  return `${startYear}-${String(startYear + 1).slice(-2)}`
}

export function getAcademicSessionMonths(academicSession, joiningMonth = '') {
  const trimmed = typeof academicSession === 'string' ? academicSession.trim() : ''
  const validSession = isValidAcademicSession(trimmed)
  const parsedStartYear = normalizeSessionStartYear(trimmed)
  const now = new Date()
  const fallbackStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1
  const startYear = parsedStartYear ?? fallbackStartYear
  const endYear = startYear + 1
  const sessionLabel = `${startYear}-${String(endYear).slice(-2)}`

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

  return {
    startYear,
    endYear,
    sessionLabel: trimmed && validSession ? trimmed : sessionLabel,
    isValidSession: !trimmed || validSession,
    months
  }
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

const SHORT_MONTH_LABELS = [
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

export function isValidMonthKey(monthKey) {
  return typeof monthKey === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey.trim())
}

export function formatMonthKeyLabel(monthKey) {
  if (!isValidMonthKey(monthKey)) return monthKey || '-'
  const [year, mm] = monthKey.trim().split('-')
  return `${SHORT_MONTH_LABELS[Number(mm) - 1]} ${year}`
}

export function computeMonthlyPendingDues({
  academicSession,
  joiningMonth = '',
  expectedFee = 0,
  paidMonthKeys = new Set(),
  isActive = true,
  inactiveMonth = '',
  referenceDate = new Date()
}) {
  const lastCompletedKey = getLastCompletedMonthKey(referenceDate)
  const normalizedInactive =
    !isActive && isValidMonthKey(inactiveMonth) ? inactiveMonth.trim() : null
  const { months } = getAcademicSessionMonths(academicSession, joiningMonth)
  const dueMonths = months.filter(
    (m) =>
      m.key <= lastCompletedKey &&
      (!normalizedInactive || m.key < normalizedInactive) &&
      !paidMonthKeys.has(m.key)
  )

  return {
    due_count: dueMonths.length,
    due_months: dueMonths.map((m) => m.shortLabel),
    due_month_keys: dueMonths.map((m) => m.key),
    total_due: dueMonths.length * (Number(expectedFee) || 0)
  }
}
