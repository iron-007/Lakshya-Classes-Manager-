import FormPreviewShell from './FormPreviewShell'
import { formatCurrency } from '../utils/format'

export default function FeeReceiptModal({ receipt, onClose }) {
  if (!receipt) return null

  const receiptNo = receipt.fee_id ? `LC-${String(receipt.fee_id).padStart(4, '0')}` : 'LC-PAID'
  const safeName = (receipt.name || 'student').replace(/[^a-z0-9-_]+/gi, '_')
  const safePeriod = (receipt.period_label || 'fee').replace(/[^a-z0-9-_]+/gi, '_')

  return (
    <FormPreviewShell
      previewTitle="Fee Payment Receipt Preview"
      formTitle="Official Fee Payment Receipt"
      metaBadges={[
        {
          label: 'Receipt No',
          value: receiptNo,
          className: 'admission-session-badge'
        },
        {
          label: 'Coaching Branch',
          value: receipt.coaching_branch || '-',
          className: 'admission-branch-badge'
        }
      ]}
      showPhoto={false}
      headerRightContent={
        <div className="receipt-status-box">
          <span className="receipt-paid-stamp">PAID</span>
          <span className="receipt-date-text">Date: {receipt.payment_date || '-'}</span>
        </div>
      }
      defaultPdfName={`Receipt-${safeName}-${safePeriod}.pdf`}
      pdfSuccessLabel="Fee Receipt PDF"
      onClose={onClose}
    >
      <div className="admission-section">
        <h4>1. Student Details</h4>
        <div className="admission-grid">
          <div className="admission-item">
            <span className="label">Student Name</span>
            <span className="value">{receipt.name || '-'}</span>
          </div>
          <div className="admission-item">
            <span className="label">Roll No</span>
            <span className="value">{receipt.roll_no || 'Pending Lock'}</span>
          </div>
          <div className="admission-item">
            <span className="label">Course</span>
            <span className="value">{receipt.class_grade || '-'}</span>
          </div>
          <div className="admission-item">
            <span className="label">Academic Session</span>
            <span className="value">{receipt.academic_session || '-'}</span>
          </div>
        </div>
      </div>

      <div className="admission-section">
        <h4>2. Payment Details</h4>
        <div className="admission-grid">
          <div className="admission-item">
            <span className="label">Fee Plan</span>
            <span className="value">{receipt.fee_frequency || 'Monthly'}</span>
          </div>
          <div className="admission-item">
            <span className="label">Fee Period</span>
            <span className="value">{receipt.period_label || '-'}</span>
          </div>
          <div className="admission-item">
            <span className="label">Scheduled Fee</span>
            <span className="value">{formatCurrency(receipt.expected_fee ?? 0)}</span>
          </div>
          <div className="admission-item">
            <span className="label">Amount Paid</span>
            <span className="value">
              <strong>{formatCurrency(receipt.amount_paid ?? 0)}</strong>
            </span>
          </div>
          <div className="admission-item">
            <span className="label">Payment Date</span>
            <span className="value">{receipt.payment_date || '-'}</span>
          </div>
          <div className="admission-item">
            <span className="label">Notes / Mode</span>
            <span className="value">{receipt.notes || '-'}</span>
          </div>
        </div>
      </div>

      <div className="admission-declaration">
        <p>
          Received with thanks from <strong>{receipt.name}</strong> towards{' '}
          <strong>{receipt.period_label}</strong> {receipt.fee_frequency?.toLowerCase()} fee at
          Lakshya Classes.
        </p>
      </div>

      <div className="admission-signatures receipt-signatures">
        <div className="signature-block">
          <div className="signature-line" />
          <span>Parent / Student Signature</span>
        </div>
        <div className="signature-block">
          <div className="signature-line" />
          <span>Authorized Signatory / Cashier</span>
        </div>
      </div>
    </FormPreviewShell>
  )
}
