import { useState, useEffect, useCallback } from 'react'
import { Plus, Printer, FileText, Lock } from 'lucide-react'
import { StoredPhoto } from './PassportPhotoField'
import TeacherApplicationModal from './TeacherApplicationModal'
import { requireApi, getErrorMessage } from '../utils/api'
import { BRANCH_OPTIONS, parseAssignedClasses } from '../utils/constants'

export default function TeachersView({
  onOpenAddTeacher,
  onOpenEditTeacher,
  onTeacherRemoved,
  refreshToken
}) {
  const [teachers, setTeachers] = useState([])
  const [search, setSearch] = useState('')
  const [branchFilter, setBranchFilter] = useState('')
  const [applicationTeacher, setApplicationTeacher] = useState(null)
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
    if (!confirm('Delete this teacher?')) return
    setError('')
    try {
      await requireApi().deleteTeacher(id)
      onTeacherRemoved?.(id)
      await loadTeachers()
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  const availableBranches = [
    ...new Set([...BRANCH_OPTIONS, ...teachers.map((t) => t.coaching_branch)])
  ].filter(Boolean)

  const filtered = teachers.filter((t) => {
    const q = search.trim().toLowerCase()
    const matchesSearch = q
      ? t.name.toLowerCase().includes(q) || t.subject.toLowerCase().includes(q)
      : true
    const matchesBranch = branchFilter ? t.coaching_branch === branchFilter : true
    return matchesSearch && matchesBranch
  })

  const hasActiveFilters = Boolean(search || branchFilter)

  return (
    <div>
      <div className="print-only-header">
        <h1>Lakshya Classes — Teachers List</h1>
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

      <button
        type="button"
        className="btn-primary btn-full-width add-cta-btn no-print"
        onClick={onOpenAddTeacher}
      >
        <Plus size={18} /> + Add New Teacher
      </button>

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
            <th className="no-print">Action</th>
          </tr>
        </thead>
        <tbody>
          {filtered.length === 0 ? (
            <tr>
              <td colSpan="8" className="empty-row">
                No teachers found. Click &ldquo;+ Add New Teacher&rdquo; to add one.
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
                <td className="no-print">
                  <div className="action-buttons">
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setApplicationTeacher(t)}
                    >
                      <FileText size={14} /> Generate Application Form
                    </button>
                    {t.is_locked ? (
                      <span
                        className="locked-pill"
                        title="Teacher record is locked and cannot be edited"
                      >
                        <Lock size={13} /> Locked
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => onOpenEditTeacher(t)}
                      >
                        Edit
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-danger"
                      onClick={() => handleDelete(t.id)}
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      {applicationTeacher && (
        <TeacherApplicationModal
          teacher={applicationTeacher}
          onClose={() => setApplicationTeacher(null)}
        />
      )}
    </div>
  )
}