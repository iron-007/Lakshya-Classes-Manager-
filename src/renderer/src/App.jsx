import { useState, useEffect, useRef, useCallback } from 'react'
import {
  Users,
  GraduationCap,
  BookOpen,
  IndianRupee,
  DatabaseBackup,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  Search
} from 'lucide-react'
import StudentsView from './components/StudentsView'
import TeachersView from './components/TeachersView'
import DailyActivityView from './components/DailyActivityView'
import FeesView from './components/FeesView'
import StudentFormTab from './components/StudentFormTab'
import TeacherFormTab from './components/TeacherFormTab'
import AdmissionFormModal from './components/AdmissionFormModal'
import TeacherApplicationModal from './components/TeacherApplicationModal'
import CommandPalette from './components/CommandPalette'
import { DefaultInstituteLogo } from './components/SharedUI'
import { useDialog } from './utils/dialog'
import { useToast } from './utils/toast'
import { requireApi, getErrorMessage } from './utils/api'
import { COURSE_OPTIONS } from './utils/constants'
import { formatRelativeBackupTime } from './utils/format'
import './assets/main.css'

const DEFAULT_COURSE_FEES = COURSE_OPTIONS.map((course) => ({
  course,
  monthly_fee: 0,
  yearly_fee: 0
}))

const SECTION_LABELS = {
  students: 'Students Management',
  teachers: 'Teachers Management',
  activity: 'Daily Class Activity',
  fees: 'Course-Wise Fees Tracker'
}

const NAV_GROUPS = [
  {
    label: 'Management',
    items: [
      { id: 'students', label: 'Students', icon: Users },
      { id: 'teachers', label: 'Teachers', icon: GraduationCap }
    ]
  },
  {
    label: 'Operations',
    items: [
      { id: 'activity', label: 'Daily Class Activity', icon: BookOpen },
      { id: 'fees', label: 'Fees Tracker', icon: IndianRupee }
    ]
  }
]

function readLocalFlag(key, fallback = '') {
  try {
    return window.localStorage.getItem(key) ?? fallback
  } catch {
    return fallback
  }
}

function writeLocalFlag(key, value) {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Ignore storage quota errors
  }
}

export default function App() {
  const { confirmDialog } = useDialog()
  const { toast } = useToast()
  const [activeTab, setActiveTab] = useState('students')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => readLocalFlag('lc_sidebar_collapsed') === '1'
  )
  const [lastBackupAt, setLastBackupAt] = useState(() => readLocalFlag('lc_last_backup_at'))
  const [, setBackupTick] = useState(0)
  const [logoDataUrl, setLogoDataUrl] = useState('')
  const [logoFailed, setLogoFailed] = useState(false)
  const [cmdOpen, setCmdOpen] = useState(false)
  const [courseFees, setCourseFees] = useState(DEFAULT_COURSE_FEES)
  const [studentFormTab, setStudentFormTab] = useState(null) // { active: boolean, student: object | null }
  const [teacherFormTab, setTeacherFormTab] = useState(null) // { active: boolean, teacher: object | null }
  const [quickAdmissionStudent, setQuickAdmissionStudent] = useState(null)
  const [quickTeacherApp, setQuickTeacherApp] = useState(null)
  const [feeJumpRequest, setFeeJumpRequest] = useState(null) // { student, token }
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
    const api = requireApi()
    api
      .getCourseFees()
      .then((rows) => {
        if (active && Array.isArray(rows) && rows.length > 0) {
          setCourseFees(rows)
          setCourseFeesError('')
        }
      })
      .catch((err) => {
        if (active) {
          setCourseFeesError(`Could not load default course fees: ${getErrorMessage(err)}`)
        }
      })
    api
      .getInstituteLogo()
      .then((dataUrl) => {
        if (active && dataUrl) {
          setLogoFailed(false)
          setLogoDataUrl(dataUrl)
        }
      })
      .catch(() => {
        // Fallback SVG logo remains visible
      })
    const handleLogoUpdated = (e) => {
      setLogoFailed(false)
      setLogoDataUrl(typeof e.detail === 'string' ? e.detail : '')
    }
    window.addEventListener('lc-logo-updated', handleLogoUpdated)
    return () => {
      active = false
      window.removeEventListener('lc-logo-updated', handleLogoUpdated)
    }
  }, [])

  // Refresh relative "last backup" label every minute
  useEffect(() => {
    if (!lastBackupAt) return undefined
    const timer = setInterval(() => setBackupTick((t) => t + 1), 60000)
    return () => clearInterval(timer)
  }, [lastBackupAt])

  // Global keyboard shortcuts: Ctrl+K (Quick Search) and '/' (Focus active page search)
  useEffect(() => {
    const handleGlobalKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        const otherModalOpen = Boolean(document.querySelector('.modal-overlay:not(.cmd-overlay)'))
        if (!cmdOpen && otherModalOpen) return
        e.preventDefault()
        setCmdOpen((prev) => !prev)
        return
      }
      if (
        e.key === '/' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !cmdOpen &&
        !document.querySelector('.modal-overlay')
      ) {
        const tag = (document.activeElement?.tagName || '').toLowerCase()
        if (
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          document.activeElement?.isContentEditable
        ) {
          return
        }
        const searchInput = document.querySelector('input[data-page-search="true"]')
        if (searchInput) {
          e.preventDefault()
          searchInput.focus()
        }
      }
    }
    document.addEventListener('keydown', handleGlobalKey)
    return () => document.removeEventListener('keydown', handleGlobalKey)
  }, [cmdOpen])

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev
      writeLocalFlag('lc_sidebar_collapsed', next ? '1' : '0')
      return next
    })
  }

  const handleBackup = async () => {
    try {
      const res = await requireApi().backupDatabase()
      if (res.success) {
        const nowIso = new Date().toISOString()
        setLastBackupAt(nowIso)
        writeLocalFlag('lc_last_backup_at', nowIso)
        const photoNote =
          typeof res.photoCount === 'number'
            ? ` (database + ${res.photoCount} photo/logo file(s))`
            : ''
        toast({
          title: 'Backup Complete',
          message: `Saved${photoNote} to:\n${res.path}`,
          variant: 'success',
          duration: 5500
        })
      }
    } catch (err) {
      toast({
        title: 'Backup Failed',
        message: getErrorMessage(err),
        variant: 'error',
        duration: 6000
      })
    }
  }

  const switchSection = (section) => {
    setActiveTab(section)
    if (section !== 'fees') setFeeJumpRequest(null)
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
      const rollLabel = meta.rollKept ? 'Existing Roll No kept' : 'Assigned Roll No'
      toast({
        title: 'Student Locked',
        message: `${meta.studentName || 'Student'} · ${rollLabel}: ${meta.lockedRollNo}`,
        variant: 'success',
        duration: 5500
      })
    } else {
      toast({
        title: 'Student Saved',
        message: `${meta?.studentName || 'Student'} record saved successfully.`,
        variant: 'success'
      })
    }
  }

  const handleTeacherSaved = () => {
    dirtyFormsRef.current.teacher = false
    setTeacherFormTab(null)
    setTeachersRefresh((n) => n + 1)
    toast({
      title: 'Teacher Saved',
      message: 'Faculty record saved successfully.',
      variant: 'success'
    })
  }

  const isStudentFormActive = activeTab === 'students' && Boolean(studentFormTab?.active)
  const isTeacherFormActive = activeTab === 'teachers' && Boolean(teacherFormTab?.active)
  const isScrollLockedList = !isStudentFormActive && !isTeacherFormActive

  return (
    <div className="app-layout">
      <aside className={`sidebar no-print ${sidebarCollapsed ? 'collapsed' : ''}`}>
        <div className="sidebar-top-drag" />
        <div className="sidebar-brand-row">
          <div className="brand-identity" title="Lakshya Classes — Admin Panel">
            {logoDataUrl && !logoFailed ? (
              <img
                src={logoDataUrl}
                alt="Lakshya Classes logo"
                className="sidebar-logo-img"
                onError={() => setLogoFailed(true)}
              />
            ) : (
              <DefaultInstituteLogo className="sidebar-logo-img sidebar-logo-default" />
            )}
            {!sidebarCollapsed && (
              <div className="brand-text">
                <span className="brand-name">Lakshya Classes</span>
                <span className="brand-sub">Admin Panel</span>
              </div>
            )}
          </div>
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={toggleSidebar}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          </button>
        </div>

        <button
          type="button"
          className="sidebar-search-btn"
          onClick={() => setCmdOpen(true)}
          title="Quick Search (Ctrl+K)"
          aria-label="Quick Search (Ctrl+K)"
        >
          <Search size={15} className="sidebar-search-icon" />
          {!sidebarCollapsed && (
            <>
              <span className="sidebar-search-text">Quick search...</span>
              <kbd className="sidebar-search-kbd">Ctrl K</kbd>
            </>
          )}
        </button>

        <nav className="sidebar-nav" aria-label="Main navigation">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="nav-group">
              <div className="nav-group-label">{group.label}</div>
              {group.items.map((item) => {
                const Icon = item.icon
                const isActive = activeTab === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`sidebar-link ${isActive ? 'active' : ''}`}
                    title={sidebarCollapsed ? item.label : undefined}
                    onClick={() => switchSection(item.id)}
                  >
                    <span className="sidebar-link-icon">
                      <Icon size={17} />
                    </span>
                    {!sidebarCollapsed && <span className="sidebar-link-text">{item.label}</span>}
                  </button>
                )
              })}
            </div>
          ))}
        </nav>

        <button
          type="button"
          className="sidebar-backup-card"
          onClick={handleBackup}
          title={
            sidebarCollapsed
              ? `Backup Data (${formatRelativeBackupTime(lastBackupAt)})`
              : 'Export database, photos & logo as a .zip archive'
          }
        >
          <span className="backup-icon-badge">
            <DatabaseBackup size={16} />
          </span>
          {!sidebarCollapsed && (
            <span className="backup-meta">
              <span className="backup-title">Backup Data</span>
              <span className="backup-sub tabular-nums">
                {formatRelativeBackupTime(lastBackupAt)}
              </span>
            </span>
          )}
        </button>
      </aside>

      <div className="main-pane">
        <header className="app-titlebar no-print">
          <div className="titlebar-crumb">
            <span>{SECTION_LABELS[activeTab] || 'Lakshya Classes'}</span>
          </div>
        </header>

        <main className={`main-content ${isScrollLockedList ? 'list-locked' : ''}`}>
          {courseFeesError && (
            <div className="error-banner no-print" role="alert">
              <span>{courseFeesError}</span>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => setCourseFeesError('')}
              >
                Dismiss
              </button>
            </div>
          )}

          {activeTab === 'students' && studentFormTab && (
            <div
              className="workspace-tabs no-print"
              role="tablist"
              aria-label="Students workspace tabs"
            >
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
                    : 'New Student'}
                </button>
                <button
                  type="button"
                  className="workspace-tab-close"
                  aria-label="Close tab"
                  onClick={closeStudentFormTab}
                >
                  <X size={13} />
                </button>
              </div>
            </div>
          )}

          {activeTab === 'teachers' && teacherFormTab && (
            <div
              className="workspace-tabs no-print"
              role="tablist"
              aria-label="Teachers workspace tabs"
            >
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
                    : 'New Teacher'}
                </button>
                <button
                  type="button"
                  className="workspace-tab-close"
                  aria-label="Close tab"
                  onClick={closeTeacherFormTab}
                >
                  <X size={13} />
                </button>
              </div>
            </div>
          )}

          {/* Keep open Student/Teacher form tabs mounted across sidebar switches so unsaved drafts are never lost */}
          {studentFormTab && (
            <div
              className={isStudentFormActive ? 'view-animate' : ''}
              style={{ display: isStudentFormActive ? 'block' : 'none' }}
            >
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

          {teacherFormTab && (
            <div
              className={isTeacherFormActive ? 'view-animate' : ''}
              style={{ display: isTeacherFormActive ? 'block' : 'none' }}
            >
              <TeacherFormTab
                key={teacherFormTab.teacher?.id ?? 'new'}
                initialTeacher={teacherFormTab.teacher}
                onSaved={handleTeacherSaved}
                onCancel={closeTeacherFormTab}
                onDirtyChange={handleTeacherDirtyChange}
              />
            </div>
          )}

          {activeTab === 'students' && !isStudentFormActive && (
            <div key="view-students" className="view-animate list-view-shell">
              <StudentsView
                courseFees={courseFees}
                onCourseFeesUpdated={(fees) => {
                  setCourseFees(fees)
                  toast({
                    title: 'Course Fees Updated',
                    message: 'Default monthly and yearly fees saved.',
                    variant: 'success'
                  })
                }}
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
            </div>
          )}

          {activeTab === 'teachers' && !isTeacherFormActive && (
            <div key="view-teachers" className="view-animate list-view-shell">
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
            </div>
          )}

          {activeTab === 'activity' && (
            <div key="view-activity" className="view-animate list-view-shell">
              <DailyActivityView />
            </div>
          )}

          {activeTab === 'fees' && (
            <div
              key={feeJumpRequest ? `view-fees-${feeJumpRequest.token}` : 'view-fees'}
              className="view-animate list-view-shell"
            >
              <FeesView initialMonthlyStudent={feeJumpRequest?.student ?? null} />
            </div>
          )}
        </main>
      </div>

      {cmdOpen && (
        <CommandPalette
          open={cmdOpen}
          onClose={() => setCmdOpen(false)}
          onNavigateSection={switchSection}
          onAddStudent={() => openStudentForm(null)}
          onAddTeacher={() => openTeacherForm(null)}
          onBackup={handleBackup}
          onSelectStudent={(student) => {
            if (student.is_locked) setQuickAdmissionStudent(student)
            else openStudentForm(student)
          }}
          onSelectStudentFees={(student) => {
            setActiveTab('fees')
            setFeeJumpRequest({ student, token: Date.now() })
          }}
          onSelectTeacher={(teacher) => {
            if (teacher.is_locked) setQuickTeacherApp(teacher)
            else openTeacherForm(teacher)
          }}
        />
      )}

      {quickAdmissionStudent && (
        <AdmissionFormModal
          student={quickAdmissionStudent}
          onClose={() => setQuickAdmissionStudent(null)}
        />
      )}

      {quickTeacherApp && (
        <TeacherApplicationModal
          teacher={quickTeacherApp}
          onClose={() => setQuickTeacherApp(null)}
        />
      )}
    </div>
  )
}
