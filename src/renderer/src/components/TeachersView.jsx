import { useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import {
  Plus,
  Printer,
  FileText,
  Lock,
  UserX,
  UserCheck,
  GraduationCap,
  Building2,
  Pencil,
  Trash2,
  Search,
  X
} from 'lucide-react'
import { InitialsAvatar, KpiCard, SegmentedControl, EmptyState, ActionMenu } from './SharedUI'
import TeacherApplicationModal from './TeacherApplicationModal'
import { ModernMonthPicker } from './ModernDatePicker'
import { useDialog } from '../utils/dialog'
import { useToast } from '../utils/toast'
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
  const { toast } = useToast()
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

  const handleDelete = async (teacher) => {
    const confirmed = await confirmDialog({
      title: 'Delete Teacher?',
      message: `Delete ${teacher.name}'s record? Past activity logs remain preserved. This cannot be undone.`,
      confirmLabel: 'Delete',
      variant: 'danger'
    })
    if (!confirmed) return
    setError('')
    try {
      await requireApi().deleteTeacher(teacher.id)
      onTeacherRemoved?.(teacher.id)
      await loadTeachers()
      toast({
        title: 'Teacher Deleted',
        message: `${teacher.name} has been removed.`,
        variant: 'info'
      })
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
      const targetName = inactiveModalTeacher.name
      const targetId = inactiveModalTeacher.id
      setInactiveModalTeacher(null)
      onTeacherRemoved?.(targetId)
      await loadTeachers()
      toast({
        title: 'Teacher Marked Inactive',
        message: `${targetName} moved to Inactive from ${formatMonthKeyLabel(inactiveMonth)}.`,
        variant: 'warning'
      })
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
      toast({
        title: 'Teacher Reactivated',
        message: `${teacher.name} is active again.`,
        variant: 'success'
      })
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  const activeTeachers = teachers.filter((t) => t.is_active !== 0)
  const inactiveTeachers = teachers.filter((t) => t.is_active === 0)
  const activeBranchCount = new Set(teachers.map((t) => t.coaching_branch).filter(Boolean)).size
  const tabTeachers = statusTab === 'inactive' ? inactiveTeachers : activeTeachers

  const availableBranches = [
    ...new Set([...BRANCH_OPTIONS, ...tabTeachers.map((t) => t.coaching_branch)])
  ].filter(Boolean)

  const filtered = tabTeachers.filter((t) => {
    const q = search.trim().toLowerCase()
    const matchesSearch = q
      ? (t.name || '').toLowerCase().includes(q) ||
        (t.subject || '').toLowerCase().includes(q) ||
        (t.contact || '').includes(q)
      : true
    const matchesBranch = branchFilter ? t.coaching_branch === branchFilter : true
    return matchesSearch && matchesBranch
  })

  const hasActiveFilters = Boolean(search || branchFilter)

  const clearFilters = () => {
    setSearch('')
    setBranchFilter('')
  }

  return (
    <div className="teachers-view list-view-root">
      <div className="print-only-header">
        <h1>
          Lakshya Classes — {statusTab === 'inactive' ? 'Inactive Teachers List' : 'Teachers List'}
        </h1>
        <p>
          Printed on {new Date().toLocaleDateString()} · Total Teachers: {filtered.length}
          {search.trim() ? ` · Search: "${search.trim()}"` : ''}
          {branchFilter ? ` · Branch: ${branchFilter}` : ''}
        </p>
      </div>

      <div className="page-header-row no-print">
        <div>
          <h2>Teachers Management</h2>
          <p className="subtitle">Manage faculty profiles, subjects, and assigned classes.</p>
        </div>
        <div className="action-buttons">
          <button type="button" className="btn-secondary" onClick={() => window.print()}>
            <Printer size={15} /> Print List
          </button>
          <button type="button" className="btn-primary" onClick={onOpenAddTeacher}>
            <Plus size={15} /> Add Teacher
          </button>
        </div>
      </div>

      <div className="kpi-grid no-print">
        <KpiCard
          label="Total Teachers"
          value={teachers.length}
          hint="All faculty records"
          icon={GraduationCap}
          tone="violet"
        />
        <KpiCard
          label="Active Faculty"
          value={activeTeachers.length}
          hint="Available for classes"
          icon={UserCheck}
          tone="emerald"
        />
        <KpiCard
          label="Inactive Faculty"
          value={inactiveTeachers.length}
          hint="Resigned / paused"
          icon={UserX}
          tone="amber"
        />
        <KpiCard
          label="Branches Covered"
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
          ariaLabel="Teacher status view"
          value={statusTab}
          onChange={setStatusTab}
          options={[
            { value: 'active', label: 'Active Teachers', count: activeTeachers.length },
            { value: 'inactive', label: 'Inactive Teachers', count: inactiveTeachers.length }
          ]}
        />
      </div>

      <div className="filter-bar no-print">
        <div className="search-input-wrap">
          <Search size={15} className="search-input-icon" />
          <input
            data-page-search="true"
            placeholder="Search by teacher name, subject..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <kbd className="search-kbd-hint">/</kbd>
        </div>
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
              <th>Teacher</th>
              <th>Subject &amp; Classes</th>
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
                <td colSpan={statusTab === 'inactive' ? 8 : 7} className="empty-row">
                  <EmptyState
                    icon={hasActiveFilters ? Search : GraduationCap}
                    title={
                      hasActiveFilters
                        ? 'No matching teachers'
                        : statusTab === 'inactive'
                          ? 'No inactive teachers'
                          : 'No teachers added yet'
                    }
                    description={
                      hasActiveFilters
                        ? 'Try another search term or clear the branch filter.'
                        : statusTab === 'inactive'
                          ? 'Locked teachers marked inactive will appear here.'
                          : 'Click “Add Teacher” to create your first faculty profile.'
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
                          onClick={onOpenAddTeacher}
                        >
                          <Plus size={14} /> Add Teacher
                        </button>
                      ) : null
                    }
                  />
                </td>
              </tr>
            ) : (
              filtered.map((t) => {
                const classes = parseAssignedClasses(t.assigned_classes)
                const menuItems = []
                if (!t.is_locked) {
                  menuItems.push(
                    {
                      key: 'edit',
                      label: 'Edit Teacher',
                      icon: Pencil,
                      onClick: () => onOpenEditTeacher(t)
                    },
                    {
                      key: 'delete',
                      label: 'Delete Teacher',
                      icon: Trash2,
                      tone: 'danger',
                      onClick: () => handleDelete(t)
                    }
                  )
                } else if (statusTab === 'active') {
                  menuItems.push({
                    key: 'inactive',
                    label: 'Mark Inactive',
                    icon: UserX,
                    tone: 'warning',
                    onClick: () => openMarkInactiveModal(t)
                  })
                } else {
                  menuItems.push({
                    key: 'reactivate',
                    label: 'Mark Active',
                    icon: UserCheck,
                    tone: 'success',
                    onClick: () => handleReactivate(t)
                  })
                }

                return (
                  <tr key={t.id}>
                    <td className="whitespace-nowrap">
                      <div className="person-cell">
                        <span className="no-print">
                          <InitialsAvatar photoPath={t.photo_path} name={t.name} />
                        </span>
                        <div className="person-meta">
                          <span className="person-name whitespace-nowrap">{t.name}</span>
                          {t.experience && <div className="cell-sub">{t.experience}</div>}
                        </div>
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{t.subject}</div>
                      {classes.length > 0 && (
                        <div className="class-badges-wrap">
                          {classes.map((course) => (
                            <span key={course} className="class-badge-chip">
                              {course}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap">
                      {t.coaching_branch ? (
                        <span className="pill-slate">{t.coaching_branch}</span>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="tabular-nums whitespace-nowrap">{t.contact || '-'}</td>
                    <td className="whitespace-nowrap">
                      <div>{t.gender || '-'}</div>
                      {t.dob && <div className="cell-sub tabular-nums">{t.dob}</div>}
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
                      <div className="action-cell">
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => setApplicationTeacher(t)}
                          title="Generate Application Form"
                        >
                          <FileText size={13} /> Form
                        </button>
                        {Boolean(t.is_locked) && (
                          <span
                            className="locked-pill"
                            title="Locked record — cannot be edited or deleted"
                          >
                            <Lock size={11} /> Locked
                          </span>
                        )}
                        <ActionMenu items={menuItems} label={`Actions for ${t.name}`} />
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {inactiveModalTeacher &&
        createPortal(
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
          </div>,
          document.body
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
