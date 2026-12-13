import { app, BrowserWindow, ipcMain, dialog } from 'electron'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { queryAll, runQuery, getDbPath, getPhotosDir, saveDatabase, COURSES } from './database'
import { computeMonthlyPendingDues, getLocalDateIso } from '../shared/academicMonths'

const PHOTOS_ROOT = path.resolve(app.getPath('userData'), 'photos')

function isManagedPhotoPath(filePath) {
  if (!filePath || typeof filePath !== 'string') return false
  const resolved = path.resolve(filePath)
  const relative = path.relative(PHOTOS_ROOT, resolved)
  return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative)
}

function removeManagedPhoto(filePath) {
  if (!isManagedPhotoPath(filePath)) return
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath)
    }
  } catch {
    // Ignore cleanup failures so record operations still complete
  }
}

function savePhotoFromDataUrl({ category, dataUrl }) {
  if (!dataUrl || typeof dataUrl !== 'string') return null
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i)
  if (!match) {
    throw new Error('Only PNG and JPG/JPEG images are supported for passport photos.')
  }
  const ext = match[1].toLowerCase() === 'png' ? 'png' : 'jpg'
  const buffer = Buffer.from(match[2], 'base64')
  const safeCategory =
    category === 'teachers' || category === 'branding' ? category : 'students'
  const targetDir = getPhotosDir(safeCategory)
  const fileName = `${safeCategory}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`
  const targetPath = path.join(targetDir, fileName)
  fs.writeFileSync(targetPath, buffer)
  return targetPath
}

function toNumber(val, fallback = 0) {
  const num = Number(val)
  return Number.isFinite(num) ? num : fallback
}

export function registerIpcHandlers() {
  // --- 0. PHOTOS ---
  ipcMain.handle('photos:save', (_, payload) => {
    const savedPath = savePhotoFromDataUrl(payload)
    return { success: true, path: savedPath }
  })

  ipcMain.handle('photos:read', (_, filePath) => {
    if (!isManagedPhotoPath(filePath) || !fs.existsSync(filePath)) {
      return null
    }
    const ext = path.extname(filePath).toLowerCase()
    const mime = ext === '.png' ? 'image/png' : 'image/jpeg'
    const base64 = fs.readFileSync(filePath).toString('base64')
    return `data:${mime};base64,${base64}`
  })

  // --- 1. STUDENTS ---
  ipcMain.handle('students:getAll', () => {
    return queryAll('SELECT * FROM students ORDER BY class_grade, roll_no')
  })

  ipcMain.handle('students:add', (_, s) => {
    const feeFrequency = s.fee_frequency === 'Yearly' ? 'Yearly' : 'Monthly'
    const feeAmount = toNumber(s.fee_amount ?? s.monthly_fee, 0)
    const legacyMonthlyFee = feeFrequency === 'Monthly' ? feeAmount : 0
    const joiningMonth = feeFrequency === 'Monthly' ? s.joining_month || 'April' : null

    runQuery(
      `INSERT INTO students (
        name, roll_no, dob, age, gender, photo_path, school_name,
        class_grade, coaching_branch, academic_session, admission_date, fee_frequency,
        monthly_fee, fee_amount, joining_month, parent_name, contact, whatsapp_number, address, is_locked
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        s.name,
        s.roll_no,
        s.dob || null,
        s.age !== '' && s.age !== null && s.age !== undefined ? toNumber(s.age, null) : null,
        s.gender || null,
        s.photo_path || null,
        s.school_name || null,
        s.class_grade,
        s.coaching_branch || null,
        s.academic_session || null,
        s.admission_date || null,
        feeFrequency,
        legacyMonthlyFee,
        feeAmount,
        joiningMonth,
        s.parent_name || null,
        s.contact || null,
        s.whatsapp_number || null,
        s.address || null,
        s.is_locked ? 1 : 0
      ]
    )
    return { success: true }
  })

  ipcMain.handle('students:update', (_, s) => {
    const existing = queryAll('SELECT photo_path, is_locked FROM students WHERE id = ?', [s.id])[0]
    if (!existing) {
      throw new Error('Student record not found.')
    }
    if (existing.is_locked) {
      throw new Error('Student record is locked and cannot be updated.')
    }

    const feeFrequency = s.fee_frequency === 'Yearly' ? 'Yearly' : 'Monthly'
    const feeAmount = toNumber(s.fee_amount ?? s.monthly_fee, 0)
    const legacyMonthlyFee = feeFrequency === 'Monthly' ? feeAmount : 0
    const joiningMonth = feeFrequency === 'Monthly' ? s.joining_month || 'April' : null

    runQuery(
      `UPDATE students SET
        name = ?, roll_no = ?, dob = ?, age = ?, gender = ?, photo_path = ?,
        school_name = ?, class_grade = ?, coaching_branch = ?, academic_session = ?, admission_date = ?,
        fee_frequency = ?, monthly_fee = ?, fee_amount = ?, joining_month = ?, parent_name = ?,
        contact = ?, whatsapp_number = ?, address = ?
       WHERE id = ?`,
      [
        s.name,
        s.roll_no,
        s.dob || null,
        s.age !== '' && s.age !== null && s.age !== undefined ? toNumber(s.age, null) : null,
        s.gender || null,
        s.photo_path || null,
        s.school_name || null,
        s.class_grade,
        s.coaching_branch || null,
        s.academic_session || null,
        s.admission_date || null,
        feeFrequency,
        legacyMonthlyFee,
        feeAmount,
        joiningMonth,
        s.parent_name || null,
        s.contact || null,
        s.whatsapp_number || null,
        s.address || null,
        s.id
      ]
    )

    if (existing.photo_path && existing.photo_path !== s.photo_path) {
      removeManagedPhoto(existing.photo_path)
    }
    return { success: true }
  })

  ipcMain.handle('students:lock', (_, id) => {
    runQuery('UPDATE students SET is_locked = 1 WHERE id = ?', [id])
    return { success: true }
  })

  ipcMain.handle('students:delete', (_, id) => {
    const existing = queryAll('SELECT photo_path FROM students WHERE id = ?', [id])[0]
    runQuery('DELETE FROM students WHERE id = ?', [id])
    if (existing?.photo_path) {
      removeManagedPhoto(existing.photo_path)
    }
    return { success: true }
  })

  // --- 2. TEACHERS ---
  ipcMain.handle('teachers:getAll', () => {
    return queryAll('SELECT * FROM teachers ORDER BY name')
  })

  ipcMain.handle('teachers:add', (_, t) => {
    const assignedClasses = Array.isArray(t.assigned_classes)
      ? JSON.stringify(t.assigned_classes)
      : t.assigned_classes || null

    runQuery(
      `INSERT INTO teachers (name, subject, contact, dob, gender, photo_path, coaching_branch, experience, assigned_classes, address, is_locked)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        t.name,
        t.subject,
        t.contact || null,
        t.dob || null,
        t.gender || null,
        t.photo_path || null,
        t.coaching_branch || null,
        t.experience || null,
        assignedClasses,
        t.address || null,
        t.is_locked ? 1 : 0
      ]
    )
    return { success: true }
  })

  ipcMain.handle('teachers:update', (_, t) => {
    const existing = queryAll('SELECT photo_path, is_locked FROM teachers WHERE id = ?', [t.id])[0]
    if (!existing) {
      throw new Error('Teacher record not found.')
    }
    if (existing.is_locked) {
      throw new Error('Teacher record is locked and cannot be updated.')
    }

    const assignedClasses = Array.isArray(t.assigned_classes)
      ? JSON.stringify(t.assigned_classes)
      : t.assigned_classes || null

    runQuery(
      `UPDATE teachers
       SET name = ?, subject = ?, contact = ?, dob = ?, gender = ?, photo_path = ?, coaching_branch = ?, experience = ?, assigned_classes = ?, address = ?
       WHERE id = ?`,
      [
        t.name,
        t.subject,
        t.contact || null,
        t.dob || null,
        t.gender || null,
        t.photo_path || null,
        t.coaching_branch || null,
        t.experience || null,
        assignedClasses,
        t.address || null,
        t.id
      ]
    )
    if (existing.photo_path && existing.photo_path !== t.photo_path) {
      removeManagedPhoto(existing.photo_path)
    }
    return { success: true }
  })

  ipcMain.handle('teachers:lock', (_, id) => {
    runQuery('UPDATE teachers SET is_locked = 1 WHERE id = ?', [id])
    return { success: true }
  })

  ipcMain.handle('teachers:delete', (_, id) => {
    const existing = queryAll('SELECT photo_path FROM teachers WHERE id = ?', [id])[0]
    runQuery('DELETE FROM teachers WHERE id = ?', [id])
    if (existing?.photo_path) {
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
    for (const item of items) {
      runQuery(
        `INSERT INTO course_fees (course, monthly_fee, yearly_fee)
         VALUES (?, ?, ?)
         ON CONFLICT(course)
         DO UPDATE SET monthly_fee = excluded.monthly_fee, yearly_fee = excluded.yearly_fee`,
        [item.course, toNumber(item.monthly_fee, 0), toNumber(item.yearly_fee, 0)]
      )
    }
    return { success: true }
  })

  // --- 4. DAILY CLASS ACTIVITY ---
  ipcMain.handle('activities:getByFilter', (_, { date, coaching_branch, class_grade }) => {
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

  ipcMain.handle('activities:add', (_, a) => {
    runQuery(
      'INSERT INTO daily_activities (date, coaching_branch, class_grade, teacher_id, topic_studied, notes) VALUES (?, ?, ?, ?, ?, ?)',
      [
        a.date,
        a.coaching_branch || null,
        a.class_grade,
        a.teacher_id || null,
        a.topic_studied,
        a.notes
      ]
    )
    return { success: true }
  })

  ipcMain.handle('activities:delete', (_, id) => {
    runQuery('DELETE FROM daily_activities WHERE id = ?', [id])
    return { success: true }
  })

  ipcMain.handle(
    'activities:deleteRange',
    (_, { start_date, end_date, coaching_branch, class_grade }) => {
      if (!start_date || !end_date) {
        throw new Error('Both From Date and To Date are required.')
      }
      if (start_date > end_date) {
        throw new Error('From Date cannot be after To Date.')
      }
      let where = 'date >= ? AND date <= ?'
      const params = [start_date, end_date]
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
  function getFeeStatus({ fee_frequency = 'Monthly', period_key = '', class_grade, coaching_branch }) {
    const freq = fee_frequency === 'Yearly' ? 'Yearly' : 'Monthly'
    let query = `
      SELECT 
        s.id AS student_id,
        s.name,
        s.roll_no,
        s.class_grade,
        s.coaching_branch,
        s.academic_session,
        COALESCE(s.fee_frequency, 'Monthly') AS fee_frequency,
        COALESCE(NULLIF(s.fee_amount, 0), s.monthly_fee, 0) AS expected_fee,
        s.monthly_fee,
        s.joining_month,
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
    if (coaching_branch) {
      query += ' AND s.coaching_branch = ?'
      params.push(coaching_branch)
    }
    if (class_grade) {
      query += ' AND s.class_grade = ?'
      params.push(class_grade)
    }
    query += ' ORDER BY s.class_grade, s.roll_no'
    const rows = queryAll(query, params)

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
          paidMonthKeys: paidByStudent.get(row.student_id) || new Set()
        })
        return {
          ...row,
          ...dues
        }
      })
    }

    return rows
  }

  ipcMain.handle('fees:getStatus', (_, filter) => {
    return getFeeStatus(filter)
  })

  ipcMain.handle('fees:getMonthlyStatus', (_, { month_year, class_grade, coaching_branch }) => {
    return getFeeStatus({
      fee_frequency: 'Monthly',
      period_key: month_year,
      class_grade,
      coaching_branch
    })
  })

  ipcMain.handle('fees:getStudentMonthlyHistory', (_, { student_id, start_year, year }) => {
    if (start_year !== undefined && start_year !== null && start_year !== '') {
      const startNum = Number(start_year)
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
        [student_id, fromMonth, toMonth]
      )
    }

    return queryAll(
      `SELECT id AS fee_id, month_year, amount_paid, payment_date, notes
       FROM fee_records
       WHERE student_id = ?
         AND COALESCE(fee_frequency, 'Monthly') = 'Monthly'
         AND month_year LIKE ?
       ORDER BY month_year ASC`,
      [student_id, `${year}-%`]
    )
  })

  ipcMain.handle(
    'fees:markPaid',
    (_, { student_id, month_year, fee_frequency = 'Monthly', amount_paid, payment_date, notes = '' }) => {
      const freq = fee_frequency === 'Yearly' ? 'Yearly' : 'Monthly'
      if (freq === 'Monthly') {
        const existing = queryAll(
          `SELECT id FROM fee_records
           WHERE student_id = ? AND month_year = ? AND COALESCE(fee_frequency, 'Monthly') = 'Monthly'`,
          [student_id, month_year]
        )
        if (existing.length > 0) {
          throw new Error('Monthly fee for this month is already marked paid and cannot be updated.')
        }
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
        [student_id, month_year, freq, toNumber(amount_paid, 0), payment_date, notes || null]
      )
      return { success: true }
    }
  )

  // --- 6. BRANDING LOGO ---
  ipcMain.handle('settings:getLogo', () => {
    const row = queryAll("SELECT value FROM app_settings WHERE key = 'institute_logo_path'")[0]
    const filePath = row?.value
    if (!filePath || !isManagedPhotoPath(filePath) || !fs.existsSync(filePath)) {
      return null
    }
    const ext = path.extname(filePath).toLowerCase()
    const mime = ext === '.png' ? 'image/png' : 'image/jpeg'
    const base64 = fs.readFileSync(filePath).toString('base64')
    return `data:${mime};base64,${base64}`
  })

  ipcMain.handle('settings:saveLogo', (_, dataUrl) => {
    const existing = queryAll("SELECT value FROM app_settings WHERE key = 'institute_logo_path'")[0]
    const savedPath = savePhotoFromDataUrl({ category: 'branding', dataUrl })
    runQuery(
      `INSERT INTO app_settings (key, value) VALUES ('institute_logo_path', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [savedPath]
    )
    if (existing?.value && existing.value !== savedPath) {
      removeManagedPhoto(existing.value)
    }
    return { success: true, dataUrl }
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
    fs.writeFileSync(filePath, pdfBuffer)
    return { success: true, path: filePath }
  })

  // --- 8. BACKUP DATABASE ---
  ipcMain.handle('db:backup', async () => {
    const { filePath } = await dialog.showSaveDialog({
      title: 'Backup Student Database',
      defaultPath: `school-backup-${getLocalDateIso()}.db`,
      filters: [{ name: 'SQLite Database', extensions: ['db'] }]
    })
    if (filePath) {
      saveDatabase()
      fs.copyFileSync(getDbPath(), filePath)
      return { success: true, path: filePath }
    }
    return { success: false }
  })
}