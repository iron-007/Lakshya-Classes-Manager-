import { getLocalDateIso } from '../../../shared/academicMonths'

export const COURSE_OPTIONS = [
  'Class 6',
  'Class 7',
  'Class 8',
  'Class 9',
  'Class 10',
  'Class 11',
  'Class 12',
  'Jee Mains/Advance'
]

export const BRANCH_OPTIONS = ['Ara', 'Patna', 'Rachi', 'Piro']

export const EXPERIENCE_OPTIONS = [
  '1 Year',
  '2 Years',
  '3 Years',
  '4 Years',
  '5 Years',
  '6 Years',
  '7 Years',
  '8 Years',
  '9 Years',
  '10+ Years'
]

export const GENDER_OPTIONS = ['Male', 'Female', 'Other']

export const ACADEMIC_SESSIONS = ['2025-26', '2026-27', '2027-28']

export const FEE_FREQUENCIES = ['Monthly', 'Yearly']

export function getTodayIso() {
  return getLocalDateIso()
}

export function calculateAgeFromDob(dob) {
  if (!dob) return ''
  const birthDate = new Date(`${dob}T00:00:00`)
  if (Number.isNaN(birthDate.getTime())) return ''

  const today = new Date()
  let age = today.getFullYear() - birthDate.getFullYear()
  const monthDiff = today.getMonth() - birthDate.getMonth()
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
    age -= 1
  }
  return age >= 0 ? String(age) : ''
}

export function parseAssignedClasses(value) {
  if (Array.isArray(value)) return value
  if (!value || typeof value !== 'string') return []
  try {
    const parsed = JSON.parse(value)
    if (Array.isArray(parsed)) return parsed
  } catch {
    // Fallback for comma-separated strings
  }
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

export {
  JOINING_MONTH_OPTIONS,
  getAcademicSessionMonths,
  getCurrentMonthKey,
  getLastCompletedMonthKey,
  computeMonthlyPendingDues
} from '../../../shared/academicMonths'
