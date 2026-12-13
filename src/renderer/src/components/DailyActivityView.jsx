import { useState, useEffect, useCallback } from 'react'
import { Printer, Trash2, X } from 'lucide-react'
import { ModernDatePicker } from './ModernDatePicker'
import { requireApi, getErrorMessage } from '../utils/api'
import { COURSE_OPTIONS, BRANCH_OPTIONS, parseAssignedClasses } from '../utils/constants'

export default function DailyActivityView() {
  const today = new Date().toISOString().slice(0, 10)
  const [activities, setActivities] = useState([])
  const [teachers, setTeachers] = useState([])
  const [filterDate, setFilterDate] = useState('')
  const [filterBranch, setFilterBranch] = useState('')
  const [filterClass, setFilterClass] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [showDeleteRangeModal, setShowDeleteRangeModal] = useState(false)
  const [rangeForm, setRangeForm] = useState({
    start_date: '',
    end_date: today,
    coaching_branch: '',
    class_grade: ''
  })
  const [deletingRange, setDeletingRange] = useState(false)
  const [rangeError, setRangeError] = useState('')
  const [statusMessage, setStatusMessage] = useState('')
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

  const resetForm = () => {
    setForm({
      date: today,
      coaching_branch: '',
      class_grade: '',
      teacher_id: '',
      topic_studied: '',
      notes: ''
    })
    setEditingId(null)
  }

  const handleBranchChange = (selectedBranch) => {
    setForm((prev) => {
      const stillValid = teachers.some(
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
      const stillValid = teachers.some(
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
    setError('')
    try {
      const api = requireApi()
      const payload = {
        ...form,
        teacher_id: form.teacher_id ? Number(form.teacher_id) : null
      }
      if (editingId !== null) {
        await api.updateActivity({ ...payload, id: editingId })
        resetForm()
      } else {
        await api.addActivity(payload)
        setForm({ ...form, topic_studied: '', notes: '' })
      }
      await loadData()
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  const handleEdit = (activity) => {
    setError('')
    setEditingId(activity.id)
    setForm({
      date: activity.date,
      coaching_branch: activity.coaching_branch || '',
      class_grade: activity.class_grade,
      teacher_id: activity.teacher_id ? String(activity.teacher_id) : '',
      topic_studied: activity.topic_studied,
      notes: activity.notes || ''
    })
  }

  const handleDelete = async (id) => {
    if (!confirm('Delete this activity log?')) return
    setError('')
    setStatusMessage('')
    try {
      await requireApi().deleteActivity(id)
      if (editingId === id) resetForm()
      await loadData()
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
    const confirmed = confirm(
      `Delete all activity logs from ${rangeForm.start_date} to ${rangeForm.end_date} (${scopeParts.join(', ')})? This cannot be undone.`
    )
    if (!confirmed) return

    setDeletingRange(true)
    try {
      const res = await requireApi().deleteActivityRange(rangeForm)
      setShowDeleteRangeModal(false)
      resetForm()
      setStatusMessage(
        `Deleted ${res?.deletedCount ?? 0} activity log(s) from ${rangeForm.start_date} to ${rangeForm.end_date}.`
      )
      await loadData()
    } catch (err) {
      setRangeError(getErrorMessage(err))
    } finally {
      setDeletingRange(false)
    }
  }

  const branchTeachers = form.coaching_branch
    ? teachers.filter((t) => t.coaching_branch === form.coaching_branch)
    : []

  const teachersForClass =
    form.coaching_branch && form.class_grade
      ? teachers.filter(
          (t) =>
            (t.coaching_branch === form.coaching_branch &&
              parseAssignedClasses(t.assigned_classes).includes(form.class_grade)) ||
            (editingId !== null && String(t.id) === String(form.teacher_id))
        )
      : []

  const filterBranchOptions = [
    ...new Set([...BRANCH_OPTIONS, ...activities.map((a) => a.coaching_branch)])
  ].filter(Boolean)

  const filterClassOptions = [
    ...new Set([...COURSE_OPTIONS, ...activities.map((a) => a.class_grade)])
  ].filter(Boolean)

  return (
    <div>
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
        <h2>Class-Specific Daily Activity</h2>
        <div className="action-buttons">
          <button type="button" className="btn-secondary" onClick={() => window.print()}>
            <Printer size={16} /> Print List
          </button>
          <button type="button" className="btn-danger" onClick={openDeleteRangeModal}>
            <Trash2 size={16} /> Delete by Date Range
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="success-banner no-print" role="status">
          <span>{statusMessage}</span>
          <button type="button" className="btn-secondary" onClick={() => setStatusMessage('')}>
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="error-banner no-print" role="alert">
          <span>{error}</span>
          <button type="button" className="btn-secondary" onClick={() => setError('')}>
            Dismiss
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="form-grid no-print">
        <ModernDatePicker
          value={form.date}
          onChange={(date) => setForm({ ...form, date })}
          placeholder="Activity Date"
          required
        />
        <select
          value={form.coaching_branch}
          onChange={(e) => handleBranchChange(e.target.value)}
          required
        >
          <option value="">-- Select Branch --</option>
          {BRANCH_OPTIONS.map((branch) => (
            <option key={branch} value={branch}>
              {branch}
            </option>
          ))}
        </select>
        <select
          value={form.class_grade}
          onChange={(e) => handleClassChange(e.target.value)}
          disabled={!form.coaching_branch}
          required
        >
          <option value="">
            {!form.coaching_branch ? '-- Select Branch First --' : '-- Select Class --'}
          </option>
          {COURSE_OPTIONS.map((course) => (
            <option key={course} value={course}>
              {course}
            </option>
          ))}
        </select>
        <select
          value={form.teacher_id}
          onChange={(e) => setForm({ ...form, teacher_id: e.target.value })}
          disabled={!form.coaching_branch || !form.class_grade}
        >
          <option value="">
            {!form.coaching_branch
              ? '-- Select Branch First --'
              : branchTeachers.length === 0
                ? `-- No teachers in ${form.coaching_branch} --`
                : !form.class_grade
                  ? '-- Select Class First --'
                  : teachersForClass.length === 0
                    ? `-- No teachers in ${form.coaching_branch} for ${form.class_grade} --`
                    : '-- Select Teacher --'}
          </option>
          {teachersForClass.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} ({t.subject})
            </option>
          ))}
        </select>
        <input
          placeholder="Topic Studied / Discussed"
          value={form.topic_studied}
          onChange={(e) => setForm({ ...form, topic_studied: e.target.value })}
          required
        />
        <input
          placeholder="Homework / Notes (Optional)"
          value={form.notes}
          onChange={(e) => setForm({ ...form, notes: e.target.value })}
        />
        <button type="submit" className="btn-primary">
          {editingId !== null ? 'Update Activity' : 'Log Activity'}
        </button>
        {editingId !== null && (
          <button type="button" className="btn-secondary" onClick={resetForm}>
            Cancel
          </button>
        )}
      </form>

      <div className="filter-bar no-print">
        <ModernDatePicker
          value={filterDate}
          onChange={(date) => setFilterDate(date)}
          placeholder="Filter by Date"
        />
        <select value={filterBranch} onChange={(e) => setFilterBranch(e.target.value)}>
          <option value="">All Branches</option>
          {filterBranchOptions.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
        <select value={filterClass} onChange={(e) => setFilterClass(e.target.value)}>
          <option value="">All Classes</option>
          {filterClassOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        {(filterDate || filterBranch || filterClass) && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setFilterDate('')
              setFilterBranch('')
              setFilterClass('')
            }}
          >
            Clear Filters
          </button>
        )}
      </div>

      <table className="printable-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Branch</th>
            <th>Class</th>
            <th>Teacher</th>
            <th>Topic Studied</th>
            <th>Notes</th>
            <th className="no-print">Action</th>
          </tr>
        </thead>
        <tbody>
          {activities.length === 0 ? (
            <tr>
              <td colSpan="7" className="empty-row">
                No activity logs found for the selected filters.
              </td>
            </tr>
          ) : (
            activities.map((a) => (
              <tr key={a.id}>
                <td>{a.date}</td>
                <td>{a.coaching_branch || '-'}</td>
                <td>
                  <strong>{a.class_grade}</strong>
                </td>
                <td>{a.teacher_name || 'Unassigned'}</td>
                <td>{a.topic_studied}</td>
                <td>{a.notes || '-'}</td>
                <td className="no-print">
                  <div className="action-buttons">
                    <button type="button" className="btn-secondary" onClick={() => handleEdit(a)}>
                      Edit
                    </button>
                    <button type="button" className="btn-danger" onClick={() => handleDelete(a.id)}>
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      {showDeleteRangeModal && (
        <div
          className="modal-overlay no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Delete Activities by Date Range"
        >
          <div className="modal-card modal-sm">
            <div className="modal-header">
              <div>
                <h3>Delete Activities by Date Range</h3>
                <p className="subtitle">
                  Remove activity logs between two dates (inclusive).
                </p>
              </div>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setShowDeleteRangeModal(false)}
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
                  {filterBranchOptions.map((b) => (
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
                  {filterClassOptions.map((c) => (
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
        </div>
      )}
    </div>
  )
}
