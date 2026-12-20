import { canonicalizeAcademicSession } from './academicMonths.js'

export const BRANCH_CODES = {
  Ara: 'AR',
  Patna: 'PT',
  Rachi: 'RA',
  Piro: 'PR'
}

export const COURSE_CODES = {
  'Class 6': '06',
  'Class 7': '07',
  'Class 8': '08',
  'Class 9': '09',
  'Class 10': '10',
  'Class 11': '11',
  'Class 12': '12',
  'Jee Mains/Advance': 'J'
}

const AUTO_ROLL_PATTERN = /^(\d{2}(?:AR|PT|RA|PR)(?:0[6-9]|1[0-2]|J))-(\d+)$/i

/**
 * Builds the disjoint roll-number prefix (<YR><BR><CRS>), e.g. 26AR06, 26PT10, 26RAJ, 26PR12.
 * Returns null if any required input is missing or invalid.
 */
export function buildRollNoPrefix({ coachingBranch, classGrade, academicSession }) {
  const branchCode = BRANCH_CODES[coachingBranch]
  const courseCode = COURSE_CODES[classGrade]
  const canonicalSession = canonicalizeAcademicSession(academicSession)
  if (!branchCode || !courseCode || !canonicalSession) return null
  const year2 = canonicalSession.slice(2, 4)
  return `${year2}${branchCode}${courseCode}`
}

/**
 * Formats a sequence integer using 2-digit zero padding (01..99, grows naturally to 100+).
 */
export function formatRollNo(prefix, seq) {
  return `${prefix}-${String(seq).padStart(2, '0')}`
}

/**
 * Parses the numeric sequence from a roll number matching the given prefix, or returns null.
 */
export function parseRollNoSequence(rollNo, prefix) {
  if (!rollNo || !prefix || typeof rollNo !== 'string') return null
  const trimmed = rollNo.trim()
  const prefixWithDash = `${prefix}-`.toUpperCase()
  if (!trimmed.toUpperCase().startsWith(prefixWithDash)) return null
  const seqText = trimmed.slice(prefixWithDash.length)
  if (!/^\d+$/.test(seqText)) return null
  const seq = Number(seqText)
  return Number.isInteger(seq) && seq > 0 ? seq : null
}

/**
 * Parses any auto-formatted roll number into { prefix, seq } for counter seeding.
 */
export function parseAnyAutoRollNo(rollNo) {
  if (!rollNo || typeof rollNo !== 'string') return null
  const match = rollNo.trim().match(AUTO_ROLL_PATTERN)
  if (!match) return null
  const seq = Number(match[2])
  if (!Number.isInteger(seq) || seq <= 0) return null
  return { prefix: match[1].toUpperCase(), seq }
}
