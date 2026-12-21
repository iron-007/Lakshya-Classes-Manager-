import FormPreviewShell from './FormPreviewShell'
import { formatMonthKeyLabel } from '../utils/constants'
import { formatCurrency } from '../utils/format'

export default function AdmissionFormModal({ student, onClose }) {
  if (!student) return null

  const feeAmount = student.fee_amount ?? student.monthly_fee ?? 0
  const feeFrequency = student.fee_frequency || 'Monthly'
  const safeName = (student.name || 'student').replace(/[^a-z0-9-_]+/gi, '_')
  const safeRoll = (student.roll_no || 'form').replace(/[^a-z0-9-_]+/gi, '_')

  const metaBadges = [
    {
      label: 'Academic Session',
      value: student.academic_session || '-',
      className: 'admission-session-badge'
    },
    {
      label: 'Coaching Branch',
      value: student.coaching_branch || '-',
      className: 'admission-branch-badge'
    }
  ]
  if (student.is_active === 0) {
    metaBadges.push({
      label: 'Status',
      value: `Inactive (From ${formatMonthKeyLabel(student.inactive_month)})${student.inactive_reason ? ` — ${student.inactive_reason}` : ''}`,
      className: 'admission-session-badge'
    })
  }

  return (
    <FormPreviewShell
      previewTitle="Admission Form Preview"
      formTitle="Student Admission & Enrollment Form"
      metaBadges={metaBadges}
      photoPath={student.photo_path}
      photoAlt={`${student.name} passport photo`}
      defaultPdfName={`Admission-${safeName}-${safeRoll}.pdf`}
      pdfSuccessLabel="Admission Form PDF"
      onClose={onClose}
    >
      <div className="admission-section">
        <h4>1. Student Personal Details</h4>
        <div className="admission-grid">
          <div className="admission-item">
            <span className="label">Student Name</span>
            <span className="value">{student.name || '-'}</span>
          </div>
          <div className="admission-item">
            <span className="label">Roll No</span>
            <span className="value">{student.roll_no || 'Pending Lock'}</span>
          </div>
          <div className="admission-item">
            <span className="label">Date of Birth</span>
            <span className="value">{student.dob || '-'}</span>
          </div>
          <div className="admission-item">
            <span className="label">Age</span>
            <span className="value">
              {student.age !== null && student.age !== undefined && student.age !== ''
                ? `${student.age} Years`
                : '-'}
            </span>
          </div>
          <div className="admission-item">
            <span className="label">Gender</span>
            <span className="value">{student.gender || '-'}</span>
          </div>
          <div className="admission-item">
            <span className="label">Current School</span>
            <span className="value">{student.school_name || '-'}</span>
          </div>
          <div className="admission-item admission-item-full">
            <span className="label">Residential Address</span>
            <span className="value">{student.address || '-'}</span>
          </div>
        </div>
      </div>

      <div className="admission-section">
        <h4>2. Course &amp; Fee Plan</h4>
        <div className="admission-grid">
          <div className="admission-item">
            <span className="label">Course</span>
            <span className="value">{student.class_grade || '-'}</span>
          </div>
          <div className="admission-item">
            <span className="label">Academic Session</span>
            <span className="value">{student.academic_session || '-'}</span>
          </div>
          <div className="admission-item">
            <span className="label">Admission Date</span>
            <span className="value">{student.admission_date || '-'}</span>
          </div>
          <div className="admission-item">
            <span className="label">Fee Plan</span>
            <span className="value">
              {feeFrequency} — {formatCurrency(feeAmount)}
            </span>
          </div>
          {feeFrequency === 'Monthly' && (
            <div className="admission-item">
              <span className="label">Joining Month (Fee Start)</span>
              <span className="value">{student.joining_month || 'April'}</span>
            </div>
          )}
        </div>
      </div>

      <div className="admission-section">
        <h4>3. Parent / Guardian &amp; Contact Details</h4>
        <div className="admission-grid">
          <div className="admission-item">
            <span className="label">Parent / Guardian Name</span>
            <span className="value">{student.parent_name || '-'}</span>
          </div>
          <div className="admission-item">
            <span className="label">Parent Contact</span>
            <span className="value">{student.contact || '-'}</span>
          </div>
          <div className="admission-item">
            <span className="label">WhatsApp Number</span>
            <span className="value">{student.whatsapp_number || '-'}</span>
          </div>
        </div>
      </div>

      <div className="admission-declaration">
        <p>
          I hereby declare that the information provided above is true and accurate to the best of
          my knowledge, and I agree to abide by the rules and fee schedule of the institute.
        </p>
      </div>

      <div className="admission-signatures">
        <div className="signature-block">
          <div className="signature-line" />
          <span>Student Signature</span>
        </div>
        <div className="signature-block">
          <div className="signature-line" />
          <span>Parent / Guardian Signature</span>
        </div>
        <div className="signature-block">
          <div className="signature-line" />
          <span>Authorized Signatory</span>
        </div>
      </div>
    </FormPreviewShell>
  )
}
