import { getLocalDateIso, getAcademicSessionOptions } from '../../../shared/academicMonths'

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

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024

export const ACADEMIC_SESSIONS = getAcademicSessionOptions()

export const FEE_FREQUENCIES = ['Monthly', 'Yearly']

export function sanitizePhoneInput(value, { stripPrefix = true } = {}) {
  let digits = String(value || '').replace(/\D/g, '')
  if (stripPrefix) {
    if (digits.length === 14 && digits.startsWith('0091')) {
      digits = digits.slice(4)
    } else if (digits.length === 12 && digits.startsWith('91')) {
      digits = digits.slice(2)
    } else if (digits.length === 11 && digits.startsWith('0')) {
      digits = digits.slice(1)
    }
  }
  return digits.slice(0, 10)
}

export function handlePhonePaste(event, currentValue, onValue) {
  const pasted = event.clipboardData?.getData('text') || ''
  if (!pasted) return
  event.preventDefault()
  const pastedDigits = pasted.replace(/\D/g, '')
  if (pastedDigits.length >= 10) {
    onValue(sanitizePhoneInput(pasted, { stripPrefix: true }))
    return
  }
  const input = event.currentTarget
  const current = String(currentValue || '')
  const start = input.selectionStart ?? current.length
  const end = input.selectionEnd ?? current.length
  const merged = `${current.slice(0, start)}${pasted}${current.slice(end)}`
  onValue(sanitizePhoneInput(merged, { stripPrefix: true }))
}

export function isValidPhone10(value) {
  if (!value) return true
  return /^\d{10}$/.test(String(value).trim())
}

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
  getCurrentAcademicSession,
  getAcademicSessionOptions,
  isValidAcademicSession,
  normalizeSessionStartYear,
  canonicalizeAcademicSession,
  getAcademicSessionMonths,
  getCurrentMonthKey,
  getLastCompletedMonthKey,
  isValidMonthKey,
  formatMonthKeyLabel,
  computeMonthlyPendingDues
} from '../../../shared/academicMonths'
export { buildRollNoPrefix } from '../../../shared/rollNumbers'
