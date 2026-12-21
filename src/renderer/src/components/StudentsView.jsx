import { useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import {
  Plus,
  Settings,
  FileText,
  Printer,
  Lock,
  UserX,
  UserCheck,
  UserPlus,
  Users,
  Building2,
  Pencil,
  Trash2,
  Search,
  X
} from 'lucide-react'
import { InitialsAvatar, KpiCard, SegmentedControl, EmptyState, ActionMenu } from './SharedUI'
import CourseFeeSettingsModal from './CourseFeeSettingsModal'
import AdmissionFormModal from './AdmissionFormModal'
import { ModernMonthPicker } from './ModernDatePicker'
import { useDialog } from '../utils/dialog'
import { useToast } from '../utils/toast'
import { requireApi, getErrorMessage } from '../utils/api'
import { formatCurrency } from '../utils/format'
import {
  COURSE_OPTIONS,
  BRANCH_OPTIONS,
  normalizeSessionStartYear,
  getCurrentMonthKey,
  formatMonthKeyLabel
} from '../utils/constants'

export default function StudentsView({
  courseFees,
  onCourseFeesUpdated,
  onOpenAddStudent,
  onOpenEditStudent,
  onStudentRemoved,
  refreshToken
}) {
  const { confirmDialog } = useDialog()
  const { toast } = useToast()
  const [students, setStudents] = useState([])
  const [statusTab, setStatusTab] = useState('active') // active | inactive
  const [search, setSearch] = useState('')
  const [classFilter, setClassFilter] = useState('')
  const [branchFilter, setBranchFilter] = useState('')
  const [batchFilter, setBatchFilter] = useState('')
  const [showFeeSettings, setShowFeeSettings] = useState(false)
  const [admissionStudent, setAdmissionStudent] = useState(null)
  const [inactiveModalStudent, setInactiveModalStudent] = useState(null)
  const [inactiveMonth, setInactiveMonth] = useState(() => getCurrentMonthKey())
  const [inactiveReason, setInactiveReason] = useState('')
  const [inactiveError, setInactiveError] = useState('')
  const [savingInactive, setSavingInactive] = useState(false)
  const [error, setError] = useState('')

  const loadStudents = useCallback(async () => {
    try {
      const data = await requireApi().getStudents()
      setStudents(data)
      setError('')
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }, [])

  useEffect(() => {
    let active = true
    const fetchInitial = async () => {
      try {
        const data = await requireApi().getStudents()
        if (active) {
          setStudents(data)
          setError('')
        }
      } catch (err) {
        if (active) setError(getErrorMessage(err))
      }
    }
    fetchInitial()
    return () => {
      active = false
    }
  }, [refreshToken])

  const handleDelete = async (student) => {
    const confirmed = await confirmDialog({
      title: 'Delete Student?',
      message: `Delete ${student.name} and all of their fee records? This cannot be undone.`,
      confirmLabel: 'Delete',
      variant: 'danger'
    })
    if (!confirmed) return
    setError('')
    try {
      await requireApi().deleteStudent(student.id)
      onStudentRemoved?.(student.id)
      await loadStudents()
      toast({
        title: 'Student Deleted',
        message: `${student.name} has been removed.`,
        variant: 'info'
      })
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  useEffect(() => {
    if (!inactiveModalStudent) return undefined
    const handleKeyDown = (e) => {
      if (
        e.key === 'Escape' &&
        !savingInactive &&
        !document.querySelector('.dialog-overlay') &&
        !document.querySelector('.calendar-popover')
      ) {
        setInactiveModalStudent(null)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [inactiveModalStudent, savingInactive])

  const openMarkInactiveModal = (student) => {
    setInactiveModalStudent(student)
    setInactiveMonth(getCurrentMonthKey())
    setInactiveReason('')
    setInactiveError('')
  }

  const handleConfirmInactive = async (e) => {
    e.preventDefault()
    if (!inactiveModalStudent) return
    if (!inactiveMonth) {
      setInactiveError('Please select the month when the student became inactive.')
      return
    }
    setInactiveError('')
    setSavingInactive(true)
    try {
      await requireApi().markStudentInactive({
        id: inactiveModalStudent.id,
        inactive_month: inactiveMonth,
        inactive_reason: inactiveReason
      })
      const targetName = inactiveModalStudent.name
      const targetId = inactiveModalStudent.id
      setInactiveModalStudent(null)
      onStudentRemoved?.(targetId)
      await loadStudents()
      toast({
        title: 'Student Marked Inactive',
        message: `${targetName} moved to Inactive from ${formatMonthKeyLabel(inactiveMonth)}.`,
        variant: 'warning'
      })
    } catch (err) {
      setInactiveError(getErrorMessage(err))
    } finally {
      setSavingInactive(false)
    }
  }

  const handleReactivate = async (student) => {
    const confirmed = await confirmDialog({
      title: 'Reactivate Student?',
      message: `Mark ${student.name} active again? They will return to the Active Students list and active Fees Tracker.`,
      confirmLabel: 'Mark Active',
      variant: 'primary'
    })
    if (!confirmed) return
    setError('')
    try {
      await requireApi().reactivateStudent(student.id)
      await loadStudents()
      toast({
        title: 'Student Reactivated',
        message: `${student.name} is active again.`,
        variant: 'success'
      })
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  const activeStudents = students.filter((s) => s.is_active !== 0)
  const inactiveStudents = students.filter((s) => s.is_active === 0)
  const activeBranchCount = new Set(students.map((s) => s.coaching_branch).filter(Boolean)).size
  const tabStudents = statusTab === 'inactive' ? inactiveStudents : activeStudents

  const availableCourses = [
    ...new Set([...COURSE_OPTIONS, ...tabStudents.map((s) => s.class_grade)])
  ].filter(Boolean)
  const availableBranches = [
    ...new Set([...BRANCH_OPTIONS, ...tabStudents.map((s) => s.coaching_branch)])
  ].filter(Boolean)

  const q = search.trim().toLowerCase()
  const normalizedBatch = batchFilter.trim().toLowerCase()
  const batchStartYear = normalizeSessionStartYear(normalizedBatch)
  const filtered = tabStudents.filter((s) => {
    const matchesSearch = q
      ? (s.name || '').toLowerCase().includes(q) ||
        (s.roll_no || '').toLowerCase().includes(q) ||
        (s.parent_name || '').toLowerCase().includes(q) ||
        (s.contact || '').includes(q) ||
        (s.whatsapp_number || '').includes(q)
      : true
    const matchesClass = classFilter ? s.class_grade === classFilter : true
    const matchesBranch = branchFilter ? s.coaching_branch === branchFilter : true
    const studentStartYear = normalizeSessionStartYear(s.academic_session)
    const matchesBatch = normalizedBatch
      ? (batchStartYear !== null && studentStartYear === batchStartYear) ||
        (s.academic_session || '').toLowerCase().startsWith(normalizedBatch)
      : true
    return matchesSearch && matchesClass && matchesBranch && matchesBatch
  })

  const hasActiveFilters = Boolean(search || classFilter || branchFilter || batchFilter)

  const clearFilters = () => {
    setSearch('')
    setClassFilter('')
    setBranchFilter('')
    setBatchFilter('')
  }

  return (
    <div className="students-view list-view-root">
      <div className="print-only-header">
        <h1>
          Lakshya Classes — {statusTab === 'inactive' ? 'Inactive Students List' : 'Students List'}
        </h1>
        <p>
          Printed on {new Date().toLocaleDateString()} · Total Students: {filtered.length}
          {search.trim() ? ` · Search: "${search.trim()}"` : ''}
          {classFilter ? ` · Course: ${classFilter}` : ''}
          {branchFilter ? ` · Branch: ${branchFilter}` : ''}
          {batchFilter ? ` · Batch: ${batchFilter}` : ''}
        </p>
      </div>

      <div className="page-header-row no-print">
        <div>
          <h2>Students Management</h2>
          <p className="subtitle">Enroll, filter, lock, and print student admission records.</p>
        </div>
        <div className="action-buttons">
          <button type="button" className="btn-secondary" onClick={() => window.print()}>
            <Printer size={15} /> Print List
          </button>
          <button type="button" className="btn-secondary" onClick={() => setShowFeeSettings(true)}>
            <Settings size={15} /> Course Fee Settings
          </button>
          <button type="button" className="btn-primary" onClick={onOpenAddStudent}>
            <Plus size={15} /> Add Student
          </button>
        </div>
      </div>

      <div className="kpi-grid no-print">
        <KpiCard
          label="Total Students"
          value={students.length}
          hint="All enrolled records"
          icon={Users}
          tone="blue"
        />
        <KpiCard
          label="Active Students"
          value={activeStudents.length}
          hint="Currently studying"
          icon={UserCheck}
          tone="emerald"
        />
        <KpiCard
          label="Inactive Students"
          value={inactiveStudents.length}
          hint="Left early / paused"
          icon={UserX}
          tone="amber"
        />
        <KpiCard
          label="Branches"
          value={activeBranchCount}
          hint={`of ${BRANCH_OPTIONS.length} active centers`}
          icon={Building2}
          tone="sky"
        />
      </div>

      {error && (
        <div className="error-banner no-print" role="alert">
          <span>{error}</span>
          <button type="button" className="btn-secondary btn-sm" onClick={() => setError('')}>
            Dismiss
          </button>
        </div>
      )}

      <div className="controls-row no-print">
        <SegmentedControl
          ariaLabel="Student status view"
          value={statusTab}
          onChange={setStatusTab}
          options={[
            { value: 'active', label: 'Active Students', count: activeStudents.length },
            { value: 'inactive', label: 'Inactive Students', count: inactiveStudents.length }
          ]}
        />
      </div>

      <div className="filter-bar no-print">
        <div className="search-input-wrap">
          <Search size={15} className="search-input-icon" />
          <input
            data-page-search="true"
            placeholder="Search by name, roll no, phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <kbd className="search-kbd-hint">/</kbd>
        </div>
        <select
          className="filter-select"
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
        >
          <option value="">All Courses</option>
          {availableCourses.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          className="filter-select"
          value={branchFilter}
          onChange={(e) => setBranchFilter(e.target.value)}
        >
          <option value="">All Branches</option>
          {availableBranches.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
        <input
          className="batch-input tabular-nums"
          placeholder="Batch year"
          value={batchFilter}
          onChange={(e) => setBatchFilter(e.target.value)}
        />
        {hasActiveFilters && (
          <button type="button" className="btn-secondary btn-sm" onClick={clearFilters}>
            Clear
          </button>
        )}
      </div>

      <div className="table-scroll-wrap">
        <table className="printable-table">
          <thead>
            <tr>
              <th>Roll No</th>
              <th>Student</th>
              <th>Branch</th>
              <th>Course &amp; Session</th>
              <th>Fee Plan</th>
              {statusTab === 'inactive' && <th>Left From</th>}
              <th>Parent / Contact</th>
              <th className="no-print">Action</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={statusTab === 'inactive' ? 8 : 7} className="empty-row">
                  <EmptyState
                    icon={hasActiveFilters ? Search : UserPlus}
                    title={
                      hasActiveFilters
                        ? 'No matching students'
                        : statusTab === 'inactive'
                          ? 'No inactive students'
                          : 'No students enrolled yet'
                    }
                    description={
                      hasActiveFilters
                        ? 'Try adjusting your search or clearing active filters.'
                        : statusTab === 'inactive'
                          ? 'Locked students marked inactive will appear here.'
                          : 'Click “Add Student” to create your first student admission record.'
                    }
                    action={
                      hasActiveFilters ? (
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={clearFilters}
                        >
                          Clear Filters
                        </button>
                      ) : statusTab === 'active' ? (
                        <button
                          type="button"
                          className="btn-primary btn-sm"
                          onClick={onOpenAddStudent}
                        >
                          <Plus size={14} /> Add Student
                        </button>
                      ) : null
                    }
                  />
                </td>
              </tr>
            ) : (
              filtered.map((s) => {
                const feeAmt = s.fee_amount ?? s.monthly_fee ?? 0
                const freq = s.fee_frequency || 'Monthly'
                const menuItems = []
                if (!s.is_locked) {
                  menuItems.push(
                    {
                      key: 'edit',
                      label: 'Edit Student',
                      icon: Pencil,
                      onClick: () => onOpenEditStudent(s)
                    },
                    {
                      key: 'delete',
                      label: 'Delete Student',
                      icon: Trash2,
                      tone: 'danger',
                      onClick: () => handleDelete(s)
                    }
                  )
                } else if (statusTab === 'active') {
                  menuItems.push({
                    key: 'inactive',
                    label: 'Mark Inactive',
                    icon: UserX,
                    tone: 'warning',
                    onClick: () => openMarkInactiveModal(s)
                  })
                } else {
                  menuItems.push({
                    key: 'reactivate',
                    label: 'Mark Active',
                    icon: UserCheck,
                    tone: 'success',
                    onClick: () => handleReactivate(s)
                  })
                }

                return (
                  <tr key={s.id}>
                    <td className="whitespace-nowrap">
                      {s.roll_no ? (
                        <span className="roll-pill">{s.roll_no}</span>
                      ) : (
                        <span className="badge-neutral">Pending</span>
                      )}
                    </td>
                    <td>
                      <div className="person-cell">
                        <span className="no-print">
                          <InitialsAvatar photoPath={s.photo_path} name={s.name} />
                        </span>
                        <div className="person-meta">
                          <span className="person-name whitespace-nowrap">{s.name}</span>
                          {s.school_name && <div className="cell-sub">{s.school_name}</div>}
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap">
                      {s.coaching_branch ? (
                        <span className="pill-slate">{s.coaching_branch}</span>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td>
                      <span className="pill-blue">{s.class_grade}</span>
                      {s.academic_session && (
                        <div className="cell-sub tabular-nums">{s.academic_session}</div>
                      )}
                    </td>
                    <td className="whitespace-nowrap">
                      <div className="tabular-nums">
                        <strong>{formatCurrency(feeAmt)}</strong>{' '}
                        <span className="cell-sub">/{freq === 'Yearly' ? 'yr' : 'mo'}</span>
                      </div>
                      {freq === 'Monthly' && s.joining_month && (
                        <div className="cell-sub">From {s.joining_month}</div>
                      )}
                    </td>
                    {statusTab === 'inactive' && (
                      <td>
                        <span className="badge-left-early">
                          {formatMonthKeyLabel(s.inactive_month)}
                        </span>
                        {s.inactive_reason && <div className="cell-sub">{s.inactive_reason}</div>}
                      </td>
                    )}
                    <td>
                      <div>{s.parent_name || '-'}</div>
                      <div className="cell-sub tabular-nums">
                        {s.contact || '-'}
                        {s.whatsapp_number ? ` · WA: ${s.whatsapp_number}` : ''}
                      </div>
                    </td>
                    <td className="no-print">
                      <div className="action-cell">
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => setAdmissionStudent(s)}
                          title="Generate A4 Admission Form"
                        >
                          <FileText size={13} /> Form
                        </button>
                        {Boolean(s.is_locked) && (
                          <span
                            className="locked-pill"
                            title="Locked record — cannot be edited or deleted"
                          >
                            <Lock size={11} /> Locked
                          </span>
                        )}
                        <ActionMenu items={menuItems} label={`Actions for ${s.name}`} />
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {showFeeSettings && (
        <CourseFeeSettingsModal
          courseFees={courseFees}
          onSaved={onCourseFeesUpdated}
          onClose={() => setShowFeeSettings(false)}
        />
      )}

      {inactiveModalStudent &&
        createPortal(
          <div
            className="modal-overlay no-print"
            role="dialog"
            aria-modal="true"
            aria-label="Mark Student Inactive"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget && !savingInactive) setInactiveModalStudent(null)
            }}
          >
            <div className="modal-card modal-sm">
              <div className="modal-header">
                <div>
                  <h3>Mark Student Inactive</h3>
                  <p className="subtitle">
                    {inactiveModalStudent.name} (Roll {inactiveModalStudent.roll_no || 'Pending'})
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-icon"
                  onClick={() => setInactiveModalStudent(null)}
                  disabled={savingInactive}
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              </div>

              {inactiveError && (
                <div className="error-banner" role="alert">
                  <span>{inactiveError}</span>
                </div>
              )}

              <form onSubmit={handleConfirmInactive} className="modal-form-stack">
                <div className="field">
                  <span>Inactive From Month *</span>
                  <ModernMonthPicker value={inactiveMonth} onChange={setInactiveMonth} />
                </div>

                <label className="field">
                  <span>Reason (Optional)</span>
                  <input
                    placeholder="e.g., Left batch, Relocated"
                    value={inactiveReason}
                    onChange={(e) => setInactiveReason(e.target.value)}
                  />
                </label>

                <p className="cell-sub">
                  {(inactiveModalStudent.fee_frequency || 'Monthly') === 'Monthly'
                    ? 'From the selected month onward, unpaid months will be marked "Left Early" in the Fees Tracker. Any unpaid dues from earlier months remain collectible.'
                    : 'This student will move to the Inactive Students list and be hidden from the active Fees Tracker.'}
                </p>

                <div className="modal-footer">
                  <button type="submit" className="btn-warning" disabled={savingInactive}>
                    {savingInactive ? 'Updating...' : 'Mark Inactive'}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setInactiveModalStudent(null)}
                    disabled={savingInactive}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {admissionStudent && (
        <AdmissionFormModal student={admissionStudent} onClose={() => setAdmissionStudent(null)} />
      )}
    </div>
  )
}
