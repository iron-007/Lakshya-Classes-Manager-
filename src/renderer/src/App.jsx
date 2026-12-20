import { useState, useEffect, useRef, useCallback } from 'react'
import { Users, GraduationCap, BookOpen, IndianRupee, DatabaseBackup, X } from 'lucide-react'
import StudentsView from './components/StudentsView'
import TeachersView from './components/TeachersView'
import DailyActivityView from './components/DailyActivityView'
import FeesView from './components/FeesView'
import StudentFormTab from './components/StudentFormTab'
import TeacherFormTab from './components/TeacherFormTab'
import { useDialog } from './utils/dialog'
import { requireApi, getErrorMessage } from './utils/api'
import { COURSE_OPTIONS } from './utils/constants'
import './assets/main.css'

const DEFAULT_COURSE_FEES = COURSE_OPTIONS.map((course) => ({
  course,
  monthly_fee: 0,
  yearly_fee: 0
}))

export default function App() {
  const { alertDialog, confirmDialog } = useDialog()
  const [activeTab, setActiveTab] = useState('students')
  const [courseFees, setCourseFees] = useState(DEFAULT_COURSE_FEES)
  const [studentFormTab, setStudentFormTab] = useState(null) // { active: boolean, student: object | null }
  const [teacherFormTab, setTeacherFormTab] = useState(null) // { active: boolean, teacher: object | null }
  const [studentsRefresh, setStudentsRefresh] = useState(0)
  const [teachersRefresh, setTeachersRefresh] = useState(0)
  const [courseFeesError, setCourseFeesError] = useState('')
  const dirtyFormsRef = useRef({ student: false, teacher: false })

  const handleStudentDirtyChange = useCallback((isDirty) => {
    dirtyFormsRef.current.student = isDirty
  }, [])

  const handleTeacherDirtyChange = useCallback((isDirty) => {
    dirtyFormsRef.current.teacher = isDirty
  }, [])

  useEffect(() => {
    let active = true
    requireApi()
      .getCourseFees()
      .then((rows) => {
        if (active && Array.isArray(rows) && rows.length > 0) {
          setCourseFees(rows)
          setCourseFeesError('')
        }
      })
      .catch((err) => {
        if (active) {
          setCourseFeesError(
            `Could not load default course fees: ${getErrorMessage(err)}`
          )
        }
      })
    return () => {
      active = false
    }
  }, [])

  const handleBackup = async () => {
    try {
      const res = await requireApi().backupDatabase()
      if (res.success) {
        const photoNote =
          typeof res.photoCount === 'number'
            ? ` (database + ${res.photoCount} photo/logo file(s))`
            : ''
        await alertDialog({
          title: 'Backup Complete',
          message: `Backup archive saved${photoNote} to:\n${res.path}`
        })
      }
    } catch (err) {
      await alertDialog({
        title: 'Backup Failed',
        message: getErrorMessage(err),
        variant: 'danger'
      })
    }
  }

  const switchSection = (section) => {
    setActiveTab(section)
    if (section === 'students' && studentFormTab) {
      setStudentFormTab((prev) => (prev ? { ...prev, active: false } : null))
    }
    if (section === 'teachers' && teacherFormTab) {
      setTeacherFormTab((prev) => (prev ? { ...prev, active: false } : null))
    }
  }

  const confirmDiscardIfDirty = async (formKey, label) => {
    if (!dirtyFormsRef.current[formKey]) return true
    return confirmDialog({
      title: 'Discard Unsaved Changes?',
      message: `You have unsaved changes in the ${label} form. Discard them and continue?`,
      confirmLabel: 'Discard Changes',
      variant: 'danger'
    })
  }

  const closeStudentFormTab = async () => {
    const ok = await confirmDiscardIfDirty('student', 'student')
    if (!ok) return
    dirtyFormsRef.current.student = false
    setStudentFormTab(null)
  }

  const closeTeacherFormTab = async () => {
    const ok = await confirmDiscardIfDirty('teacher', 'teacher')
    if (!ok) return
    dirtyFormsRef.current.teacher = false
    setTeacherFormTab(null)
  }

  const openStudentForm = async (student = null) => {
    const currentId = studentFormTab?.student?.id ?? null
    const targetId = student?.id ?? null
    if (studentFormTab && currentId === targetId) {
      setActiveTab('students')
      setStudentFormTab((prev) => (prev ? { ...prev, active: true } : { active: true, student }))
      return
    }
    if (studentFormTab && !(await confirmDiscardIfDirty('student', 'student'))) return
    dirtyFormsRef.current.student = false
    setActiveTab('students')
    setStudentFormTab({ active: true, student })
  }

  const openTeacherForm = async (teacher = null) => {
    const currentId = teacherFormTab?.teacher?.id ?? null
    const targetId = teacher?.id ?? null
    if (teacherFormTab && currentId === targetId) {
      setActiveTab('teachers')
      setTeacherFormTab((prev) => (prev ? { ...prev, active: true } : { active: true, teacher }))
      return
    }
    if (teacherFormTab && !(await confirmDiscardIfDirty('teacher', 'teacher'))) return
    dirtyFormsRef.current.teacher = false
    setActiveTab('teachers')
    setTeacherFormTab({ active: true, teacher })
  }

  const handleStudentSaved = async (meta) => {
    dirtyFormsRef.current.student = false
    setStudentFormTab(null)
    setStudentsRefresh((n) => n + 1)
    if (meta?.lockedRollNo) {
      await alertDialog({
        title: 'Student Locked',
        message: `${meta.studentName || 'Student'} has been locked.\nAssigned Roll No: ${meta.lockedRollNo}`
      })
    }
  }

  const handleTeacherSaved = () => {
    dirtyFormsRef.current.teacher = false
    setTeacherFormTab(null)
    setTeachersRefresh((n) => n + 1)
  }

  const isStudentFormActive = activeTab === 'students' && Boolean(studentFormTab?.active)
  const isTeacherFormActive = activeTab === 'teachers' && Boolean(teacherFormTab?.active)

  return (
    <div className="app-layout">
      <aside className="sidebar no-print">
        <h1 className="brand">Lakshya Classes</h1>
        <nav>
          <button
            className={activeTab === 'students' ? 'active' : ''}
            onClick={() => switchSection('students')}
          >
            <Users size={18} /> Students
          </button>
          <button
            className={activeTab === 'teachers' ? 'active' : ''}
            onClick={() => switchSection('teachers')}
          >
            <GraduationCap size={18} /> Teachers
          </button>
          <button
            className={activeTab === 'activity' ? 'active' : ''}
            onClick={() => switchSection('activity')}
          >
            <BookOpen size={18} /> Daily Class Activity
          </button>
          <button
            className={activeTab === 'fees' ? 'active' : ''}
            onClick={() => switchSection('fees')}
          >
            <IndianRupee size={18} /> Fees Tracker
          </button>
        </nav>

        <button className="backup-btn" onClick={handleBackup}>
          <DatabaseBackup size={18} /> Backup Data
        </button>
      </aside>

      <main className="main-content">
        {courseFeesError && (
          <div className="error-banner no-print" role="alert">
            <span>{courseFeesError}</span>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setCourseFeesError('')}
            >
              Dismiss
            </button>
          </div>
        )}
        {activeTab === 'students' && studentFormTab && (
          <div className="workspace-tabs no-print" role="tablist" aria-label="Students workspace tabs">
            <button
              type="button"
              role="tab"
              aria-selected={!isStudentFormActive}
              className={`workspace-tab ${!isStudentFormActive ? 'active' : ''}`}
              onClick={() => setStudentFormTab((prev) => ({ ...prev, active: false }))}
            >
              Students List
            </button>
            <div className={`workspace-tab ${isStudentFormActive ? 'active' : ''}`}>
              <button
                type="button"
                role="tab"
                aria-selected={isStudentFormActive}
                className="workspace-tab-label"
                onClick={() => setStudentFormTab((prev) => ({ ...prev, active: true }))}
              >
                {studentFormTab.student?.id
                  ? `Edit: ${studentFormTab.student.name}`
                  : '+ Add New Student'}
              </button>
              <button
                type="button"
                className="workspace-tab-close"
                aria-label="Close tab"
                onClick={closeStudentFormTab}
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {activeTab === 'teachers' && teacherFormTab && (
          <div className="workspace-tabs no-print" role="tablist" aria-label="Teachers workspace tabs">
            <button
              type="button"
              role="tab"
              aria-selected={!isTeacherFormActive}
              className={`workspace-tab ${!isTeacherFormActive ? 'active' : ''}`}
              onClick={() => setTeacherFormTab((prev) => ({ ...prev, active: false }))}
            >
              Teachers List
            </button>
            <div className={`workspace-tab ${isTeacherFormActive ? 'active' : ''}`}>
              <button
                type="button"
                role="tab"
                aria-selected={isTeacherFormActive}
                className="workspace-tab-label"
                onClick={() => setTeacherFormTab((prev) => ({ ...prev, active: true }))}
              >
                {teacherFormTab.teacher?.id
                  ? `Edit: ${teacherFormTab.teacher.name}`
                  : '+ Add New Teacher'}
              </button>
              <button
                type="button"
                className="workspace-tab-close"
                aria-label="Close tab"
                onClick={closeTeacherFormTab}
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {activeTab === 'students' && (
          <>
            {studentFormTab && (
              <div style={{ display: isStudentFormActive ? 'block' : 'none' }}>
                <StudentFormTab
                  key={studentFormTab.student?.id ?? 'new'}
                  initialStudent={studentFormTab.student}
                  courseFees={courseFees}
                  onSaved={handleStudentSaved}
                  onCancel={closeStudentFormTab}
                  onDirtyChange={handleStudentDirtyChange}
                />
              </div>
            )}
            {!isStudentFormActive && (
              <StudentsView
                courseFees={courseFees}
                onCourseFeesUpdated={setCourseFees}
                onOpenAddStudent={() => openStudentForm(null)}
                onOpenEditStudent={(student) => openStudentForm(student)}
                onStudentRemoved={(id) => {
                  setStudentFormTab((prev) => {
                    if (prev?.student?.id === id) {
                      dirtyFormsRef.current.student = false
                      return null
                    }
                    return prev
                  })
                }}
                refreshToken={studentsRefresh}
              />
            )}
          </>
        )}

        {activeTab === 'teachers' && (
          <>
            {teacherFormTab && (
              <div style={{ display: isTeacherFormActive ? 'block' : 'none' }}>
                <TeacherFormTab
                  key={teacherFormTab.teacher?.id ?? 'new'}
                  initialTeacher={teacherFormTab.teacher}
                  onSaved={handleTeacherSaved}
                  onCancel={closeTeacherFormTab}
                  onDirtyChange={handleTeacherDirtyChange}
                />
              </div>
            )}
            {!isTeacherFormActive && (
              <TeachersView
                onOpenAddTeacher={() => openTeacherForm(null)}
                onOpenEditTeacher={(teacher) => openTeacherForm(teacher)}
                onTeacherRemoved={(id) => {
                  setTeacherFormTab((prev) => {
                    if (prev?.teacher?.id === id) {
                      dirtyFormsRef.current.teacher = false
                      return null
                    }
                    return prev
                  })
                }}
                refreshToken={teachersRefresh}
              />
            )}
          </>
        )}

        {activeTab === 'activity' && <DailyActivityView />}
        {activeTab === 'fees' && <FeesView />}
      </main>
    </div>
  )
}