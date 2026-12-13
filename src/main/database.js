import initSqlJs from 'sql.js'
import { app } from 'electron'
import path from 'path'
import fs from 'fs'

const dbPath = path.join(app.getPath('userData'), 'school_data.db')
const photosRoot = path.join(app.getPath('userData'), 'photos')
let db = null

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
  ['is_locked', 'INTEGER NOT NULL DEFAULT 0']
]

const TEACHER_MIGRATION_COLUMNS = [
  ['dob', 'TEXT'],
  ['gender', 'TEXT'],
  ['photo_path', 'TEXT'],
  ['coaching_branch', 'TEXT'],
  ['experience', 'TEXT'],
  ['assigned_classes', 'TEXT'],
  ['address', 'TEXT'],
  ['is_locked', 'INTEGER NOT NULL DEFAULT 0']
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
  fs.mkdirSync(path.join(photosRoot, 'students'), { recursive: true })
  fs.mkdirSync(path.join(photosRoot, 'teachers'), { recursive: true })
  fs.mkdirSync(path.join(photosRoot, 'branding'), { recursive: true })
}

// Helper to persist in-memory SQLite changes to disk
export function saveDatabase() {
  if (!db) return
  const data = db.export()
  fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  fs.writeFileSync(dbPath, Buffer.from(data))
}

export async function initDatabase() {
  const SQL = await initSqlJs()

  if (fs.existsSync(dbPath)) {
    const fileBuffer = fs.readFileSync(dbPath)
    db = new SQL.Database(fileBuffer)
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
      is_locked INTEGER NOT NULL DEFAULT 0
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
      is_locked INTEGER NOT NULL DEFAULT 0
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
    LIMIT 1;
  `)
  db.run(
    "DELETE FROM course_fees WHERE course IN ('JEE Mains', 'JEE Advanced');"
  )

  // Seed default course-wise fee entries for all supported courses
  for (const course of COURSES) {
    db.run('INSERT OR IGNORE INTO course_fees (course, monthly_fee, yearly_fee) VALUES (?, 0, 0);', [
      course
    ])
  }

  saveDatabase()
  return db
}

// Helper functions to run queries cleanly
export function queryAll(sql, params = []) {
  const stmt = db.prepare(sql)
  stmt.bind(params)
  const rows = []
  while (stmt.step()) {
    rows.push(stmt.getAsObject())
  }
  stmt.free()
  return rows
}

export function runQuery(sql, params = []) {
  db.run(sql, params)
  saveDatabase()
}

export function getDbPath() {
  return dbPath
}

export function getPhotosDir(category) {
  const allowed = ['students', 'teachers', 'branding']
  const safeCategory = allowed.includes(category) ? category : 'students'
  const dirPath = path.join(photosRoot, safeCategory)
  fs.mkdirSync(dirPath, { recursive: true })
  return dirPath
}