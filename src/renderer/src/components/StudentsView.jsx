import { useState, useEffect, useCallback } from 'react'
import { Plus, Settings, FileText, Printer, Lock } from 'lucide-react'
import { StoredPhoto } from './PassportPhotoField'
import CourseFeeSettingsModal from './CourseFeeSettingsModal'
import AdmissionFormModal from './AdmissionFormModal'
import { requireApi, getErrorMessage } from '../utils/api'
import { COURSE_OPTIONS, BRANCH_OPTIONS } from '../utils/constants'

export default function StudentsView({
  courseFees,
  onCourseFeesUpdated,
  onOpenAddStudent,
  onOpenEditStudent,
  onStudentRemoved,
  refreshToken
}) {
  const [students, setStudents] = useState([])
  const [search, setSearch] = useState('')
  const [classFilter, setClassFilter] = useState('')
  const [branchFilter, setBranchFilter] = useState('')
  const [batchFilter, setBatchFilter] = useState('')
  const [showFeeSettings, setShowFeeSettings] = useState(false)
  const [admissionStudent, setAdmissionStudent] = useState(null)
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
    if (!confirm('Delete this student and their fee records?')) return
    setError('')
    try {
      await requireApi().deleteStudent(id)
      onStudentRemoved?.(id)
      await loadStudents()
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  const availableCourses = [...new Set([...COURSE_OPTIONS, ...students.map((s) => s.class_grade)])].filter(
    Boolean
  )
  const availableBranches = [
    ...new Set([...BRANCH_OPTIONS, ...students.map((s) => s.coaching_branch)])
  ].filter(Boolean)

  const normalizedBatch = batchFilter.trim().toLowerCase()
  const filtered = students.filter((s) => {
    const matchesSearch =
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.roll_no.toLowerCase().includes(search.toLowerCase()) ||
      (s.parent_name || '').toLowerCase().includes(search.toLowerCase())
    const matchesClass = classFilter ? s.class_grade === classFilter : true
    const matchesBranch = branchFilter ? s.coaching_branch === branchFilter : true
    const matchesBatch = normalizedBatch
      ? (s.academic_session || '').toLowerCase().startsWith(normalizedBatch)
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
        <h1>Lakshya Classes — Students List</h1>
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

      <button
        type="button"
        className="btn-primary btn-full-width add-cta-btn no-print"
        onClick={onOpenAddStudent}
      >
        <Plus size={18} /> + Add New Student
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
            <th>Parent / WhatsApp</th>
            <th className="no-print">Action</th>
          </tr>
        </thead>
        <tbody>
          {filtered.length === 0 ? (
            <tr>
              <td colSpan="8" className="empty-row">
                No students found. Click &ldquo;+ Add New Student&rdquo; to enroll a student.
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
                  <td>{s.roll_no}</td>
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
                      {s.is_locked ? (
                        <span
                          className="locked-pill"
                          title="Student record is locked and cannot be edited"
                        >
                          <Lock size={13} /> Locked
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => onOpenEditStudent(s)}
                        >
                          Edit
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-danger"
                        onClick={() => handleDelete(s.id)}
                      >
                        Delete
                      </button>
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

      {admissionStudent && (
        <AdmissionFormModal
          student={admissionStudent}
          onClose={() => setAdmissionStudent(null)}
        />
      )}
    </div>
  )
}