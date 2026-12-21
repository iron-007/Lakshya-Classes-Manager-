import { useState, useRef, useEffect } from 'react'
import { ArrowLeft, Lock } from 'lucide-react'
import PassportPhotoField from './PassportPhotoField'
import { ModernDatePicker } from './ModernDatePicker'
import { useDialog } from '../utils/dialog'
import { requireApi, getErrorMessage } from '../utils/api'
import {
  COURSE_OPTIONS,
  GENDER_OPTIONS,
  BRANCH_OPTIONS,
  EXPERIENCE_OPTIONS,
  sanitizePhoneInput,
  handlePhonePaste,
  isValidPhone10,
  parseAssignedClasses
} from '../utils/constants'

function buildInitialTeacherForm(teacher) {
  if (!teacher) {
    return {
      name: '',
      subject: '',
      contact: '',
      dob: '',
      gender: '',
      coaching_branch: '',
      experience: '',
      assigned_classes: [],
      photo_path: '',
      address: ''
    }
  }
  return {
    name: teacher.name || '',
    subject: teacher.subject || '',
    contact: teacher.contact || '',
    dob: teacher.dob || '',
    gender: teacher.gender || '',
    coaching_branch: teacher.coaching_branch || '',
    experience: teacher.experience || '',
    assigned_classes: parseAssignedClasses(teacher.assigned_classes),
    photo_path: teacher.photo_path || '',
    address: teacher.address || ''
  }
}

export default function TeacherFormTab({ initialTeacher, onSaved, onCancel, onDirtyChange }) {
  const { confirmDialog } = useDialog()
  const isEditing = Boolean(initialTeacher?.id)
  const [initialSnapshot] = useState(() => JSON.stringify(buildInitialTeacherForm(initialTeacher)))
  const [form, setForm] = useState(() => buildInitialTeacherForm(initialTeacher))
  const [pendingPhotoDataUrl, setPendingPhotoDataUrl] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const formRef = useRef(null)

  const isDirty = JSON.stringify(form) !== initialSnapshot || Boolean(pendingPhotoDataUrl)

  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  useEffect(() => {
    return () => {
      onDirtyChange?.(false)
    }
  }, [onDirtyChange])

  const toggleClass = (course) => {
    setForm((prev) => {
      const exists = prev.assigned_classes.includes(course)
      return {
        ...prev,
        assigned_classes: exists
          ? prev.assigned_classes.filter((c) => c !== course)
          : [...prev.assigned_classes, course]
      }
    })
  }

  const submitTeacher = async ({ lockAfter = false } = {}) => {
    const trimmedName = form.name.trim()
    const trimmedSubject = form.subject.trim()
    const trimmedContact = form.contact.trim()
    if (!trimmedName || !trimmedSubject) {
      setError('Teacher Name and Subject Specialty cannot be blank.')
      return
    }
    if (!isValidPhone10(trimmedContact)) {
      setError('Contact Number must be exactly 10 digits (numbers only).')
      return
    }

    if (lockAfter) {
      const confirmed = await confirmDialog({
        title: isEditing ? 'Lock Teacher Record?' : 'Save & Lock Teacher Record?',
        message: `Lock record for ${trimmedName}? Once locked, it cannot be edited or deleted.`,
        confirmLabel: isEditing ? 'Lock Teacher' : 'Save & Lock',
        variant: 'warning'
      })
      if (!confirmed) return
    }

    setError('')
    setSaving(true)

    try {
      const api = requireApi()
      const payload = {
        ...form,
        name: trimmedName,
        subject: trimmedSubject,
        contact: form.contact.trim(),
        address: form.address.trim(),
        photo_path: form.photo_path,
        photo_data_url: pendingPhotoDataUrl || null,
        is_locked: lockAfter ? 1 : 0
      }

      if (isEditing) {
        await api.updateTeacher({ ...payload, id: initialTeacher.id })
      } else {
        await api.addTeacher(payload)
      }

      await onSaved()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    await submitTeacher({ lockAfter: false })
  }

  const handleLockClick = async () => {
    if (formRef.current && !formRef.current.reportValidity()) return
    await submitTeacher({ lockAfter: true })
  }

  return (
    <div className="form-tab-container">
      <div className="page-header-row">
        <div>
          <h2>{isEditing ? `Edit Teacher — ${initialTeacher.name}` : 'Add New Teacher'}</h2>
          <p className="subtitle">
            Manage faculty profile, contact, and passport-size photo. You can edit this record until
            you click Lock.
          </p>
        </div>
        <button type="button" className="btn-secondary back-btn" onClick={onCancel}>
          <ArrowLeft size={16} /> Back to Teachers
        </button>
      </div>

      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button type="button" className="btn-secondary btn-sm" onClick={() => setError('')}>
            Dismiss
          </button>
        </div>
      )}

      <form ref={formRef} onSubmit={handleSubmit} className="dedicated-form-card">
        <div className="form-section">
          <h3>Teacher Details</h3>
          <div className="form-layout-with-photo">
            <div className="fields-grid">
              <label className="field">
                <span>Teacher Name *</span>
                <input
                  placeholder="Full Name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </label>

              <label className="field">
                <span>Subject Specialty *</span>
                <input
                  placeholder="e.g., Physics, Mathematics"
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  required
                />
              </label>

              <label className="field">
                <span>Contact Number</span>
                <input
                  type="tel"
                  inputMode="numeric"
                  pattern="[0-9]{10}"
                  maxLength={10}
                  title="Enter exactly 10 digits (numbers only)"
                  placeholder="10-digit Phone Number"
                  value={form.contact}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      contact: sanitizePhoneInput(e.target.value, { stripPrefix: false })
                    })
                  }
                  onPaste={(e) =>
                    handlePhonePaste(e, form.contact, (val) =>
                      setForm((prev) => ({ ...prev, contact: val }))
                    )
                  }
                />
              </label>

              <div className="field">
                <span>Date of Birth (DOB)</span>
                <ModernDatePicker
                  value={form.dob}
                  onChange={(dob) => setForm({ ...form, dob })}
                  placeholder="Select DOB"
                  minYear={1950}
                  maxYear={new Date().getFullYear() - 15}
                />
              </div>

              <label className="field">
                <span>Gender</span>
                <select
                  value={form.gender}
                  onChange={(e) => setForm({ ...form, gender: e.target.value })}
                >
                  <option value="">-- Select Gender --</option>
                  {GENDER_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Coaching Branch</span>
                <select
                  value={form.coaching_branch}
                  onChange={(e) => setForm({ ...form, coaching_branch: e.target.value })}
                >
                  <option value="">-- Select Branch --</option>
                  {BRANCH_OPTIONS.map((branch) => (
                    <option key={branch} value={branch}>
                      {branch}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Experience (Optional)</span>
                <select
                  value={form.experience}
                  onChange={(e) => setForm({ ...form, experience: e.target.value })}
                >
                  <option value="">-- Select Experience --</option>
                  {EXPERIENCE_OPTIONS.map((exp) => (
                    <option key={exp} value={exp}>
                      {exp}
                    </option>
                  ))}
                </select>
              </label>

              <div className="field field-full">
                <span>Classes / Courses Taught</span>
                <div className="class-chip-grid">
                  {COURSE_OPTIONS.map((course) => {
                    const checked = form.assigned_classes.includes(course)
                    return (
                      <label key={course} className={`class-chip ${checked ? 'selected' : ''}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleClass(course)}
                        />
                        <span>{course}</span>
                      </label>
                    )
                  })}
                </div>
              </div>

              <label className="field field-full">
                <span>Residential Address</span>
                <textarea
                  rows="3"
                  placeholder="Full residential address..."
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                />
              </label>
            </div>

            <PassportPhotoField
              photoPath={form.photo_path}
              pendingDataUrl={pendingPhotoDataUrl}
              onSelectPhoto={(dataUrl) => setPendingPhotoDataUrl(dataUrl)}
              onClearPhoto={() => {
                setPendingPhotoDataUrl('')
                setForm((prev) => ({ ...prev, photo_path: '' }))
              }}
              onError={setError}
            />
          </div>
        </div>

        <div className="form-actions">
          <div className="form-actions-left">
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? 'Saving...' : isEditing ? 'Update Teacher' : 'Save Teacher'}
            </button>
            <button type="button" className="btn-secondary" onClick={onCancel} disabled={saving}>
              Cancel
            </button>
          </div>
          <button type="button" className="btn-warning" onClick={handleLockClick} disabled={saving}>
            <Lock size={16} /> {isEditing ? 'Lock Teacher' : 'Save & Lock'}
          </button>
        </div>
      </form>
    </div>
  )
}
