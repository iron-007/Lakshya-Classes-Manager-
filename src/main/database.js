import initSqlJs from 'sql.js'
import { app } from 'electron'
import path from 'path'
import fs from 'fs'
import { createRequire } from 'module'
import { parseAnyAutoRollNo } from '../shared/rollNumbers'

let db = null

export const PHOTO_CATEGORIES = ['students', 'teachers', 'branding']

export function getDbPath() {
  return path.join(app.getPath('userData'), 'school_data.db')
}

export function getPhotosRoot() {
  return path.resolve(app.getPath('userData'), 'photos')
}

function isStrictlyInside(parentDir, targetPath) {
  const relative = path.relative(parentDir, targetPath)
  return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative)
}

function extractLegacyManagedRelativePath(filePath) {
  const match = filePath
    .replace(/\\/g, '/')
    .match(/\/photos\/(students|teachers|branding)\/([^/]+)$/i)
  if (!match) return null
  const category = match[1].toLowerCase()
  const filename = match[2]
  if (!filename || filename === '.' || filename === '..') return null
  return `${category}/${filename}`
}

export function resolveManagedPhotoPath(storedPath) {
  if (!storedPath || typeof storedPath !== 'string') return null
  const photosRoot = getPhotosRoot()
  const trimmed = storedPath.trim()
  if (!trimmed) return null

  const isAbsolute = path.isAbsolute(trimmed) || /^[a-zA-Z]:/.test(trimmed)
  if (!isAbsolute) {
    const candidate = path.resolve(photosRoot, trimmed)
    return isStrictlyInside(photosRoot, candidate) ? candidate : null
  }

  const resolved = path.resolve(trimmed)
  if (isStrictlyInside(photosRoot, resolved)) {
    return resolved
  }

  const legacyRel = extractLegacyManagedRelativePath(trimmed)
  if (!legacyRel) return null
  const fallback = path.resolve(photosRoot, legacyRel)
  return isStrictlyInside(photosRoot, fallback) ? fallback : null
}

export function toStoredPhotoPath(filePath) {
  if (!filePath || typeof filePath !== 'string') return null
  const photosRoot = getPhotosRoot()
  const resolved = resolveManagedPhotoPath(filePath)
  if (!resolved) return null
  const relative = path.relative(photosRoot, resolved)
  return isStrictlyInside(photosRoot, resolved) ? relative.split(path.sep).join('/') : null
}

function resolveSqlWasmBinary() {
  const candidates = []
  if (app.isPackaged) {
    candidates.push(
      path.join(
        process.resourcesPath,
        'app.asar.unpacked',
        'node_modules',
        'sql.js',
        'dist',
        'sql-wasm.wasm'
      )
    )
  }
  candidates.push(path.join(app.getAppPath(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'))
  try {
    const req = createRequire(import.meta.url)
    candidates.push(path.join(path.dirname(req.resolve('sql.js')), 'sql-wasm.wasm'))
  } catch {
    // Standard candidate paths above cover dev and packaged layouts
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return fs.readFileSync(candidate)
    }
  }
  throw new Error(`Could not locate sql-wasm.wasm. Checked:\n${candidates.join('\n')}`)
}

export const COURSES = [
  'Class 6',
  'Class 7',
  'Class 8',
  'Class 9',
  'Class 10',
  'Class 11',
  'Class 12',
  'Jee Mains/Advance'
]

const STUDENT_MIGRATION_COLUMNS = [
  ['dob', 'TEXT'],
  ['age', 'INTEGER'],
  ['gender', 'TEXT'],
  ['photo_path', 'TEXT'],
  ['school_name', 'TEXT'],
  ['coaching_branch', 'TEXT'],
  ['academic_session', 'TEXT'],
  ['admission_date', 'TEXT'],
  ['fee_frequency', "TEXT NOT NULL DEFAULT 'Monthly'"],
  ['fee_amount', 'REAL NOT NULL DEFAULT 0'],
  ['joining_month', 'TEXT'],
  ['parent_name', 'TEXT'],
  ['whatsapp_number', 'TEXT'],
  ['address', 'TEXT'],
  ['is_locked', 'INTEGER NOT NULL DEFAULT 0'],
  ['is_active', 'INTEGER NOT NULL DEFAULT 1'],
  ['inactive_month', 'TEXT'],
  ['inactive_reason', 'TEXT']
]

const TEACHER_MIGRATION_COLUMNS = [
  ['dob', 'TEXT'],
  ['gender', 'TEXT'],
  ['photo_path', 'TEXT'],
  ['coaching_branch', 'TEXT'],
  ['experience', 'TEXT'],
  ['assigned_classes', 'TEXT'],
  ['address', 'TEXT'],
  ['is_locked', 'INTEGER NOT NULL DEFAULT 0'],
  ['is_active', 'INTEGER NOT NULL DEFAULT 1'],
  ['inactive_month', 'TEXT'],
  ['inactive_reason', 'TEXT']
]

const FEE_RECORD_MIGRATION_COLUMNS = [
  ['fee_frequency', "TEXT NOT NULL DEFAULT 'Monthly'"],
  ['notes', 'TEXT']
]

const ACTIVITY_MIGRATION_COLUMNS = [['coaching_branch', 'TEXT']]

// Helper to ensure missing columns are added safely to existing SQLite tables
function ensureTableColumns(tableName, columns) {
  const existingCols = new Set(queryAll(`PRAGMA table_info(${tableName})`).map((col) => col.name))
  for (const [colName, colDef] of columns) {
    if (!existingCols.has(colName)) {
      db.run(`ALTER TABLE ${tableName} ADD COLUMN ${colName} ${colDef};`)
    }
  }
}

// Helper to ensure photo storage directories exist for students, teachers, and branding
function ensurePhotoDirectories() {
  const photosRoot = getPhotosRoot()
  for (const category of PHOTO_CATEGORIES) {
    fs.mkdirSync(path.join(photosRoot, category), { recursive: true })
  }
}

// Helper to persist in-memory SQLite changes atomically to disk
export function saveDatabase() {
  if (!db) return
  const dbPath = getDbPath()
  const data = Buffer.from(db.export())
  fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  const tempPath = `${dbPath}.${process.pid}.tmp`
  let fd = null
  let renamed = false
  try {
    fd = fs.openSync(tempPath, 'w')
    fs.writeFileSync(fd, data)
    fs.fsyncSync(fd)
    fs.closeSync(fd)
    fd = null
    fs.renameSync(tempPath, dbPath)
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

function migrateLegacyPhotoPaths() {
  const tables = [
    { table: 'students', idCol: 'id', pathCol: 'photo_path' },
    { table: 'teachers', idCol: 'id', pathCol: 'photo_path' }
  ]
  for (const { table, idCol, pathCol } of tables) {
    const rows = queryAll(
      `SELECT ${idCol} AS id, ${pathCol} AS photo_path FROM ${table} WHERE ${pathCol} IS NOT NULL AND ${pathCol} != ''`
    )
    for (const row of rows) {
      const normalized = toStoredPhotoPath(row.photo_path)
      if (normalized && normalized !== row.photo_path) {
        db.run(`UPDATE ${table} SET ${pathCol} = ? WHERE ${idCol} = ?`, [normalized, row.id])
      }
    }
  }

  const logoRow = queryAll("SELECT value FROM app_settings WHERE key = 'institute_logo_path'")[0]
  if (logoRow?.value) {
    const normalizedLogo = toStoredPhotoPath(logoRow.value)
    if (normalizedLogo && normalizedLogo !== logoRow.value) {
      db.run("UPDATE app_settings SET value = ? WHERE key = 'institute_logo_path'", [
        normalizedLogo
      ])
    }
  }
}

function seedRollCountersFromStudents() {
  const rows = queryAll("SELECT roll_no FROM students WHERE roll_no IS NOT NULL AND roll_no != ''")
  const maxByPrefix = new Map()
  for (const row of rows) {
    const parsed = parseAnyAutoRollNo(row.roll_no)
    if (!parsed) continue
    const prev = maxByPrefix.get(parsed.prefix) || 0
    if (parsed.seq > prev) {
      maxByPrefix.set(parsed.prefix, parsed.seq)
    }
  }
  for (const [prefix, seq] of maxByPrefix.entries()) {
    db.run(
      `INSERT INTO roll_counters (prefix, last_seq)
       VALUES (?, ?)
       ON CONFLICT(prefix)
       DO UPDATE SET last_seq = MAX(roll_counters.last_seq, excluded.last_seq)`,
      [prefix, seq]
    )
  }
}

export async function initDatabase() {
  const wasmBinary = resolveSqlWasmBinary()
  const SQL = await initSqlJs({ wasmBinary })
  const dbPath = getDbPath()
  const loadedExisting = fs.existsSync(dbPath)

  try {
    if (loadedExisting) {
      const fileBuffer = fs.readFileSync(dbPath)
      db = new SQL.Database(fileBuffer)
      const checkRow = queryAll('PRAGMA quick_check;')[0]
      const checkVal = checkRow ? Object.values(checkRow)[0] : null
      if (checkVal !== 'ok') {
        throw new Error(`Database integrity check failed (${checkVal || 'unknown'}).`)
      }
    } else {
      db = new SQL.Database()
    }

    ensurePhotoDirectories()

    db.run('PRAGMA foreign_keys = ON;')

    db.run(`
    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      roll_no TEXT NOT NULL,
      dob TEXT,
      age INTEGER,
      gender TEXT,
      photo_path TEXT,
      school_name TEXT,
      class_grade TEXT NOT NULL,
      coaching_branch TEXT,
      academic_session TEXT,
      admission_date TEXT,
      fee_frequency TEXT NOT NULL DEFAULT 'Monthly',
      monthly_fee REAL NOT NULL DEFAULT 0,
      fee_amount REAL NOT NULL DEFAULT 0,
      joining_month TEXT,
      parent_name TEXT,
      contact TEXT,
      whatsapp_number TEXT,
      address TEXT,
      is_locked INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      inactive_month TEXT,
      inactive_reason TEXT
    );

    CREATE TABLE IF NOT EXISTS teachers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      subject TEXT NOT NULL,
      contact TEXT,
      dob TEXT,
      gender TEXT,
      photo_path TEXT,
      coaching_branch TEXT,
      experience TEXT,
      assigned_classes TEXT,
      address TEXT,
      is_locked INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      inactive_month TEXT,
      inactive_reason TEXT
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS daily_activities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      coaching_branch TEXT,
      class_grade TEXT NOT NULL,
      teacher_id INTEGER,
      topic_studied TEXT NOT NULL,
      notes TEXT,
      FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS fee_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      month_year TEXT NOT NULL,
      fee_frequency TEXT NOT NULL DEFAULT 'Monthly',
      amount_paid REAL NOT NULL,
      payment_date TEXT NOT NULL,
      notes TEXT,
      UNIQUE(student_id, month_year),
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS course_fees (
      course TEXT PRIMARY KEY,
      monthly_fee REAL NOT NULL DEFAULT 0,
      yearly_fee REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS roll_counters (
      prefix TEXT PRIMARY KEY,
      last_seq INTEGER NOT NULL DEFAULT 0
    );
  `)

    // Safe startup migrations for existing databases
    ensureTableColumns('students', STUDENT_MIGRATION_COLUMNS)
    ensureTableColumns('teachers', TEACHER_MIGRATION_COLUMNS)
    ensureTableColumns('daily_activities', ACTIVITY_MIGRATION_COLUMNS)
    ensureTableColumns('fee_records', FEE_RECORD_MIGRATION_COLUMNS)

    // Backfill fee_amount from legacy monthly_fee for existing student rows
    db.run('UPDATE students SET fee_amount = monthly_fee WHERE fee_amount = 0 AND monthly_fee > 0;')

    // Backfill daily_activities.coaching_branch from assigned teacher when missing
    db.run(`
    UPDATE daily_activities
    SET coaching_branch = (
      SELECT teachers.coaching_branch
      FROM teachers
      WHERE teachers.id = daily_activities.teacher_id
    )
    WHERE (coaching_branch IS NULL OR coaching_branch = '')
      AND teacher_id IS NOT NULL;
  `)

    // Merge legacy JEE Mains / JEE Advanced entries into Jee Mains/Advance
    db.run(
      "UPDATE students SET class_grade = 'Jee Mains/Advance' WHERE class_grade IN ('JEE Mains', 'JEE Advanced');"
    )
    db.run(
      "UPDATE daily_activities SET class_grade = 'Jee Mains/Advance' WHERE class_grade IN ('JEE Mains', 'JEE Advanced');"
    )
    db.run(`
    INSERT OR IGNORE INTO course_fees (course, monthly_fee, yearly_fee)
    SELECT 'Jee Mains/Advance', monthly_fee, yearly_fee
    FROM course_fees
    WHERE course IN ('JEE Mains', 'JEE Advanced')
      AND (monthly_fee > 0 OR yearly_fee > 0)
    ORDER BY CASE course WHEN 'JEE Mains' THEN 0 ELSE 1 END
    LIMIT 1;
  `)
    db.run("DELETE FROM course_fees WHERE course IN ('JEE Mains', 'JEE Advanced');")

    // Normalize legacy absolute photo paths to portable relative paths inside photosRoot
    migrateLegacyPhotoPaths()

    // Seed roll-number counters from any existing auto-formatted student roll numbers
    seedRollCountersFromStudents()

    // Seed default course-wise fee entries for all supported courses
    for (const course of COURSES) {
      db.run(
        'INSERT OR IGNORE INTO course_fees (course, monthly_fee, yearly_fee) VALUES (?, 0, 0);',
        [course]
      )
    }

    saveDatabase()
    return db
  } catch (err) {
    if (db) {
      try {
        db.close()
      } catch {
        // Ignore close error while handling startup failure
      }
      db = null
    }
    throw err
  }
}

// Helper functions to run queries cleanly
export function queryAll(sql, params = []) {
  const stmt = db.prepare(sql)
  try {
    stmt.bind(params)
    const rows = []
    while (stmt.step()) {
      rows.push(stmt.getAsObject())
    }
    return rows
  } finally {
    stmt.free()
  }
}

export function runQuery(sql, params = [], options = {}) {
  db.run(sql, params)
  if (!options.skipSave) {
    saveDatabase()
  }
}

export function runTransaction(fn) {
  db.run('BEGIN;')
  let result
  try {
    result = fn()
    db.run('COMMIT;')
  } catch (err) {
    try {
      db.run('ROLLBACK;')
    } catch {
      // Ignore rollback errors if SQLite already rolled back
    }
    throw err
  }
  saveDatabase()
  return result
}

export function getPhotosDir(category) {
  const safeCategory = PHOTO_CATEGORIES.includes(category) ? category : 'students'
  const dirPath = path.join(getPhotosRoot(), safeCategory)
  fs.mkdirSync(dirPath, { recursive: true })
  return dirPath
}
