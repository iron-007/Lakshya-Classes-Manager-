import { BrowserWindow, ipcMain, dialog } from 'electron'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import {
  queryAll,
  runQuery,
  runTransaction,
  getDbPath,
  getPhotosRoot,
  getPhotosDir,
  PHOTO_CATEGORIES,
  resolveManagedPhotoPath,
  toStoredPhotoPath,
  saveDatabase,
  COURSES
} from './database'
import { writeBackupArchive } from './zipBackup'
import {
  JOINING_MONTH_OPTIONS,
  computeMonthlyPendingDues,
  getLocalDateIso,
  isValidAcademicSession,
  isValidMonthKey,
  formatMonthKeyLabel,
  normalizeSessionStartYear,
  canonicalizeAcademicSession
} from '../shared/academicMonths'
import { buildRollNoPrefix, formatRollNo, parseRollNoSequence } from '../shared/rollNumbers'

const MAX_IMAGE_BYTES = 5 * 1024 * 1024 // 5 MB cap per uploaded photo or logo
const PHOTO_CACHE_LIMIT = 60
const photoDataUrlCache = new Map()

function evictPhotoCache(resolvedPath) {
  if (!resolvedPath) return
  photoDataUrlCache.delete(resolvedPath)
}

function removeManagedPhoto(filePath) {
  const resolvedPath = resolveManagedPhotoPath(filePath)
  if (!resolvedPath) return
  evictPhotoCache(resolvedPath)
  try {
    if (fs.existsSync(resolvedPath)) {
      fs.unlinkSync(resolvedPath)
    }
  } catch {
    // Ignore cleanup failures so record operations still complete
  }
}

async function readManagedPhotoAsDataUrl(filePath) {
  const resolvedPath = resolveManagedPhotoPath(filePath)
  if (!resolvedPath) return null
  try {
    const stat = await fs.promises.stat(resolvedPath)
    if (!stat.isFile()) return null
    const cacheKey = `${stat.mtimeMs}:${stat.size}`
    const cached = photoDataUrlCache.get(resolvedPath)
    if (cached && cached.cacheKey === cacheKey) {
      // Refresh insertion order for simple LRU eviction
      photoDataUrlCache.delete(resolvedPath)
      photoDataUrlCache.set(resolvedPath, cached)
      return cached.dataUrl
    }
    const ext = path.extname(resolvedPath).toLowerCase()
    const mime = ext === '.png' ? 'image/png' : 'image/jpeg'
    const buffer = await fs.promises.readFile(resolvedPath)
    const dataUrl = `data:${mime};base64,${buffer.toString('base64')}`
    if (photoDataUrlCache.size >= PHOTO_CACHE_LIMIT) {
      const oldestKey = photoDataUrlCache.keys().next().value
      if (oldestKey !== undefined) photoDataUrlCache.delete(oldestKey)
    }
    photoDataUrlCache.set(resolvedPath, { cacheKey, dataUrl })
    return dataUrl
  } catch {
    photoDataUrlCache.delete(resolvedPath)
    return null
  }
}

function savePhotoFromDataUrl({ category, dataUrl } = {}) {
  if (!dataUrl || typeof dataUrl !== 'string') return null
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i)
  if (!match) {
    throw new Error('Only PNG and JPG/JPEG images are supported for passport photos.')
  }
  const ext = match[1].toLowerCase() === 'png' ? 'png' : 'jpg'
  const buffer = Buffer.from(match[2], 'base64')
  if (buffer.length === 0) {
    throw new Error('Selected image file appears to be empty.')
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error('Image must be 5 MB or smaller.')
  }
  const safeCategory = category === 'teachers' || category === 'branding' ? category : 'students'
  const targetDir = getPhotosDir(safeCategory)
  const fileName = `${safeCategory}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`
  const targetPath = path.join(targetDir, fileName)
  fs.writeFileSync(targetPath, buffer)
  return toStoredPhotoPath(targetPath)
}

function requireNonEmptyString(val, label) {
  if (typeof val !== 'string' || !val.trim()) {
    throw new Error(`${label} cannot be blank.`)
  }
  return val.trim()
}

function optionalTrimmed(val) {
  if (val === null || val === undefined) return null
  if (typeof val !== 'string') return String(val).trim() || null
  return val.trim() || null
}

function requireValidId(val, label = 'Record ID') {
  const num = Number(val)
  if (!Number.isInteger(num) || num <= 0) {
    throw new Error(`Invalid ${label}.`)
  }
  return num
}

function requireNonNegativeNumber(val, label, fallback = 0) {
  if (val === '' || val === null || val === undefined) return fallback
  const num = Number(val)
  if (!Number.isFinite(num) || num < 0) {
    throw new Error(`${label} must be a non-negative number.`)
  }
  return num
}

function optionalAge(val) {
  if (val === '' || val === null || val === undefined) return null
  const num = Number(val)
  if (!Number.isInteger(num) || num < 1 || num > 120) {
    throw new Error('Age must be a whole number between 1 and 120.')
  }
  return num
}

function requireIsoDate(val, label) {
  const trimmed = requireNonEmptyString(val, label)
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(trimmed)) {
    throw new Error(`${label} must use YYYY-MM-DD format.`)
  }
  const [y, m, d] = trimmed.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    throw new Error(`${label} is not a valid calendar date.`)
  }
  return trimmed
}

function normalizeJoiningMonth(val) {
  const trimmed = optionalTrimmed(val)
  if (!trimmed) return 'April'
  const match = JOINING_MONTH_OPTIONS.find((m) => m.toLowerCase() === trimmed.toLowerCase())
  if (!match) {
    throw new Error('Joining Month must be a month between April and March.')
  }
  return match
}

const NATURAL_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

function compareByCourseAndRoll(a, b, idKey = 'id') {
  const courseDiff = NATURAL_COLLATOR.compare(a.class_grade || '', b.class_grade || '')
  if (courseDiff !== 0) return courseDiff
  const rollA = (a.roll_no || '').trim()
  const rollB = (b.roll_no || '').trim()
  if (Boolean(rollA) !== Boolean(rollB)) return rollA ? -1 : 1
  if (rollA && rollB) {
    const rollDiff = NATURAL_COLLATOR.compare(rollA, rollB)
    if (rollDiff !== 0) return rollDiff
  }
  return (Number(a[idKey]) || 0) - (Number(b[idKey]) || 0)
}

function writeFileAtomically(filePath, buffer) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const tempPath = `${filePath}.${process.pid}.tmp`
  let fd = null
  let renamed = false
  try {
    fd = fs.openSync(tempPath, 'w')
    fs.writeFileSync(fd, buffer)
    fs.fsyncSync(fd)
    fs.closeSync(fd)
    fd = null
    fs.renameSync(tempPath, filePath)
    renamed = true
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd)
      } catch {
        // Ignore close failure during unwind
      }
    }
    if (!renamed) {
      try {
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath)
      } catch {
        // Ignore temp cleanup failure
      }
    }
  }
}

function optionalPhone10(val, label) {
  const trimmed = optionalTrimmed(val)
  if (!trimmed) return null
  if (!/^\d{10}$/.test(trimmed)) {
    throw new Error(`${label} must be exactly 10 digits (numbers only).`)
  }
  return trimmed
}

function assertNoDuplicateStudentRollNo({
  rollNo,
  classGrade,
  coachingBranch,
  academicSession,
  excludeId = null
}) {
  if (!rollNo) return
  const branchVal = coachingBranch || ''
  const sessionVal = academicSession || ''
  const sql = excludeId
    ? `SELECT id FROM students
       WHERE LOWER(TRIM(roll_no)) = LOWER(?)
         AND class_grade = ?
         AND COALESCE(coaching_branch, '') = ?
         AND COALESCE(academic_session, '') = ?
         AND id != ?
       LIMIT 1`
    : `SELECT id FROM students
       WHERE LOWER(TRIM(roll_no)) = LOWER(?)
         AND class_grade = ?
         AND COALESCE(coaching_branch, '') = ?
         AND COALESCE(academic_session, '') = ?
       LIMIT 1`
  const params = excludeId
    ? [rollNo, classGrade, branchVal, sessionVal, excludeId]
    : [rollNo, classGrade, branchVal, sessionVal]
  if (queryAll(sql, params).length > 0) {
    const scope = [classGrade, coachingBranch, academicSession].filter(Boolean).join(', ')
    throw new Error(`A student with Roll No "${rollNo}" already exists in ${scope}.`)
  }
}

function computeNextRollNo({ coachingBranch, classGrade, academicSession }) {
  const prefix = buildRollNoPrefix({ coachingBranch, classGrade, academicSession })
  if (!prefix) {
    throw new Error(
      'Coaching Branch, Course, and a valid Academic Session (e.g., 2026-27) are required to generate Roll No.'
    )
  }
  const counterRow = queryAll('SELECT last_seq FROM roll_counters WHERE prefix = ?', [prefix])[0]
  const counterSeq = Number(counterRow?.last_seq) || 0

  const existingRows = queryAll('SELECT roll_no FROM students WHERE UPPER(roll_no) LIKE ?', [
    `${prefix}-%`
  ])
  let maxStudentSeq = 0
  for (const row of existingRows) {
    const seq = parseRollNoSequence(row.roll_no, prefix)
    if (seq !== null && seq > maxStudentSeq) {
      maxStudentSeq = seq
    }
  }

  const nextSeq = Math.max(counterSeq, maxStudentSeq) + 1
  return {
    prefix,
    nextSeq,
    rollNo: formatRollNo(prefix, nextSeq)
  }
}

function saveRollCounter(prefix, seq) {
  runQuery(
    `INSERT INTO roll_counters (prefix, last_seq)
     VALUES (?, ?)
     ON CONFLICT(prefix)
     DO UPDATE SET last_seq = MAX(roll_counters.last_seq, excluded.last_seq)`,
    [prefix, seq],
    { skipSave: true }
  )
}

export function registerIpcHandlers() {
  // --- 0. PHOTOS ---
  ipcMain.handle('photos:save', (_, payload = {}) => {
    const savedPath = savePhotoFromDataUrl(payload || {})
    return { success: true, path: savedPath }
  })

  ipcMain.handle('photos:read', (_, filePath) => {
    return readManagedPhotoAsDataUrl(filePath)
  })

  // --- 1. STUDENTS ---
  ipcMain.handle('students:getAll', () => {
    return queryAll('SELECT * FROM students').sort((a, b) => compareByCourseAndRoll(a, b, 'id'))
  })

  ipcMain.handle('students:add', (_, s = {}) => {
    const name = requireNonEmptyString(s.name, 'Student Name')
    const classGrade = requireNonEmptyString(s.class_grade, 'Course')
    const coachingBranch = requireNonEmptyString(s.coaching_branch, 'Coaching Branch')
    const academicSession = requireNonEmptyString(s.academic_session, 'Academic Session')
    if (!isValidAcademicSession(academicSession)) {
      throw new Error('Academic Session must be a 1-year session such as 2026-27.')
    }
    const feeFrequency = s.fee_frequency === 'Yearly' ? 'Yearly' : 'Monthly'
    const feeAmount = requireNonNegativeNumber(s.fee_amount ?? s.monthly_fee, 'Course-Wise Fees', 0)
    const legacyMonthlyFee = feeFrequency === 'Monthly' ? feeAmount : 0
    const joiningMonth = feeFrequency === 'Monthly' ? normalizeJoiningMonth(s.joining_month) : null
    const age = optionalAge(s.age)
    const contact = optionalPhone10(s.contact, 'Parent Contact')
    const whatsappNumber = optionalPhone10(s.whatsapp_number, 'WhatsApp Number')
    const lockFlag = s.is_locked ? 1 : 0

    // Roll number is strictly auto-generated only when locking the student record
    const allocation = lockFlag
      ? computeNextRollNo({ coachingBranch, classGrade, academicSession })
      : null
    const finalRollNo = allocation ? allocation.rollNo : ''

    assertNoDuplicateStudentRollNo({
      rollNo: finalRollNo,
      classGrade,
      coachingBranch,
      academicSession
    })

    let newlySavedPhoto = null
    let finalPhotoPath = toStoredPhotoPath(s.photo_path)
    if (s.photo_data_url) {
      newlySavedPhoto = savePhotoFromDataUrl({ category: 'students', dataUrl: s.photo_data_url })
      finalPhotoPath = newlySavedPhoto
    }

    try {
      runTransaction(() => {
        runQuery(
          `INSERT INTO students (
            name, roll_no, dob, age, gender, photo_path, school_name,
            class_grade, coaching_branch, academic_session, admission_date, fee_frequency,
            monthly_fee, fee_amount, joining_month, parent_name, contact, whatsapp_number, address, is_locked
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            name,
            finalRollNo,
            optionalTrimmed(s.dob),
            age,
            optionalTrimmed(s.gender),
            finalPhotoPath,
            optionalTrimmed(s.school_name),
            classGrade,
            coachingBranch,
            academicSession,
            optionalTrimmed(s.admission_date),
            feeFrequency,
            legacyMonthlyFee,
            feeAmount,
            joiningMonth,
            optionalTrimmed(s.parent_name),
            contact,
            whatsappNumber,
            optionalTrimmed(s.address),
            lockFlag
          ],
          { skipSave: true }
        )
        if (allocation) {
          saveRollCounter(allocation.prefix, allocation.nextSeq)
        }
      })
    } catch (err) {
      if (newlySavedPhoto) removeManagedPhoto(newlySavedPhoto)
      throw err
    }
    return { success: true, roll_no: finalRollNo }
  })

  ipcMain.handle('students:update', (_, s = {}) => {
    const id = requireValidId(s.id, 'Student ID')
    const existing = queryAll('SELECT photo_path, is_locked, roll_no FROM students WHERE id = ?', [
      id
    ])[0]
    if (!existing) {
      throw new Error('Student record not found.')
    }
    if (existing.is_locked) {
      throw new Error('Student record is locked and cannot be updated.')
    }

    const name = requireNonEmptyString(s.name, 'Student Name')
    const classGrade = requireNonEmptyString(s.class_grade, 'Course')
    const coachingBranch = requireNonEmptyString(s.coaching_branch, 'Coaching Branch')
    const academicSession = requireNonEmptyString(s.academic_session, 'Academic Session')
    if (!isValidAcademicSession(academicSession)) {
      throw new Error('Academic Session must be a 1-year session such as 2026-27.')
    }
    const feeFrequency = s.fee_frequency === 'Yearly' ? 'Yearly' : 'Monthly'
    const feeAmount = requireNonNegativeNumber(s.fee_amount ?? s.monthly_fee, 'Course-Wise Fees', 0)
    const legacyMonthlyFee = feeFrequency === 'Monthly' ? feeAmount : 0
    const joiningMonth = feeFrequency === 'Monthly' ? normalizeJoiningMonth(s.joining_month) : null
    const age = optionalAge(s.age)
    const contact = optionalPhone10(s.contact, 'Parent Contact')
    const whatsappNumber = optionalPhone10(s.whatsapp_number, 'WhatsApp Number')
    const lockFlag = s.is_locked ? 1 : 0

    // Preserve any existing legacy non-empty roll number; otherwise generate only when locking
    const existingRollNo = optionalTrimmed(existing.roll_no) || ''
    const allocation =
      lockFlag && !existingRollNo
        ? computeNextRollNo({ coachingBranch, classGrade, academicSession })
        : null
    const finalRollNo = allocation ? allocation.rollNo : existingRollNo

    assertNoDuplicateStudentRollNo({
      rollNo: finalRollNo,
      classGrade,
      coachingBranch,
      academicSession,
      excludeId: id
    })

    let newlySavedPhoto = null
    let nextPhotoPath = toStoredPhotoPath(s.photo_path)
    if (s.photo_data_url) {
      newlySavedPhoto = savePhotoFromDataUrl({ category: 'students', dataUrl: s.photo_data_url })
      nextPhotoPath = newlySavedPhoto
    }
    const previousResolvedPhoto = resolveManagedPhotoPath(existing.photo_path)
    const nextResolvedPhoto = resolveManagedPhotoPath(nextPhotoPath)

    try {
      runTransaction(() => {
        runQuery(
          `UPDATE students SET
            name = ?, roll_no = ?, dob = ?, age = ?, gender = ?, photo_path = ?,
            school_name = ?, class_grade = ?, coaching_branch = ?, academic_session = ?, admission_date = ?,
            fee_frequency = ?, monthly_fee = ?, fee_amount = ?, joining_month = ?, parent_name = ?,
            contact = ?, whatsapp_number = ?, address = ?, is_locked = ?
           WHERE id = ?`,
          [
            name,
            finalRollNo,
            optionalTrimmed(s.dob),
            age,
            optionalTrimmed(s.gender),
            nextPhotoPath,
            optionalTrimmed(s.school_name),
            classGrade,
            coachingBranch,
            academicSession,
            optionalTrimmed(s.admission_date),
            feeFrequency,
            legacyMonthlyFee,
            feeAmount,
            joiningMonth,
            optionalTrimmed(s.parent_name),
            contact,
            whatsappNumber,
            optionalTrimmed(s.address),
            lockFlag,
            id
          ],
          { skipSave: true }
        )
        if (allocation) {
          saveRollCounter(allocation.prefix, allocation.nextSeq)
        }
      })
    } catch (err) {
      if (newlySavedPhoto) removeManagedPhoto(newlySavedPhoto)
      throw err
    }

    if (previousResolvedPhoto && previousResolvedPhoto !== nextResolvedPhoto) {
      removeManagedPhoto(previousResolvedPhoto)
    }
    return { success: true, roll_no: finalRollNo }
  })

  ipcMain.handle('students:lock', (_, rawId) => {
    const id = requireValidId(rawId, 'Student ID')
    const existing = queryAll(
      'SELECT id, roll_no, class_grade, coaching_branch, academic_session, is_locked FROM students WHERE id = ?',
      [id]
    )[0]
    if (!existing) {
      throw new Error('Student record not found.')
    }
    if (existing.is_locked) {
      throw new Error('Student record is already locked.')
    }

    const existingRollNo = optionalTrimmed(existing.roll_no) || ''
    const allocation = !existingRollNo
      ? computeNextRollNo({
          coachingBranch: existing.coaching_branch,
          classGrade: existing.class_grade,
          academicSession: existing.academic_session
        })
      : null
    const finalRollNo = allocation ? allocation.rollNo : existingRollNo

    assertNoDuplicateStudentRollNo({
      rollNo: finalRollNo,
      classGrade: existing.class_grade,
      coachingBranch: existing.coaching_branch,
      academicSession: existing.academic_session,
      excludeId: id
    })

    runTransaction(() => {
      runQuery('UPDATE students SET is_locked = 1, roll_no = ? WHERE id = ?', [finalRollNo, id], {
        skipSave: true
      })
      if (allocation) {
        saveRollCounter(allocation.prefix, allocation.nextSeq)
      }
    })
    return { success: true, roll_no: finalRollNo }
  })

  ipcMain.handle(
    'students:markInactive',
    (_, { id: rawId, inactive_month, inactive_reason } = {}) => {
      const id = requireValidId(rawId, 'Student ID')
      const existing = queryAll(
        'SELECT id, COALESCE(is_locked, 0) AS is_locked, COALESCE(is_active, 1) AS is_active FROM students WHERE id = ?',
        [id]
      )[0]
      if (!existing) {
        throw new Error('Student record not found.')
      }
      if (!existing.is_locked) {
        throw new Error(
          'Only locked student records can be marked inactive. Please lock the student form first.'
        )
      }
      if (!existing.is_active) {
        throw new Error('Student is already marked inactive.')
      }
      const monthKey = requireNonEmptyString(inactive_month, 'Inactive Month')
      if (!isValidMonthKey(monthKey)) {
        throw new Error('Inactive Month must use YYYY-MM format.')
      }
      const reason = optionalTrimmed(inactive_reason)
      runQuery(
        'UPDATE students SET is_active = 0, inactive_month = ?, inactive_reason = ? WHERE id = ?',
        [monthKey, reason, id]
      )
      return { success: true, inactive_month: monthKey }
    }
  )

  ipcMain.handle('students:reactivate', (_, rawId) => {
    const id = requireValidId(rawId, 'Student ID')
    const existing = queryAll(
      'SELECT id, COALESCE(is_active, 1) AS is_active FROM students WHERE id = ?',
      [id]
    )[0]
    if (!existing) {
      throw new Error('Student record not found.')
    }
    if (existing.is_active) {
      throw new Error('Student is already active.')
    }
    runQuery(
      'UPDATE students SET is_active = 1, inactive_month = NULL, inactive_reason = NULL WHERE id = ?',
      [id]
    )
    return { success: true }
  })

  ipcMain.handle('students:delete', (_, rawId) => {
    const id = requireValidId(rawId, 'Student ID')
    const existing = queryAll('SELECT photo_path, is_locked FROM students WHERE id = ?', [id])[0]
    if (!existing) {
      throw new Error('Student record not found.')
    }
    if (existing.is_locked) {
      throw new Error('Student record is locked and cannot be deleted.')
    }
    runQuery('DELETE FROM students WHERE id = ?', [id])
    if (existing.photo_path) {
      removeManagedPhoto(existing.photo_path)
    }
    return { success: true }
  })

  // --- 2. TEACHERS ---
  ipcMain.handle('teachers:getAll', () => {
    return queryAll('SELECT * FROM teachers ORDER BY name')
  })

  ipcMain.handle('teachers:add', (_, t = {}) => {
    const name = requireNonEmptyString(t.name, 'Teacher Name')
    const subject = requireNonEmptyString(t.subject, 'Subject Specialty')
    const contact = optionalPhone10(t.contact, 'Contact Number')
    const assignedClasses = Array.isArray(t.assigned_classes)
      ? JSON.stringify(t.assigned_classes)
      : optionalTrimmed(t.assigned_classes)

    let newlySavedPhoto = null
    let finalPhotoPath = toStoredPhotoPath(t.photo_path)
    if (t.photo_data_url) {
      newlySavedPhoto = savePhotoFromDataUrl({ category: 'teachers', dataUrl: t.photo_data_url })
      finalPhotoPath = newlySavedPhoto
    }

    try {
      runQuery(
        `INSERT INTO teachers (name, subject, contact, dob, gender, photo_path, coaching_branch, experience, assigned_classes, address, is_locked)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          name,
          subject,
          contact,
          optionalTrimmed(t.dob),
          optionalTrimmed(t.gender),
          finalPhotoPath,
          optionalTrimmed(t.coaching_branch),
          optionalTrimmed(t.experience),
          assignedClasses,
          optionalTrimmed(t.address),
          t.is_locked ? 1 : 0
        ]
      )
    } catch (err) {
      if (newlySavedPhoto) removeManagedPhoto(newlySavedPhoto)
      throw err
    }
    return { success: true }
  })

  ipcMain.handle('teachers:update', (_, t = {}) => {
    const id = requireValidId(t.id, 'Teacher ID')
    const existing = queryAll('SELECT photo_path, is_locked FROM teachers WHERE id = ?', [id])[0]
    if (!existing) {
      throw new Error('Teacher record not found.')
    }
    if (existing.is_locked) {
      throw new Error('Teacher record is locked and cannot be updated.')
    }

    const name = requireNonEmptyString(t.name, 'Teacher Name')
    const subject = requireNonEmptyString(t.subject, 'Subject Specialty')
    const contact = optionalPhone10(t.contact, 'Contact Number')
    const assignedClasses = Array.isArray(t.assigned_classes)
      ? JSON.stringify(t.assigned_classes)
      : optionalTrimmed(t.assigned_classes)

    let newlySavedPhoto = null
    let nextPhotoPath = toStoredPhotoPath(t.photo_path)
    if (t.photo_data_url) {
      newlySavedPhoto = savePhotoFromDataUrl({ category: 'teachers', dataUrl: t.photo_data_url })
      nextPhotoPath = newlySavedPhoto
    }
    const previousResolvedPhoto = resolveManagedPhotoPath(existing.photo_path)
    const nextResolvedPhoto = resolveManagedPhotoPath(nextPhotoPath)
    const lockFlag = t.is_locked ? 1 : 0

    try {
      runQuery(
        `UPDATE teachers
         SET name = ?, subject = ?, contact = ?, dob = ?, gender = ?, photo_path = ?, coaching_branch = ?, experience = ?, assigned_classes = ?, address = ?, is_locked = ?
         WHERE id = ?`,
        [
          name,
          subject,
          contact,
          optionalTrimmed(t.dob),
          optionalTrimmed(t.gender),
          nextPhotoPath,
          optionalTrimmed(t.coaching_branch),
          optionalTrimmed(t.experience),
          assignedClasses,
          optionalTrimmed(t.address),
          lockFlag,
          id
        ]
      )
    } catch (err) {
      if (newlySavedPhoto) removeManagedPhoto(newlySavedPhoto)
      throw err
    }

    if (previousResolvedPhoto && previousResolvedPhoto !== nextResolvedPhoto) {
      removeManagedPhoto(previousResolvedPhoto)
    }
    return { success: true }
  })

  ipcMain.handle('teachers:lock', (_, rawId) => {
    const id = requireValidId(rawId, 'Teacher ID')
    const existing = queryAll('SELECT id FROM teachers WHERE id = ?', [id])[0]
    if (!existing) {
      throw new Error('Teacher record not found.')
    }
    runQuery('UPDATE teachers SET is_locked = 1 WHERE id = ?', [id])
    return { success: true }
  })

  ipcMain.handle(
    'teachers:markInactive',
    (_, { id: rawId, inactive_month, inactive_reason } = {}) => {
      const id = requireValidId(rawId, 'Teacher ID')
      const existing = queryAll(
        'SELECT id, COALESCE(is_locked, 0) AS is_locked, COALESCE(is_active, 1) AS is_active FROM teachers WHERE id = ?',
        [id]
      )[0]
      if (!existing) {
        throw new Error('Teacher record not found.')
      }
      if (!existing.is_locked) {
        throw new Error(
          'Only locked teacher records can be marked inactive. Please lock the teacher form first.'
        )
      }
      if (!existing.is_active) {
        throw new Error('Teacher is already marked inactive.')
      }
      const monthKey = requireNonEmptyString(inactive_month, 'Inactive Month')
      if (!isValidMonthKey(monthKey)) {
        throw new Error('Inactive Month must use YYYY-MM format.')
      }
      const reason = optionalTrimmed(inactive_reason)
      runQuery(
        'UPDATE teachers SET is_active = 0, inactive_month = ?, inactive_reason = ? WHERE id = ?',
        [monthKey, reason, id]
      )
      return { success: true, inactive_month: monthKey }
    }
  )

  ipcMain.handle('teachers:reactivate', (_, rawId) => {
    const id = requireValidId(rawId, 'Teacher ID')
    const existing = queryAll(
      'SELECT id, COALESCE(is_active, 1) AS is_active FROM teachers WHERE id = ?',
      [id]
    )[0]
    if (!existing) {
      throw new Error('Teacher record not found.')
    }
    if (existing.is_active) {
      throw new Error('Teacher is already active.')
    }
    runQuery(
      'UPDATE teachers SET is_active = 1, inactive_month = NULL, inactive_reason = NULL WHERE id = ?',
      [id]
    )
    return { success: true }
  })

  ipcMain.handle('teachers:delete', (_, rawId) => {
    const id = requireValidId(rawId, 'Teacher ID')
    const existing = queryAll('SELECT photo_path, is_locked FROM teachers WHERE id = ?', [id])[0]
    if (!existing) {
      throw new Error('Teacher record not found.')
    }
    if (existing.is_locked) {
      throw new Error('Teacher record is locked and cannot be deleted.')
    }
    // Preserve branch on any legacy/direct-API activity row still missing coaching_branch before FK sets teacher_id = NULL
    runTransaction(() => {
      runQuery(
        `UPDATE daily_activities
         SET coaching_branch = (SELECT coaching_branch FROM teachers WHERE id = ?)
         WHERE teacher_id = ? AND (coaching_branch IS NULL OR coaching_branch = '')`,
        [id, id],
        { skipSave: true }
      )
      runQuery('DELETE FROM teachers WHERE id = ?', [id], { skipSave: true })
    })
    if (existing.photo_path) {
      removeManagedPhoto(existing.photo_path)
    }
    return { success: true }
  })

  // --- 3. COURSE-WISE FEE SETTINGS ---
  ipcMain.handle('courseFees:getAll', () => {
    const rows = queryAll('SELECT course, monthly_fee, yearly_fee FROM course_fees')
    const byCourse = new Map(rows.map((r) => [r.course, r]))
    return COURSES.map(
      (course) => byCourse.get(course) || { course, monthly_fee: 0, yearly_fee: 0 }
    )
  })

  ipcMain.handle('courseFees:saveAll', (_, items) => {
    if (!Array.isArray(items)) {
      throw new Error('Course fees payload must be a list.')
    }
    const validated = items.map((item) => ({
      course: requireNonEmptyString(item?.course, 'Course'),
      monthly_fee: requireNonNegativeNumber(item?.monthly_fee, 'Monthly Fee', 0),
      yearly_fee: requireNonNegativeNumber(item?.yearly_fee, 'Yearly Fee', 0)
    }))
    for (const item of validated) {
      runQuery(
        `INSERT INTO course_fees (course, monthly_fee, yearly_fee)
         VALUES (?, ?, ?)
         ON CONFLICT(course)
         DO UPDATE SET monthly_fee = excluded.monthly_fee, yearly_fee = excluded.yearly_fee`,
        [item.course, item.monthly_fee, item.yearly_fee],
        { skipSave: true }
      )
    }
    saveDatabase()
    return { success: true }
  })

  // --- 4. DAILY CLASS ACTIVITY ---
  ipcMain.handle('activities:getByFilter', (_, { date, coaching_branch, class_grade } = {}) => {
    let query = `
      SELECT
        d.id,
        d.date,
        COALESCE(NULLIF(d.coaching_branch, ''), t.coaching_branch) AS coaching_branch,
        d.class_grade,
        d.teacher_id,
        d.topic_studied,
        d.notes,
        t.name AS teacher_name
      FROM daily_activities d 
      LEFT JOIN teachers t ON d.teacher_id = t.id 
      WHERE 1=1
    `
    const params = []
    if (date) {
      query += ' AND d.date = ?'
      params.push(date)
    }
    if (coaching_branch) {
      query += " AND COALESCE(NULLIF(d.coaching_branch, ''), t.coaching_branch) = ?"
      params.push(coaching_branch)
    }
    if (class_grade) {
      query += ' AND d.class_grade = ?'
      params.push(class_grade)
    }
    query += ' ORDER BY d.date DESC, d.id DESC'
    return queryAll(query, params)
  })

  ipcMain.handle('activities:add', (_, a = {}) => {
    const date = requireIsoDate(a.date, 'Activity Date')
    const classGrade = requireNonEmptyString(a.class_grade, 'Class')
    const topicStudied = requireNonEmptyString(a.topic_studied, 'Topic Studied')
    const coachingBranch = optionalTrimmed(a.coaching_branch)
    const notes = optionalTrimmed(a.notes)
    let teacherId = null
    if (a.teacher_id !== null && a.teacher_id !== undefined && a.teacher_id !== '') {
      teacherId = requireValidId(a.teacher_id, 'Teacher ID')
      const teacherRow = queryAll(
        'SELECT id, COALESCE(is_active, 1) AS is_active FROM teachers WHERE id = ?',
        [teacherId]
      )[0]
      if (!teacherRow) {
        throw new Error('Selected teacher was not found.')
      }
      if (!teacherRow.is_active) {
        throw new Error('Cannot log a new activity for an inactive teacher.')
      }
    }

    runQuery(
      'INSERT INTO daily_activities (date, coaching_branch, class_grade, teacher_id, topic_studied, notes) VALUES (?, ?, ?, ?, ?, ?)',
      [date, coachingBranch, classGrade, teacherId, topicStudied, notes]
    )
    return { success: true }
  })

  ipcMain.handle('activities:delete', (_, rawId) => {
    const id = requireValidId(rawId, 'Activity ID')
    const existing = queryAll('SELECT id FROM daily_activities WHERE id = ?', [id])[0]
    if (!existing) {
      throw new Error('Activity log not found.')
    }
    runQuery('DELETE FROM daily_activities WHERE id = ?', [id])
    return { success: true }
  })

  ipcMain.handle(
    'activities:deleteRange',
    (_, { start_date, end_date, coaching_branch, class_grade } = {}) => {
      const startDate = requireIsoDate(start_date, 'From Date')
      const endDate = requireIsoDate(end_date, 'To Date')
      if (startDate > endDate) {
        throw new Error('From Date cannot be after To Date.')
      }
      let where = 'date >= ? AND date <= ?'
      const params = [startDate, endDate]
      if (coaching_branch) {
        where +=
          " AND COALESCE(NULLIF(coaching_branch, ''), (SELECT teachers.coaching_branch FROM teachers WHERE teachers.id = daily_activities.teacher_id)) = ?"
        params.push(coaching_branch)
      }
      if (class_grade) {
        where += ' AND class_grade = ?'
        params.push(class_grade)
      }
      const countRow = queryAll(
        `SELECT COUNT(*) AS count FROM daily_activities WHERE ${where}`,
        params
      )[0]
      runQuery(`DELETE FROM daily_activities WHERE ${where}`, params)
      return { success: true, deletedCount: countRow?.count ?? 0 }
    }
  )

  // --- 5. FEES TRACKER (MONTHLY & YEARLY) ---
  function getFeeStatus({
    fee_frequency = 'Monthly',
    period_key = '',
    class_grade,
    coaching_branch,
    student_status = 'active'
  } = {}) {
    const freq = fee_frequency === 'Yearly' ? 'Yearly' : 'Monthly'
    let query = `
      SELECT 
        s.id AS student_id,
        s.name,
        s.roll_no,
        s.photo_path,
        s.class_grade,
        s.coaching_branch,
        s.academic_session,
        COALESCE(s.fee_frequency, 'Monthly') AS fee_frequency,
        COALESCE(NULLIF(s.fee_amount, 0), s.monthly_fee, 0) AS expected_fee,
        s.monthly_fee,
        s.joining_month,
        COALESCE(s.is_active, 1) AS is_active,
        s.inactive_month,
        s.inactive_reason,
        f.id AS fee_id,
        f.amount_paid,
        f.payment_date,
        f.notes,
        CASE WHEN f.id IS NOT NULL THEN 'Paid' ELSE 'Unpaid' END AS status
      FROM students s
      LEFT JOIN fee_records f 
        ON s.id = f.student_id
        AND f.month_year = ?
        AND COALESCE(f.fee_frequency, 'Monthly') = ?
      WHERE COALESCE(s.fee_frequency, 'Monthly') = ?
    `
    const params = [period_key, freq, freq]
    if (student_status === 'active') {
      query += ' AND COALESCE(s.is_active, 1) = 1'
    } else if (student_status === 'inactive') {
      query += ' AND COALESCE(s.is_active, 1) = 0'
    }
    if (coaching_branch) {
      query += ' AND s.coaching_branch = ?'
      params.push(coaching_branch)
    }
    if (class_grade) {
      query += ' AND s.class_grade = ?'
      params.push(class_grade)
    }
    const rows = queryAll(query, params).sort((a, b) => compareByCourseAndRoll(a, b, 'student_id'))

    if (freq === 'Monthly') {
      const paidRecords = queryAll(
        `SELECT student_id, month_year
         FROM fee_records
         WHERE COALESCE(fee_frequency, 'Monthly') = 'Monthly'`
      )
      const paidByStudent = new Map()
      for (const rec of paidRecords) {
        if (!paidByStudent.has(rec.student_id)) {
          paidByStudent.set(rec.student_id, new Set())
        }
        paidByStudent.get(rec.student_id).add(rec.month_year)
      }

      return rows.map((row) => {
        const dues = computeMonthlyPendingDues({
          academicSession: row.academic_session,
          joiningMonth: row.joining_month,
          expectedFee: row.expected_fee,
          paidMonthKeys: paidByStudent.get(row.student_id) || new Set(),
          isActive: Boolean(row.is_active),
          inactiveMonth: row.inactive_month || ''
        })
        return {
          ...row,
          ...dues
        }
      })
    }

    // Scope Yearly fee view to students enrolled in the selected academic session (keeping legacy blank sessions visible)
    // and match existing payments across session format aliases (e.g., YEARLY:26-27 vs YEARLY:2026-27).
    const selectedSessionText = period_key.startsWith('YEARLY:') ? period_key.slice(7) : ''
    const selectedStartYear = normalizeSessionStartYear(selectedSessionText)
    if (selectedStartYear !== null) {
      const canonicalPeriodKey = `YEARLY:${canonicalizeAcademicSession(selectedSessionText) || `${selectedStartYear}-${String(selectedStartYear + 1).slice(-2)}`}`
      const allYearlyPayments = queryAll(
        `SELECT id AS fee_id, student_id, month_year, amount_paid, payment_date, notes
         FROM fee_records
         WHERE COALESCE(fee_frequency, 'Monthly') = 'Yearly'`
      )
      const matchedByStudent = new Map()
      for (const rec of allYearlyPayments) {
        const recSession =
          typeof rec.month_year === 'string' && rec.month_year.startsWith('YEARLY:')
            ? rec.month_year.slice(7)
            : ''
        if (normalizeSessionStartYear(recSession) !== selectedStartYear) continue
        const existingMatch = matchedByStudent.get(rec.student_id)
        if (!existingMatch || rec.month_year === canonicalPeriodKey) {
          matchedByStudent.set(rec.student_id, rec)
        }
      }

      return rows
        .filter((row) => {
          if (!row.academic_session || !String(row.academic_session).trim()) return true
          const studentStartYear = normalizeSessionStartYear(row.academic_session)
          return studentStartYear === null || studentStartYear === selectedStartYear
        })
        .map((row) => {
          const matched = matchedByStudent.get(row.student_id)
          if (!matched) {
            return {
              ...row,
              fee_id: null,
              amount_paid: null,
              payment_date: null,
              notes: null,
              status: 'Unpaid'
            }
          }
          return {
            ...row,
            fee_id: matched.fee_id,
            amount_paid: matched.amount_paid,
            payment_date: matched.payment_date,
            notes: matched.notes,
            status: 'Paid'
          }
        })
    }

    return rows
  }

  ipcMain.handle('fees:getStatus', (_, filter) => {
    return getFeeStatus(filter)
  })

  ipcMain.handle('fees:getStudentMonthlyHistory', (_, { student_id, start_year, year } = {}) => {
    const studentId = requireValidId(student_id, 'Student ID')
    if (start_year !== undefined && start_year !== null && start_year !== '') {
      const startNum = Number(start_year)
      if (!Number.isInteger(startNum) || startNum < 1900 || startNum > 2200) {
        throw new Error('Invalid academic start year.')
      }
      const fromMonth = `${startNum}-04`
      const toMonth = `${startNum + 1}-03`
      return queryAll(
        `SELECT id AS fee_id, month_year, amount_paid, payment_date, notes
         FROM fee_records
         WHERE student_id = ?
           AND COALESCE(fee_frequency, 'Monthly') = 'Monthly'
           AND month_year >= ?
           AND month_year <= ?
         ORDER BY month_year ASC`,
        [studentId, fromMonth, toMonth]
      )
    }

    const yearNum = Number(year)
    if (!Number.isInteger(yearNum) || yearNum < 1900 || yearNum > 2200) {
      throw new Error('Invalid year.')
    }
    return queryAll(
      `SELECT id AS fee_id, month_year, amount_paid, payment_date, notes
       FROM fee_records
       WHERE student_id = ?
         AND COALESCE(fee_frequency, 'Monthly') = 'Monthly'
         AND month_year LIKE ?
       ORDER BY month_year ASC`,
      [studentId, `${yearNum}-%`]
    )
  })

  ipcMain.handle(
    'fees:markPaid',
    (
      _,
      {
        student_id,
        month_year,
        fee_frequency = 'Monthly',
        amount_paid,
        payment_date,
        notes = ''
      } = {}
    ) => {
      const studentId = requireValidId(student_id, 'Student ID')
      const freq = fee_frequency === 'Yearly' ? 'Yearly' : 'Monthly'
      let monthYear = requireNonEmptyString(month_year, 'Fee Period')
      if (amount_paid === '' || amount_paid === null || amount_paid === undefined) {
        throw new Error('Amount Paid is required.')
      }
      const amountPaid = requireNonNegativeNumber(amount_paid, 'Amount Paid')
      const paymentDate = requireNonEmptyString(payment_date, 'Payment Date')
      const safeNotes = optionalTrimmed(notes)

      const student = queryAll(
        `SELECT id,
                COALESCE(fee_frequency, 'Monthly') AS fee_frequency,
                COALESCE(is_active, 1) AS is_active,
                inactive_month
         FROM students WHERE id = ?`,
        [studentId]
      )[0]
      if (!student) {
        throw new Error('Student record not found.')
      }
      if (student.fee_frequency !== freq) {
        throw new Error(
          `Student is enrolled on a ${student.fee_frequency} fee plan and cannot be recorded as ${freq}.`
        )
      }

      if (freq === 'Monthly') {
        if (!isValidMonthKey(monthYear)) {
          throw new Error('Monthly fee period must use YYYY-MM format.')
        }
        if (
          !student.is_active &&
          isValidMonthKey(student.inactive_month) &&
          monthYear >= student.inactive_month.trim()
        ) {
          throw new Error(
            `Cannot mark fee paid for ${formatMonthKeyLabel(monthYear)} because this student left early in ${formatMonthKeyLabel(student.inactive_month)}.`
          )
        }
      }
      if (freq === 'Yearly') {
        if (!monthYear.startsWith('YEARLY:') || monthYear.length <= 7) {
          throw new Error('Yearly fee period must use YEARLY:<session> format.')
        }
        const canonicalSession = canonicalizeAcademicSession(monthYear.slice(7))
        if (!canonicalSession) {
          throw new Error('Academic Session must be a 1-year session such as 2026-27.')
        }
        monthYear = `YEARLY:${canonicalSession}`

        // Prefer an existing canonical row before reusing any legacy Yearly alias (avoids UNIQUE collisions)
        const existingCanonical = queryAll(
          `SELECT id
           FROM fee_records
           WHERE student_id = ? AND month_year = ?`,
          [studentId, monthYear]
        )[0]
        if (existingCanonical) {
          runQuery(
            `UPDATE fee_records
             SET fee_frequency = 'Yearly', amount_paid = ?, payment_date = ?, notes = ?
             WHERE id = ?`,
            [amountPaid, paymentDate, safeNotes, existingCanonical.id]
          )
          return { success: true }
        }

        const targetStartYear = normalizeSessionStartYear(canonicalSession)
        const existingYearlyRows = queryAll(
          `SELECT id, month_year
           FROM fee_records
           WHERE student_id = ? AND COALESCE(fee_frequency, 'Monthly') = 'Yearly'`,
          [studentId]
        )
        const matchingAlias = existingYearlyRows.find((rec) => {
          const recSession =
            typeof rec.month_year === 'string' && rec.month_year.startsWith('YEARLY:')
              ? rec.month_year.slice(7)
              : ''
          return (
            rec.month_year !== monthYear &&
            normalizeSessionStartYear(recSession) === targetStartYear
          )
        })
        if (matchingAlias) {
          runQuery(
            `UPDATE fee_records
             SET month_year = ?, amount_paid = ?, payment_date = ?, notes = ?
             WHERE id = ?`,
            [monthYear, amountPaid, paymentDate, safeNotes, matchingAlias.id]
          )
          return { success: true }
        }
        if (!student.is_active) {
          throw new Error('Cannot mark yearly fee paid because this student is marked inactive.')
        }
      }

      const existing = queryAll(
        `SELECT id, COALESCE(fee_frequency, 'Monthly') AS fee_frequency
         FROM fee_records
         WHERE student_id = ? AND month_year = ?`,
        [studentId, monthYear]
      )[0]
      if (existing && (existing.fee_frequency === 'Monthly' || /^\d{4}-\d{2}$/.test(monthYear))) {
        throw new Error('Monthly fee for this month is already marked paid and cannot be updated.')
      }

      runQuery(
        `INSERT INTO fee_records (student_id, month_year, fee_frequency, amount_paid, payment_date, notes)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(student_id, month_year) 
         DO UPDATE SET
           fee_frequency = excluded.fee_frequency,
           amount_paid = excluded.amount_paid,
           payment_date = excluded.payment_date,
           notes = excluded.notes`,
        [studentId, monthYear, freq, amountPaid, paymentDate, safeNotes]
      )
      return { success: true }
    }
  )

  // --- 6. BRANDING LOGO ---
  ipcMain.handle('settings:getLogo', () => {
    const row = queryAll("SELECT value FROM app_settings WHERE key = 'institute_logo_path'")[0]
    return readManagedPhotoAsDataUrl(row?.value)
  })

  ipcMain.handle('settings:saveLogo', (_, dataUrl) => {
    const existing = queryAll("SELECT value FROM app_settings WHERE key = 'institute_logo_path'")[0]
    const savedPath = savePhotoFromDataUrl({ category: 'branding', dataUrl })
    try {
      runQuery(
        `INSERT INTO app_settings (key, value) VALUES ('institute_logo_path', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [savedPath]
      )
    } catch (err) {
      if (savedPath) removeManagedPhoto(savedPath)
      throw err
    }
    const previousResolved = resolveManagedPhotoPath(existing?.value)
    const nextResolved = resolveManagedPhotoPath(savedPath)
    if (previousResolved && previousResolved !== nextResolved) {
      removeManagedPhoto(previousResolved)
    }
    return { success: true, dataUrl }
  })

  ipcMain.handle('settings:resetLogo', () => {
    const existing = queryAll("SELECT value FROM app_settings WHERE key = 'institute_logo_path'")[0]
    runQuery("DELETE FROM app_settings WHERE key = 'institute_logo_path'")
    if (existing?.value) {
      removeManagedPhoto(existing.value)
    }
    return { success: true }
  })

  // --- 7. PRINT ADMISSION FORM TO PDF ---
  ipcMain.handle('pdf:saveAdmissionForm', async (event, { defaultFileName } = {}) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return { success: false }

    const { filePath } = await dialog.showSaveDialog(win, {
      title: 'Save Admission Form as PDF',
      defaultPath: defaultFileName || `admission-form-${getLocalDateIso()}.pdf`,
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }]
    })

    if (!filePath) return { success: false }

    const pdfBuffer = await win.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4'
    })
    try {
      writeFileAtomically(filePath, pdfBuffer)
    } catch (err) {
      if (err && ['EBUSY', 'EACCES', 'EPERM'].includes(err.code)) {
        throw new Error(
          'Could not save PDF because the file is open in another program or write-protected. Close it or choose a different file name.',
          { cause: err }
        )
      }
      throw err
    }
    return { success: true, path: filePath }
  })

  // --- 8. BACKUP DATABASE + PHOTOS + LOGO (.zip) ---
  ipcMain.handle('db:backup', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const dialogOptions = {
      title: 'Backup Lakshya Classes Data (Database, Photos & Logo)',
      defaultPath: `lakshya-backup-${getLocalDateIso()}.zip`,
      filters: [{ name: 'Backup Archive (ZIP)', extensions: ['zip'] }]
    }
    const { filePath } = win
      ? await dialog.showSaveDialog(win, dialogOptions)
      : await dialog.showSaveDialog(dialogOptions)

    if (filePath) {
      saveDatabase()
      const { photoCount } = writeBackupArchive({
        outputPath: filePath,
        dbPath: getDbPath(),
        photosRoot: getPhotosRoot(),
        categories: PHOTO_CATEGORIES
      })
      return { success: true, path: filePath, photoCount }
    }
    return { success: false }
  })
}
