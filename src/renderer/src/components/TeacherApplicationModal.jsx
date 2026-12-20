import FormPreviewShell from './FormPreviewShell'
import { parseAssignedClasses, formatMonthKeyLabel } from '../utils/constants'

export default function TeacherApplicationModal({ teacher, onClose }) {
  if (!teacher) return null

  const safeName = (teacher.name || 'teacher').replace(/[^a-z0-9-_]+/gi, '_')
  const assignedClasses = parseAssignedClasses(teacher.assigned_classes)

  const metaBadges = [
    {
      label: 'Coaching Branch',
      value: teacher.coaching_branch || '-',
      className: 'admission-branch-badge'
    }
  ]
  if (teacher.is_active === 0) {
    metaBadges.push({
      label: 'Status',
      value: `Inactive (From ${formatMonthKeyLabel(teacher.inactive_month)})${teacher.inactive_reason ? ` — ${teacher.inactive_reason}` : ''}`,
      className: 'admission-session-badge'
    })
  }

  return (
    <FormPreviewShell
      previewTitle="Teacher Application Form Preview"
      formTitle="Teacher Application & Faculty Joining Form"
      metaBadges={metaBadges}
      photoPath={teacher.photo_path}
      photoAlt={`${teacher.name} passport photo`}
      defaultPdfName={`Teacher-Application-${safeName}.pdf`}
      pdfSuccessLabel="Teacher Application Form PDF"
      onClose={onClose}
    >
      <div className="admission-section">
        <h4>1. Personal Details</h4>
        <div className="admission-grid">
          <div className="admission-item">
            <span className="label">Teacher Name</span>
            <span className="value">{teacher.name || '-'}</span>
          </div>
          <div className="admission-item">
            <span className="label">Contact Number</span>
            <span className="value">{teacher.contact || '-'}</span>
          </div>
          <div className="admission-item">
            <span className="label">Date of Birth</span>
            <span className="value">{teacher.dob || '-'}</span>
          </div>
          <div className="admission-item">
            <span className="label">Gender</span>
            <span className="value">{teacher.gender || '-'}</span>
          </div>
          <div className="admission-item admission-item-full">
            <span className="label">Residential Address</span>
            <span className="value">{teacher.address || '-'}</span>
          </div>
        </div>
      </div>

      <div className="admission-section">
        <h4>2. Academic &amp; Teaching Profile</h4>
        <div className="admission-grid">
          <div className="admission-item">
            <span className="label">Subject Specialty</span>
            <span className="value">{teacher.subject || '-'}</span>
          </div>
          <div className="admission-item">
            <span className="label">Experience</span>
            <span className="value">{teacher.experience || '-'}</span>
          </div>
          <div className="admission-item">
            <span className="label">Coaching Branch</span>
            <span className="value">{teacher.coaching_branch || '-'}</span>
          </div>
          <div className="admission-item">
            <span className="label">Classes Taught</span>
            <span className="value">
              {assignedClasses.length > 0 ? assignedClasses.join(', ') : '-'}
            </span>
          </div>
        </div>
      </div>

      <div className="admission-declaration">
        <p>
          I hereby declare that the information furnished above is true and accurate to the best
          of my knowledge, and I agree to abide by the academic and conduct policies of Lakshya
          Classes.
        </p>
      </div>

      <div className="admission-signatures">
        <div className="signature-block">
          <div className="signature-line" />
          <span>Teacher Signature</span>
        </div>
        <div className="signature-block">
          <div className="signature-line" />
          <span>Branch Coordinator</span>
        </div>
        <div className="signature-block">
          <div className="signature-line" />
          <span>Authorized Signatory</span>
        </div>
      </div>
    </FormPreviewShell>
  )
}
