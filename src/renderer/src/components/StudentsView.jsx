import { useState, useEffect, useCallback } from 'react'
import { Plus, Settings, FileText, Printer, Lock, UserX, UserCheck, X } from 'lucide-react'
import { StoredPhoto } from './PassportPhotoField'
import CourseFeeSettingsModal from './CourseFeeSettingsModal'
import AdmissionFormModal from './AdmissionFormModal'
import { ModernMonthPicker } from './ModernDatePicker'
import { useDialog } from '../utils/dialog'
import { requireApi, getErrorMessage } from '../utils/api'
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

  const handleDelete = async (id) => {
    const confirmed = await confirmDialog({
      title: 'Delete Student?',
      message: 'Delete this student and all of their fee records? This cannot be undone.',
      confirmLabel: 'Delete',
      variant: 'danger'
    })
    if (!confirmed) return
    setError('')
    try {
      await requireApi().deleteStudent(id)
      onStudentRemoved?.(id)
      await loadStudents()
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
      const targetId = inactiveModalStudent.id
      setInactiveModalStudent(null)
      onStudentRemoved?.(targetId)
      await loadStudents()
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
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  const activeStudents = students.filter((s) => s.is_active !== 0)
  const inactiveStudents = students.filter((s) => s.is_active === 0)
  const tabStudents = statusTab === 'inactive' ? inactiveStudents : activeStudents

  const availableCourses = [...new Set([...COURSE_OPTIONS, ...tabStudents.map((s) => s.class_grade)])].filter(
    Boolean
  )
  const availableBranches = [
    ...new Set([...BRANCH_OPTIONS, ...tabStudents.map((s) => s.coaching_branch)])
  ].filter(Boolean)

  const normalizedBatch = batchFilter.trim().toLowerCase()
  const batchStartYear = normalizeSessionStartYear(normalizedBatch)
  const filtered = tabStudents.filter((s) => {
    const matchesSearch =
      (s.name || '').toLowerCase().includes(search.toLowerCase()) ||
      (s.roll_no || '').toLowerCase().includes(search.toLowerCase()) ||
      (s.parent_name || '').toLowerCase().includes(search.toLowerCase())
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

  const handlePrintList = () => {
    window.print()
  }

  return (
    <div className="students-view">
      <div className="print-only-header">
        <h1>
          Lakshya Classes — {statusTab === 'inactive' ? 'Inactive Students List' : 'Students List'}
        </h1>
        <p>
          Printed on {new Date().toLocaleDateString()} · Total Students: {filtered.length}
          {classFilter ? ` · Course: ${classFilter}` : ''}
          {branchFilter ? ` · Branch: ${branchFilter}` : ''}
          {batchFilter ? ` · Batch: ${batchFilter}` : ''}
        </p>
      </div>

      <div className="page-header-row no-print">
        <h2>Students Management</h2>
        <div className="action-buttons">
          <button type="button" className="btn-secondary" onClick={handlePrintList}>
            <Printer size={16} /> Print List
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setShowFeeSettings(true)}
          >
            <Settings size={16} /> Course Fee Settings
          </button>
        </div>
      </div>

      <div className="frequency-tabs no-print" role="tablist" aria-label="Student status view">
        <button
          type="button"
          role="tab"
          aria-selected={statusTab === 'active'}
          className={`workspace-tab ${statusTab === 'active' ? 'active' : ''}`}
          onClick={() => setStatusTab('active')}
        >
          Active Students ({activeStudents.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={statusTab === 'inactive'}
          className={`workspace-tab ${statusTab === 'inactive' ? 'active' : ''}`}
          onClick={() => setStatusTab('inactive')}
        >
          Inactive Students ({inactiveStudents.length})
        </button>
      </div>

      {statusTab === 'active' && (
        <button
          type="button"
          className="btn-primary btn-full-width add-cta-btn no-print"
          onClick={onOpenAddStudent}
        >
          <Plus size={18} /> + Add New Student
        </button>
      )}

      {error && (
        <div className="error-banner no-print" role="alert">
          <span>{error}</span>
          <button type="button" className="btn-secondary" onClick={() => setError('')}>
            Dismiss
          </button>
        </div>
      )}

      <div className="filter-bar no-print">
        <input
          placeholder="Search by name, roll no, or parent..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
          <option value="">All Courses</option>
          {availableCourses.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}>
          <option value="">All Branches</option>
          {availableBranches.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
        <input
          placeholder="Batch start year (e.g., 2026)"
          value={batchFilter}
          onChange={(e) => setBatchFilter(e.target.value)}
        />
        {hasActiveFilters && (
          <button type="button" className="btn-secondary" onClick={clearFilters}>
            Clear Filters
          </button>
        )}
      </div>

      <table className="printable-table">
        <thead>
          <tr>
            <th className="no-print">Photo</th>
            <th>Roll No</th>
            <th>Name</th>
            <th>Branch</th>
            <th>Course &amp; Session</th>
            <th>Fee Plan</th>
            {statusTab === 'inactive' && <th>Left From</th>}
            <th>Parent / WhatsApp</th>
            <th className="no-print">Action</th>
          </tr>
        </thead>
        <tbody>
          {filtered.length === 0 ? (
            <tr>
              <td colSpan={statusTab === 'inactive' ? 9 : 8} className="empty-row">
                {statusTab === 'inactive'
                  ? 'No inactive students found for the selected filters.'
                  : 'No active students found. Click “+ Add New Student” to enroll a student.'}
              </td>
            </tr>
          ) : (
            filtered.map((s) => {
              const feeAmt = s.fee_amount ?? s.monthly_fee ?? 0
              const freq = s.fee_frequency || 'Monthly'
              return (
                <tr key={s.id}>
                  <td className="no-print">
                    <div className="table-avatar-box">
                      <StoredPhoto
                        key={s.photo_path || 'none'}
                        photoPath={s.photo_path}
                        alt={s.name}
                        className="table-avatar"
                        placeholder="-"
                      />
                    </div>
                  </td>
                  <td>{s.roll_no || <span className="cell-sub">Pending Lock</span>}</td>
                  <td>
                    <strong>{s.name}</strong>
                    {s.school_name && <div className="cell-sub">{s.school_name}</div>}
                  </td>
                  <td>{s.coaching_branch || '-'}</td>
                  <td>
                    <div>{s.class_grade}</div>
                    {s.academic_session && <div className="cell-sub">{s.academic_session}</div>}
                  </td>
                  <td>
                    <div>
                      ₹{feeAmt} <span className="cell-sub">({freq})</span>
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
                    <div className="cell-sub">
                      {s.contact || '-'}
                      {s.whatsapp_number ? ` · WA: ${s.whatsapp_number}` : ''}
                    </div>
                  </td>
                  <td className="no-print">
                    <div className="action-buttons">
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => setAdmissionStudent(s)}
                      >
                        <FileText size={14} /> Generate Admission Form
                      </button>
                      {statusTab === 'active'
                        ? Boolean(s.is_locked) && (
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() => openMarkInactiveModal(s)}
                            >
                              <UserX size={14} /> Mark Inactive
                            </button>
                          )
                        : (
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() => handleReactivate(s)}
                            >
                              <UserCheck size={14} /> Mark Active
                            </button>
                          )}
                      {s.is_locked ? (
                        <span
                          className="locked-pill"
                          title="Student record is locked and cannot be edited or deleted"
                        >
                          <Lock size={13} /> Locked
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => onOpenEditStudent(s)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-danger"
                            onClick={() => handleDelete(s.id)}
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })
          )}
        </tbody>
      </table>

      {showFeeSettings && (
        <CourseFeeSettingsModal
          courseFees={courseFees}
          onSaved={onCourseFeesUpdated}
          onClose={() => setShowFeeSettings(false)}
        />
      )}

      {inactiveModalStudent && (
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
        </div>
      )}

      {admissionStudent && (
        <AdmissionFormModal
          student={admissionStudent}
          onClose={() => setAdmissionStudent(null)}
        />
      )}
    </div>
  )
}