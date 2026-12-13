import { useState, useRef } from 'react'
import { ArrowLeft, Lock } from 'lucide-react'
import PassportPhotoField from './PassportPhotoField'
import { ModernDatePicker } from './ModernDatePicker'
import { requireApi, getErrorMessage } from '../utils/api'
import {
  COURSE_OPTIONS,
  BRANCH_OPTIONS,
  GENDER_OPTIONS,
  ACADEMIC_SESSIONS,
  FEE_FREQUENCIES,
  JOINING_MONTH_OPTIONS,
  getTodayIso,
  calculateAgeFromDob
} from '../utils/constants'

function buildInitialStudentForm(student) {
  if (!student) {
    return {
      name: '',
      roll_no: '',
      dob: '',
      age: '',
      gender: '',
      photo_path: '',
      school_name: '',
      class_grade: '',
      coaching_branch: '',
      academic_session: '2026-27',
      admission_date: getTodayIso(),
      fee_frequency: 'Monthly',
      joining_month: 'April',
      fee_amount: '',
      parent_name: '',
      contact: '',
      whatsapp_number: '',
      address: ''
    }
  }

  const feeVal = student.fee_amount ?? student.monthly_fee ?? ''
  const feeFreq = student.fee_frequency === 'Yearly' ? 'Yearly' : 'Monthly'
  return {
    name: student.name || '',
    roll_no: student.roll_no || '',
    dob: student.dob || '',
    age: student.age !== null && student.age !== undefined ? String(student.age) : '',
    gender: student.gender || '',
    photo_path: student.photo_path || '',
    school_name: student.school_name || '',
    class_grade: student.class_grade || '',
    coaching_branch: student.coaching_branch || '',
    academic_session: student.academic_session || '2026-27',
    admission_date: student.admission_date || getTodayIso(),
    fee_frequency: feeFreq,
    joining_month: feeFreq === 'Monthly' ? student.joining_month || 'April' : '',
    fee_amount: feeVal !== '' ? String(feeVal) : '',
    parent_name: student.parent_name || '',
    contact: student.contact || '',
    whatsapp_number: student.whatsapp_number || '',
    address: student.address || ''
  }
}

export default function StudentFormTab({
  initialStudent,
  courseFees,
  onSaved,
  onCancel
}) {
  const isEditing = Boolean(initialStudent?.id)
  const [form, setForm] = useState(() => buildInitialStudentForm(initialStudent))
  const [sameAsParent, setSameAsParent] = useState(
    () =>
      Boolean(initialStudent?.contact) &&
      initialStudent?.whatsapp_number === initialStudent?.contact
  )
  const [pendingPhotoDataUrl, setPendingPhotoDataUrl] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const formRef = useRef(null)

  const getDefaultFeeFor = (course, frequency) => {
    if (!course) return ''
    const entry = courseFees.find((c) => c.course === course)
    if (!entry) return ''
    const amount = frequency === 'Yearly' ? entry.yearly_fee : entry.monthly_fee
    return amount !== undefined && amount !== null ? String(amount) : ''
  }

  const handleDobChange = (dob) => {
    const calculatedAge = calculateAgeFromDob(dob)
    setForm((prev) => ({
      ...prev,
      dob,
      age: dob ? calculatedAge : prev.age
    }))
  }

  const handleCourseChange = (course) => {
    setForm((prev) => ({
      ...prev,
      class_grade: course,
      fee_amount: getDefaultFeeFor(course, prev.fee_frequency)
    }))
  }

  const handleFrequencyChange = (frequency) => {
    setForm((prev) => ({
      ...prev,
      fee_frequency: frequency,
      joining_month: frequency === 'Monthly' ? prev.joining_month || 'April' : '',
      fee_amount: prev.class_grade ? getDefaultFeeFor(prev.class_grade, frequency) : prev.fee_amount
    }))
  }

  const handleParentContactChange = (contact) => {
    setForm((prev) => ({
      ...prev,
      contact,
      whatsapp_number: sameAsParent ? contact : prev.whatsapp_number
    }))
  }

  const handleSameAsParentToggle = (checked) => {
    setSameAsParent(checked)
    if (checked) {
      setForm((prev) => ({ ...prev, whatsapp_number: prev.contact }))
    }
  }

  const submitStudent = async ({ lockAfter = false } = {}) => {
    const trimmedName = form.name.trim()
    const trimmedRollNo = form.roll_no.trim()
    if (!trimmedName || !trimmedRollNo) {
      setError('Student Name and Roll No cannot be blank.')
      return
    }

    if (
      lockAfter &&
      !confirm(
        `Lock record for ${trimmedName} (Roll ${trimmedRollNo})? Once locked, it cannot be edited.`
      )
    ) {
      return
    }

    setError('')
    setSaving(true)

    try {
      const api = requireApi()
      let finalPhotoPath = form.photo_path

      if (pendingPhotoDataUrl) {
        const photoRes = await api.savePhoto({
          category: 'students',
          dataUrl: pendingPhotoDataUrl
        })
        finalPhotoPath = photoRes.path
      }

      const rawWhatsapp = sameAsParent ? form.contact : form.whatsapp_number
      const payload = {
        ...form,
        name: trimmedName,
        roll_no: trimmedRollNo,
        school_name: form.school_name.trim(),
        academic_session: form.academic_session.trim(),
        parent_name: form.parent_name.trim(),
        contact: form.contact.trim(),
        whatsapp_number: rawWhatsapp.trim(),
        address: form.address.trim(),
        photo_path: finalPhotoPath,
        age: form.age === '' ? null : Number(form.age),
        fee_amount: Number(form.fee_amount) || 0,
        joining_month: form.fee_frequency === 'Monthly' ? form.joining_month || 'April' : null
      }

      if (isEditing) {
        await api.updateStudent({ ...payload, id: initialStudent.id })
        if (lockAfter) {
          await api.lockStudent(initialStudent.id)
        }
      } else {
        await api.addStudent({ ...payload, is_locked: lockAfter ? 1 : 0 })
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
    await submitStudent({ lockAfter: false })
  }

  const handleLockClick = async () => {
    if (formRef.current && !formRef.current.reportValidity()) return
    await submitStudent({ lockAfter: true })
  }

  return (
    <div className="form-tab-container">
      <div className="page-header-row">
        <div>
          <h2>{isEditing ? `Edit Student — ${initialStudent.name}` : 'Add New Student'}</h2>
          <p className="subtitle">
            Fill in the student admission, course fee, and parent contact details. You can edit
            this record until you click Lock.
          </p>
        </div>
        <button type="button" className="btn-secondary back-btn" onClick={onCancel}>
          <ArrowLeft size={16} /> Back to Students
        </button>
      </div>

      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button type="button" className="btn-secondary" onClick={() => setError('')}>
            Dismiss
          </button>
        </div>
      )}

      <form ref={formRef} onSubmit={handleSubmit} className="dedicated-form-card">
        <div className="form-section">
          <h3>Student Information</h3>
          <div className="form-layout-with-photo">
            <div className="fields-grid">
              <label className="field">
                <span>Student Name *</span>
                <input
                  placeholder="Full Name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </label>

              <label className="field">
                <span>Roll No *</span>
                <input
                  placeholder="e.g., 101"
                  value={form.roll_no}
                  onChange={(e) => setForm({ ...form, roll_no: e.target.value })}
                  required
                />
              </label>

              <div className="field">
                <span>Date of Birth (DOB)</span>
                <ModernDatePicker
                  value={form.dob}
                  onChange={handleDobChange}
                  placeholder="Select DOB"
                  minYear={1990}
                  maxYear={new Date().getFullYear()}
                />
              </div>

              <label className="field">
                <span>Age</span>
                <input
                  type="number"
                  min="1"
                  max="100"
                  placeholder="Auto-calculated or enter manually"
                  value={form.age}
                  onChange={(e) => setForm({ ...form, age: e.target.value })}
                />
              </label>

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
                <span>Student School</span>
                <input
                  placeholder="Current School Name"
                  value={form.school_name}
                  onChange={(e) => setForm({ ...form, school_name: e.target.value })}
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

        <div className="form-section">
          <h3>Course & Fee Plan</h3>
          <div className="fields-grid">
            <label className="field">
              <span>Course *</span>
              <select
                value={form.class_grade}
                onChange={(e) => handleCourseChange(e.target.value)}
                required
              >
                <option value="">-- Select Course --</option>
                {COURSE_OPTIONS.map((course) => (
                  <option key={course} value={course}>
                    {course}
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
              <span>Academic Session</span>
              <input
                list="academic-session-options"
                placeholder="e.g., 2026-27"
                value={form.academic_session}
                onChange={(e) => setForm({ ...form, academic_session: e.target.value })}
              />
              <datalist id="academic-session-options">
                {ACADEMIC_SESSIONS.map((session) => (
                  <option key={session} value={session} />
                ))}
              </datalist>
            </label>

            <div className="field">
              <span>Admission Date</span>
              <ModernDatePicker
                value={form.admission_date}
                onChange={(admission_date) => setForm({ ...form, admission_date })}
                placeholder="Select Admission Date"
                minYear={2020}
              />
            </div>

            <label className="field">
              <span>Fee Frequency</span>
              <select
                value={form.fee_frequency}
                onChange={(e) => handleFrequencyChange(e.target.value)}
              >
                {FEE_FREQUENCIES.map((freq) => (
                  <option key={freq} value={freq}>
                    {freq}
                  </option>
                ))}
              </select>
            </label>

            {form.fee_frequency === 'Monthly' && (
              <label className="field">
                <span>Joining Month (Fee Starts From)</span>
                <select
                  value={form.joining_month}
                  onChange={(e) => setForm({ ...form, joining_month: e.target.value })}
                >
                  {JOINING_MONTH_OPTIONS.map((month) => (
                    <option key={month} value={month}>
                      {month}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="field">
              <span>Course-Wise Fees (₹ {form.fee_frequency}) *</span>
              <input
                type="number"
                min="0"
                step="any"
                placeholder="Enter fee amount"
                value={form.fee_amount}
                onChange={(e) => setForm({ ...form, fee_amount: e.target.value })}
                required
              />
            </label>
          </div>
        </div>

        <div className="form-section">
          <h3>Parent & Contact Details</h3>
          <div className="fields-grid">
            <label className="field">
              <span>Parent Name</span>
              <input
                placeholder="Father / Mother / Guardian Name"
                value={form.parent_name}
                onChange={(e) => setForm({ ...form, parent_name: e.target.value })}
              />
            </label>

            <label className="field">
              <span>Parent Contact</span>
              <input
                type="tel"
                placeholder="Phone Number"
                value={form.contact}
                onChange={(e) => handleParentContactChange(e.target.value)}
              />
            </label>

            <div className="field">
              <span>WhatsApp Number</span>
              <input
                type="tel"
                placeholder="WhatsApp Number"
                value={sameAsParent ? form.contact : form.whatsapp_number}
                disabled={sameAsParent}
                onChange={(e) => setForm({ ...form, whatsapp_number: e.target.value })}
              />
              <label className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={sameAsParent}
                  onChange={(e) => handleSameAsParentToggle(e.target.checked)}
                />
                <span>Same as Parent Contact</span>
              </label>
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
        </div>

        <div className="form-actions">
          <div className="form-actions-left">
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? 'Saving...' : isEditing ? 'Update Student' : 'Save Student'}
            </button>
            <button type="button" className="btn-secondary" onClick={onCancel} disabled={saving}>
              Cancel
            </button>
          </div>
          <button
            type="button"
            className="btn-warning"
            onClick={handleLockClick}
            disabled={saving}
          >
            <Lock size={16} /> {isEditing ? 'Lock Student' : 'Save & Lock'}
          </button>
        </div>
      </form>
    </div>
  )
}
