import { useState, useEffect, useCallback } from 'react'
import { Plus, Printer, FileText, Lock, UserX, UserCheck, X } from 'lucide-react'
import { StoredPhoto } from './PassportPhotoField'
import TeacherApplicationModal from './TeacherApplicationModal'
import { ModernMonthPicker } from './ModernDatePicker'
import { useDialog } from '../utils/dialog'
import { requireApi, getErrorMessage } from '../utils/api'
import {
  BRANCH_OPTIONS,
  parseAssignedClasses,
  getCurrentMonthKey,
  formatMonthKeyLabel
} from '../utils/constants'

export default function TeachersView({
  onOpenAddTeacher,
  onOpenEditTeacher,
  onTeacherRemoved,
  refreshToken
}) {
  const { confirmDialog } = useDialog()
  const [teachers, setTeachers] = useState([])
  const [statusTab, setStatusTab] = useState('active') // active | inactive
  const [search, setSearch] = useState('')
  const [branchFilter, setBranchFilter] = useState('')
  const [applicationTeacher, setApplicationTeacher] = useState(null)
  const [inactiveModalTeacher, setInactiveModalTeacher] = useState(null)
  const [inactiveMonth, setInactiveMonth] = useState(() => getCurrentMonthKey())
  const [inactiveReason, setInactiveReason] = useState('')
  const [inactiveError, setInactiveError] = useState('')
  const [savingInactive, setSavingInactive] = useState(false)
  const [error, setError] = useState('')

  const loadTeachers = useCallback(async () => {
    try {
      const data = await requireApi().getTeachers()
      setTeachers(data)
      setError('')
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }, [])

  useEffect(() => {
    let active = true
    const fetchInitial = async () => {
      try {
        const data = await requireApi().getTeachers()
        if (active) {
          setTeachers(data)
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
      title: 'Delete Teacher?',
      message: 'Delete this teacher record? This cannot be undone.',
      confirmLabel: 'Delete',
      variant: 'danger'
    })
    if (!confirmed) return
    setError('')
    try {
      await requireApi().deleteTeacher(id)
      onTeacherRemoved?.(id)
      await loadTeachers()
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  useEffect(() => {
    if (!inactiveModalTeacher) return undefined
    const handleKeyDown = (e) => {
      if (
        e.key === 'Escape' &&
        !savingInactive &&
        !document.querySelector('.dialog-overlay') &&
        !document.querySelector('.calendar-popover')
      ) {
        setInactiveModalTeacher(null)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [inactiveModalTeacher, savingInactive])

  const openMarkInactiveModal = (teacher) => {
    setInactiveModalTeacher(teacher)
    setInactiveMonth(getCurrentMonthKey())
    setInactiveReason('')
    setInactiveError('')
  }

  const handleConfirmInactive = async (e) => {
    e.preventDefault()
    if (!inactiveModalTeacher) return
    if (!inactiveMonth) {
      setInactiveError('Please select the month when the teacher became inactive.')
      return
    }
    setInactiveError('')
    setSavingInactive(true)
    try {
      await requireApi().markTeacherInactive({
        id: inactiveModalTeacher.id,
        inactive_month: inactiveMonth,
        inactive_reason: inactiveReason
      })
      const targetId = inactiveModalTeacher.id
      setInactiveModalTeacher(null)
      onTeacherRemoved?.(targetId)
      await loadTeachers()
    } catch (err) {
      setInactiveError(getErrorMessage(err))
    } finally {
      setSavingInactive(false)
    }
  }

  const handleReactivate = async (teacher) => {
    const confirmed = await confirmDialog({
      title: 'Reactivate Teacher?',
      message: `Mark ${teacher.name} active again? They will return to the Active Teachers list and Daily Class Activity dropdown.`,
      confirmLabel: 'Mark Active',
      variant: 'primary'
    })
    if (!confirmed) return
    setError('')
    try {
      await requireApi().reactivateTeacher(teacher.id)
      await loadTeachers()
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  const activeTeachers = teachers.filter((t) => t.is_active !== 0)
  const inactiveTeachers = teachers.filter((t) => t.is_active === 0)
  const tabTeachers = statusTab === 'inactive' ? inactiveTeachers : activeTeachers

  const availableBranches = [
    ...new Set([...BRANCH_OPTIONS, ...tabTeachers.map((t) => t.coaching_branch)])
  ].filter(Boolean)

  const filtered = tabTeachers.filter((t) => {
    const q = search.trim().toLowerCase()
    const matchesSearch = q
      ? (t.name || '').toLowerCase().includes(q) || (t.subject || '').toLowerCase().includes(q)
      : true
    const matchesBranch = branchFilter ? t.coaching_branch === branchFilter : true
    return matchesSearch && matchesBranch
  })

  const hasActiveFilters = Boolean(search || branchFilter)

  return (
    <div>
      <div className="print-only-header">
        <h1>
          Lakshya Classes — {statusTab === 'inactive' ? 'Inactive Teachers List' : 'Teachers List'}
        </h1>
        <p>
          Printed on {new Date().toLocaleDateString()} · Total Teachers: {filtered.length}
          {branchFilter ? ` · Branch: ${branchFilter}` : ''}
        </p>
      </div>

      <div className="page-header-row no-print">
        <h2>Teachers Management</h2>
        <button type="button" className="btn-secondary" onClick={() => window.print()}>
          <Printer size={16} /> Print List
        </button>
      </div>

      <div className="frequency-tabs no-print" role="tablist" aria-label="Teacher status view">
        <button
          type="button"
          role="tab"
          aria-selected={statusTab === 'active'}
          className={`workspace-tab ${statusTab === 'active' ? 'active' : ''}`}
          onClick={() => setStatusTab('active')}
        >
          Active Teachers ({activeTeachers.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={statusTab === 'inactive'}
          className={`workspace-tab ${statusTab === 'inactive' ? 'active' : ''}`}
          onClick={() => setStatusTab('inactive')}
        >
          Inactive Teachers ({inactiveTeachers.length})
        </button>
      </div>

      {statusTab === 'active' && (
        <button
          type="button"
          className="btn-primary btn-full-width add-cta-btn no-print"
          onClick={onOpenAddTeacher}
        >
          <Plus size={18} /> + Add New Teacher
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
          placeholder="Search by teacher name or subject..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}>
          <option value="">All Branches</option>
          {availableBranches.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
        {hasActiveFilters && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setSearch('')
              setBranchFilter('')
            }}
          >
            Clear Filters
          </button>
        )}
      </div>

      <table className="printable-table">
        <thead>
          <tr>
            <th className="no-print">Photo</th>
            <th>Name</th>
            <th>Subject &amp; Experience</th>
            <th>Branch</th>
            <th>Contact</th>
            <th>Gender / DOB</th>
            <th>Address</th>
            {statusTab === 'inactive' && <th>Left From</th>}
            <th className="no-print">Action</th>
          </tr>
        </thead>
        <tbody>
          {filtered.length === 0 ? (
            <tr>
              <td colSpan={statusTab === 'inactive' ? 9 : 8} className="empty-row">
                {statusTab === 'inactive'
                  ? 'No inactive teachers found for the selected filters.'
                  : 'No active teachers found. Click “+ Add New Teacher” to add one.'}
              </td>
            </tr>
          ) : (
            filtered.map((t) => (
              <tr key={t.id}>
                <td className="no-print">
                  <div className="table-avatar-box">
                    <StoredPhoto
                      key={t.photo_path || 'none'}
                      photoPath={t.photo_path}
                      alt={t.name}
                      className="table-avatar"
                      placeholder="-"
                    />
                  </div>
                </td>
                <td>
                  <strong>{t.name}</strong>
                </td>
                <td>
                  <div>{t.subject}</div>
                  {t.experience && <div className="cell-sub">{t.experience}</div>}
                  {parseAssignedClasses(t.assigned_classes).length > 0 && (
                    <div className="cell-sub">
                      Classes: {parseAssignedClasses(t.assigned_classes).join(', ')}
                    </div>
                  )}
                </td>
                <td>{t.coaching_branch || '-'}</td>
                <td>{t.contact || '-'}</td>
                <td>
                  <div>{t.gender || '-'}</div>
                  {t.dob && <div className="cell-sub">{t.dob}</div>}
                </td>
                <td>{t.address || '-'}</td>
                {statusTab === 'inactive' && (
                  <td>
                    <span className="badge-left-early">
                      {formatMonthKeyLabel(t.inactive_month)}
                    </span>
                    {t.inactive_reason && <div className="cell-sub">{t.inactive_reason}</div>}
                  </td>
                )}
                <td className="no-print">
                  <div className="action-buttons">
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setApplicationTeacher(t)}
                    >
                      <FileText size={14} /> Generate Application Form
                    </button>
                    {statusTab === 'active'
                      ? Boolean(t.is_locked) && (
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => openMarkInactiveModal(t)}
                          >
                            <UserX size={14} /> Mark Inactive
                          </button>
                        )
                      : (
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => handleReactivate(t)}
                          >
                            <UserCheck size={14} /> Mark Active
                          </button>
                        )}
                    {t.is_locked ? (
                      <span
                        className="locked-pill"
                        title="Teacher record is locked and cannot be edited or deleted"
                      >
                        <Lock size={13} /> Locked
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => onOpenEditTeacher(t)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn-danger"
                          onClick={() => handleDelete(t.id)}
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      {inactiveModalTeacher && (
        <div
          className="modal-overlay no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Mark Teacher Inactive"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !savingInactive) setInactiveModalTeacher(null)
          }}
        >
          <div className="modal-card modal-sm">
            <div className="modal-header">
              <div>
                <h3>Mark Teacher Inactive</h3>
                <p className="subtitle">
                  {inactiveModalTeacher.name} ({inactiveModalTeacher.subject})
                </p>
              </div>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setInactiveModalTeacher(null)}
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
                  placeholder="e.g., Resigned, Relocated"
                  value={inactiveReason}
                  onChange={(e) => setInactiveReason(e.target.value)}
                />
              </label>

              <p className="cell-sub">
                This teacher will move to the Inactive Teachers list and will no longer appear in
                the Daily Class Activity teacher dropdown for new logs. Past activity logs remain
                preserved.
              </p>

              <div className="modal-footer">
                <button type="submit" className="btn-warning" disabled={savingInactive}>
                  {savingInactive ? 'Updating...' : 'Mark Inactive'}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setInactiveModalTeacher(null)}
                  disabled={savingInactive}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {applicationTeacher && (
        <TeacherApplicationModal
          teacher={applicationTeacher}
          onClose={() => setApplicationTeacher(null)}
        />
      )}
    </div>
  )
}