import { useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { Printer, Trash2, BookOpen, PlusCircle, X } from 'lucide-react'
import { ModernDatePicker } from './ModernDatePicker'
import { EmptyState } from './SharedUI'
import { useDialog } from '../utils/dialog'
import { useToast } from '../utils/toast'
import { requireApi, getErrorMessage } from '../utils/api'
import {
  COURSE_OPTIONS,
  BRANCH_OPTIONS,
  parseAssignedClasses,
  getTodayIso
} from '../utils/constants'

export default function DailyActivityView() {
  const { confirmDialog } = useDialog()
  const { toast } = useToast()
  const today = getTodayIso()
  const [activities, setActivities] = useState([])
  const [teachers, setTeachers] = useState([])
  const [knownBranches, setKnownBranches] = useState(() => BRANCH_OPTIONS)
  const [knownClasses, setKnownClasses] = useState(() => COURSE_OPTIONS)
  const [filterDate, setFilterDate] = useState('')
  const [filterBranch, setFilterBranch] = useState('')
  const [filterClass, setFilterClass] = useState('')
  const [showDeleteRangeModal, setShowDeleteRangeModal] = useState(false)
  const [rangeForm, setRangeForm] = useState({
    start_date: '',
    end_date: today,
    coaching_branch: '',
    class_grade: ''
  })
  const [deletingRange, setDeletingRange] = useState(false)
  const [rangeError, setRangeError] = useState('')
  const [error, setError] = useState('')

  const [form, setForm] = useState({
    date: today,
    coaching_branch: '',
    class_grade: '',
    teacher_id: '',
    topic_studied: '',
    notes: ''
  })

  const loadData = useCallback(async () => {
    try {
      const api = requireApi()
      const [logs, teacherList] = await Promise.all([
        api.getActivities({
          date: filterDate,
          coaching_branch: filterBranch,
          class_grade: filterClass
        }),
        api.getTeachers()
      ])
      setActivities(logs)
      setTeachers(teacherList)
      setKnownBranches((prev) => [
        ...new Set([...prev, ...logs.map((a) => a.coaching_branch).filter(Boolean)])
      ])
      setKnownClasses((prev) => [
        ...new Set([...prev, ...logs.map((a) => a.class_grade).filter(Boolean)])
      ])
      setError('')
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }, [filterDate, filterBranch, filterClass])

  useEffect(() => {
    let active = true
    const fetchInitial = async () => {
      try {
        const api = requireApi()
        const [logs, teacherList] = await Promise.all([
          api.getActivities({
            date: filterDate,
            coaching_branch: filterBranch,
            class_grade: filterClass
          }),
          api.getTeachers()
        ])
        if (active) {
          setActivities(logs)
          setTeachers(teacherList)
          setKnownBranches((prev) => [
            ...new Set([...prev, ...logs.map((a) => a.coaching_branch).filter(Boolean)])
          ])
          setKnownClasses((prev) => [
            ...new Set([...prev, ...logs.map((a) => a.class_grade).filter(Boolean)])
          ])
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
  }, [filterDate, filterBranch, filterClass])

  const activeTeachers = teachers.filter((t) => t.is_active !== 0)

  const handleBranchChange = (selectedBranch) => {
    setForm((prev) => {
      const stillValid = activeTeachers.some(
        (t) =>
          String(t.id) === String(prev.teacher_id) &&
          t.coaching_branch === selectedBranch &&
          (!prev.class_grade || parseAssignedClasses(t.assigned_classes).includes(prev.class_grade))
      )
      return {
        ...prev,
        coaching_branch: selectedBranch,
        class_grade: selectedBranch ? prev.class_grade : '',
        teacher_id: stillValid ? prev.teacher_id : ''
      }
    })
  }

  const handleClassChange = (selectedClass) => {
    setForm((prev) => {
      const stillValid = activeTeachers.some(
        (t) =>
          String(t.id) === String(prev.teacher_id) &&
          t.coaching_branch === prev.coaching_branch &&
          parseAssignedClasses(t.assigned_classes).includes(selectedClass)
      )
      return {
        ...prev,
        class_grade: selectedClass,
        teacher_id: stillValid ? prev.teacher_id : ''
      }
    })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const trimmedTopic = form.topic_studied.trim()
    if (!trimmedTopic) {
      setError('Topic Studied cannot be blank.')
      return
    }
    setError('')
    try {
      const api = requireApi()
      await api.addActivity({
        ...form,
        topic_studied: trimmedTopic,
        notes: form.notes.trim(),
        teacher_id: form.teacher_id ? Number(form.teacher_id) : null
      })
      setForm({ ...form, topic_studied: '', notes: '' })
      await loadData()
      toast({
        title: 'Activity Logged',
        message: `${form.class_grade} (${form.coaching_branch}) entry saved.`,
        variant: 'success'
      })
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  const handleDelete = async (activity) => {
    const confirmed = await confirmDialog({
      title: 'Delete Activity Log?',
      message: `Delete "${activity.topic_studied}" (${activity.class_grade} · ${activity.date})? This cannot be undone.`,
      confirmLabel: 'Delete',
      variant: 'danger'
    })
    if (!confirmed) return
    setError('')
    try {
      await requireApi().deleteActivity(activity.id)
      await loadData()
      toast({
        title: 'Activity Deleted',
        message: 'Classroom log entry removed.',
        variant: 'info'
      })
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  const openDeleteRangeModal = () => {
    setRangeError('')
    setRangeForm({
      start_date: filterDate || '',
      end_date: filterDate || today,
      coaching_branch: filterBranch || '',
      class_grade: filterClass || ''
    })
    setShowDeleteRangeModal(true)
  }

  useEffect(() => {
    if (!showDeleteRangeModal) return undefined
    const handleKeyDown = (e) => {
      if (
        e.key === 'Escape' &&
        !deletingRange &&
        !document.querySelector('.dialog-overlay') &&
        !document.querySelector('.calendar-popover')
      ) {
        setShowDeleteRangeModal(false)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [showDeleteRangeModal, deletingRange])

  const handleDeleteRange = async (e) => {
    e.preventDefault()
    setRangeError('')

    if (!rangeForm.start_date || !rangeForm.end_date) {
      setRangeError('Please select both From Date and To Date.')
      return
    }
    if (rangeForm.start_date > rangeForm.end_date) {
      setRangeError('From Date cannot be after To Date.')
      return
    }

    const scopeParts = [
      rangeForm.coaching_branch ? `Branch: ${rangeForm.coaching_branch}` : 'All Branches',
      rangeForm.class_grade ? `Class: ${rangeForm.class_grade}` : 'All Classes'
    ]
    const confirmed = await confirmDialog({
      title: 'Delete Activities by Date Range?',
      message: `Delete all activity logs from ${rangeForm.start_date} to ${rangeForm.end_date} (${scopeParts.join(', ')})? This cannot be undone.`,
      confirmLabel: 'Delete Activities',
      variant: 'danger'
    })
    if (!confirmed) return

    setDeletingRange(true)
    try {
      const res = await requireApi().deleteActivityRange(rangeForm)
      setShowDeleteRangeModal(false)
      await loadData()
      toast({
        title: 'Activities Deleted',
        message: `Deleted ${res?.deletedCount ?? 0} log(s) from ${rangeForm.start_date} to ${rangeForm.end_date}.`,
        variant: 'info'
      })
    } catch (err) {
      setRangeError(getErrorMessage(err))
    } finally {
      setDeletingRange(false)
    }
  }

  const branchTeachers = form.coaching_branch
    ? activeTeachers.filter((t) => t.coaching_branch === form.coaching_branch)
    : []

  const teachersForClass =
    form.coaching_branch && form.class_grade
      ? activeTeachers.filter(
          (t) =>
            t.coaching_branch === form.coaching_branch &&
            parseAssignedClasses(t.assigned_classes).includes(form.class_grade)
        )
      : []

  const hasFilters = Boolean(filterDate || filterBranch || filterClass)
  const clearFilters = () => {
    setFilterDate('')
    setFilterBranch('')
    setFilterClass('')
  }

  return (
    <div className="activity-view list-view-root">
      <div className="print-only-header">
        <h1>Lakshya Classes — Daily Class Activity Log</h1>
        <p>
          Printed on {new Date().toLocaleDateString()} · Total Entries: {activities.length}
          {filterDate ? ` · Date: ${filterDate}` : ''}
          {filterBranch ? ` · Branch: ${filterBranch}` : ''}
          {filterClass ? ` · Class: ${filterClass}` : ''}
        </p>
      </div>

      <div className="page-header-row no-print">
        <div>
          <h2>Class-Specific Daily Activity</h2>
          <p className="subtitle">
            Record daily classroom topics taught by branch, class, and faculty.
          </p>
        </div>
        <div className="action-buttons">
          <button type="button" className="btn-secondary" onClick={() => window.print()}>
            <Printer size={15} /> Print List
          </button>
          <button type="button" className="btn-outline-danger" onClick={openDeleteRangeModal}>
            <Trash2 size={15} /> Delete by Date Range
          </button>
        </div>
      </div>

      {error && (
        <div className="error-banner no-print" role="alert">
          <span>{error}</span>
          <button type="button" className="btn-secondary btn-sm" onClick={() => setError('')}>
            Dismiss
          </button>
        </div>
      )}

      {/* Quick Log Activity Card */}
      <form onSubmit={handleSubmit} className="quick-log-card no-print">
        <div className="quick-log-header">
          <span className="quick-log-title">
            <PlusCircle size={16} color="var(--teal)" /> Log Classroom Activity
          </span>
          <span className="cell-sub">Entries are final once logged</span>
        </div>

        <div className="quick-log-row-1">
          <div className="field">
            <span>Date *</span>
            <ModernDatePicker
              value={form.date}
              onChange={(date) => setForm({ ...form, date })}
              placeholder="Select date"
              required
            />
          </div>

          <label className="field">
            <span>Branch *</span>
            <select
              value={form.coaching_branch}
              onChange={(e) => handleBranchChange(e.target.value)}
              required
            >
              <option value="">Select branch</option>
              {BRANCH_OPTIONS.map((branch) => (
                <option key={branch} value={branch}>
                  {branch}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Class *</span>
            <select
              value={form.class_grade}
              onChange={(e) => handleClassChange(e.target.value)}
              disabled={!form.coaching_branch}
              required
            >
              <option value="">
                {!form.coaching_branch ? 'Pick branch first' : 'Select class'}
              </option>
              {COURSE_OPTIONS.map((course) => (
                <option key={course} value={course}>
                  {course}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Teacher (Optional)</span>
            <select
              value={form.teacher_id}
              onChange={(e) => setForm({ ...form, teacher_id: e.target.value })}
              disabled={!form.coaching_branch || !form.class_grade}
            >
              <option value="">
                {!form.coaching_branch
                  ? 'Pick branch first'
                  : branchTeachers.length === 0
                    ? `No teachers in ${form.coaching_branch}`
                    : !form.class_grade
                      ? 'Pick class first'
                      : teachersForClass.length === 0
                        ? `No teacher assigned to ${form.class_grade}`
                        : 'Select teacher'}
              </option>
              {teachersForClass.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.subject})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="quick-log-row-2">
          <label className="field">
            <span>Topic Studied / Discussed *</span>
            <input
              placeholder="e.g., Quadratic Equations — Factorization & Roots"
              value={form.topic_studied}
              onChange={(e) => setForm({ ...form, topic_studied: e.target.value })}
              required
            />
          </label>

          <label className="field">
            <span>Homework / Notes (Optional)</span>
            <input
              placeholder="e.g., Exercise 4.2 Q1–Q10"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </label>

          <button type="submit" className="btn-primary quick-log-submit">
            <PlusCircle size={15} /> Log Activity
          </button>
        </div>
      </form>

      {/* Visually distinct inline table toolbar */}
      <div className="toolbar-meta-row no-print">
        <span className="toolbar-section-title">
          Activity Log <span className="cell-sub tabular-nums">({activities.length})</span>
        </span>
      </div>

      <div className="filter-bar inline-toolbar no-print">
        <ModernDatePicker
          value={filterDate}
          onChange={(date) => setFilterDate(date)}
          placeholder="Filter by date"
        />
        <select
          className="filter-select"
          value={filterBranch}
          onChange={(e) => setFilterBranch(e.target.value)}
        >
          <option value="">All Branches</option>
          {knownBranches.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
        <select
          className="filter-select"
          value={filterClass}
          onChange={(e) => setFilterClass(e.target.value)}
        >
          <option value="">All Classes</option>
          {knownClasses.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        {hasFilters && (
          <button type="button" className="btn-secondary btn-sm" onClick={clearFilters}>
            Clear Filters
          </button>
        )}
      </div>

      <div className="table-scroll-wrap">
        <table className="printable-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Branch</th>
              <th>Class</th>
              <th>Teacher</th>
              <th>Topic Studied</th>
              <th>Notes</th>
              <th className="no-print" style={{ width: '56px', textAlign: 'right' }}>
                Action
              </th>
            </tr>
          </thead>
          <tbody>
            {activities.length === 0 ? (
              <tr>
                <td colSpan="7" className="empty-row">
                  <EmptyState
                    icon={BookOpen}
                    title={hasFilters ? 'No matching activity logs' : 'No classroom logs yet'}
                    description={
                      hasFilters
                        ? 'Try changing the date, branch, or class filter above.'
                        : 'Use the form above to record your first daily classroom activity.'
                    }
                    action={
                      hasFilters ? (
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={clearFilters}
                        >
                          Clear Filters
                        </button>
                      ) : null
                    }
                  />
                </td>
              </tr>
            ) : (
              activities.map((a) => (
                <tr key={a.id}>
                  <td className="tabular-nums whitespace-nowrap">{a.date}</td>
                  <td className="whitespace-nowrap">
                    {a.coaching_branch ? (
                      <span className="pill-slate">{a.coaching_branch}</span>
                    ) : (
                      '-'
                    )}
                  </td>
                  <td className="whitespace-nowrap">
                    <span className="pill-blue">{a.class_grade}</span>
                  </td>
                  <td className="whitespace-nowrap">
                    {a.teacher_name || <span className="cell-sub">Unassigned</span>}
                  </td>
                  <td style={{ fontWeight: 500 }}>{a.topic_studied}</td>
                  <td className="cell-sub" style={{ fontSize: '0.82rem' }}>
                    {a.notes || '-'}
                  </td>
                  <td className="no-print" style={{ textAlign: 'right' }}>
                    <button
                      type="button"
                      className="btn-ghost-danger"
                      onClick={() => handleDelete(a)}
                      title="Delete activity log"
                      aria-label={`Delete activity log for ${a.topic_studied}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showDeleteRangeModal &&
        createPortal(
          <div
            className="modal-overlay no-print"
            role="dialog"
            aria-modal="true"
            aria-label="Delete Activities by Date Range"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget && !deletingRange) setShowDeleteRangeModal(false)
            }}
          >
            <div className="modal-card modal-sm">
              <div className="modal-header">
                <div>
                  <h3>Delete Activities by Date Range</h3>
                  <p className="subtitle">Remove activity logs between two dates (inclusive).</p>
                </div>
                <button
                  type="button"
                  className="btn-icon"
                  onClick={() => setShowDeleteRangeModal(false)}
                  disabled={deletingRange}
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              </div>

              {rangeError && (
                <div className="error-banner" role="alert">
                  <span>{rangeError}</span>
                </div>
              )}

              <form onSubmit={handleDeleteRange} className="modal-form-stack">
                <div className="field">
                  <span>From Date *</span>
                  <ModernDatePicker
                    value={rangeForm.start_date}
                    onChange={(start_date) => setRangeForm((prev) => ({ ...prev, start_date }))}
                    placeholder="Select start date"
                    required
                  />
                </div>

                <div className="field">
                  <span>To Date *</span>
                  <ModernDatePicker
                    value={rangeForm.end_date}
                    onChange={(end_date) => setRangeForm((prev) => ({ ...prev, end_date }))}
                    placeholder="Select end date"
                    required
                  />
                </div>

                <label className="field">
                  <span>Branch (Optional)</span>
                  <select
                    value={rangeForm.coaching_branch}
                    onChange={(e) =>
                      setRangeForm((prev) => ({ ...prev, coaching_branch: e.target.value }))
                    }
                  >
                    <option value="">All Branches</option>
                    {knownBranches.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>Class (Optional)</span>
                  <select
                    value={rangeForm.class_grade}
                    onChange={(e) =>
                      setRangeForm((prev) => ({ ...prev, class_grade: e.target.value }))
                    }
                  >
                    <option value="">All Classes</option>
                    {knownClasses.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="modal-footer">
                  <button type="submit" className="btn-danger" disabled={deletingRange}>
                    {deletingRange ? 'Deleting...' : 'Delete Activities'}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setShowDeleteRangeModal(false)}
                    disabled={deletingRange}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}
