import { useState, useEffect } from 'react'
import { ArrowLeft, Printer, FileText, Lock, AlertCircle } from 'lucide-react'
import { requireApi, getErrorMessage } from '../utils/api'
import {
  getAcademicSessionMonths,
  getCurrentMonthKey,
  getLastCompletedMonthKey,
  formatMonthKeyLabel,
  isValidMonthKey
} from '../utils/constants'

export default function MonthlyStudentFeesTab({
  student,
  onOpenMarkPaid,
  onOpenReceipt,
  onBack,
  refreshToken
}) {
  const { startYear, sessionLabel, months } = getAcademicSessionMonths(
    student.academic_session,
    student.joining_month
  )
  const [history, setHistory] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const fetchInitial = async () => {
      try {
        const rows = await requireApi().getStudentMonthlyHistory({
          student_id: student.student_id,
          start_year: startYear
        })
        if (active) {
          setHistory(rows)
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
  }, [student.student_id, startYear, refreshToken])

  const byMonthKey = new Map(history.map((row) => [row.month_year, row]))
  const expectedFee = student.expected_fee ?? student.monthly_fee ?? 0
  const joiningLabel = student.joining_month || 'April'
  const isInactive = student.is_active === 0 || student.is_active === false
  const inactiveMonth =
    isInactive && isValidMonthKey(student.inactive_month) ? student.inactive_month.trim() : ''
  const currentMonthKey = getCurrentMonthKey()
  const lastCompletedKey = getLastCompletedMonthKey()
  const overdueMonths = months.filter(
    (m) =>
      m.key <= lastCompletedKey &&
      (!inactiveMonth || m.key < inactiveMonth) &&
      !byMonthKey.has(m.key)
  )
  const totalOverdueAmount = overdueMonths.length * (Number(expectedFee) || 0)

  return (
    <div>
      <div className="print-only-header">
        <h1>Lakshya Classes — Monthly Fee Statement ({sessionLabel})</h1>
        <p>
          Student: {student.name} (Roll {student.roll_no || 'Pending'}) · Branch:{' '}
          {student.coaching_branch || '-'} · Course: {student.class_grade} · Session:{' '}
          {sessionLabel} · Joining Month: {joiningLabel} · Monthly Fee: ₹{expectedFee}
        </p>
      </div>

      <div className="page-header-row no-print">
        <div>
          <h2>
            {student.name} — Monthly Fees ({sessionLabel})
          </h2>
          <p className="subtitle">
            Roll No: {student.roll_no || 'Pending'} · Branch: {student.coaching_branch || '-'} · Course:{' '}
            {student.class_grade} · Session: {sessionLabel} · From: {joiningLabel} · Monthly Fee:
            ₹{expectedFee}
          </p>
        </div>

        <div className="action-buttons">
          <button type="button" className="btn-secondary" onClick={() => window.print()}>
            <Printer size={16} /> Print Statement
          </button>
          <button type="button" className="btn-secondary" onClick={onBack}>
            <ArrowLeft size={16} /> Back to Fees List
          </button>
        </div>
      </div>

      {isInactive && (
        <div className="inactive-info-banner" role="status">
          <strong>Inactive Student</strong> — Left from {formatMonthKeyLabel(inactiveMonth)}
          {student.inactive_reason ? ` (${student.inactive_reason})` : ''}. Remaining unpaid months
          from {formatMonthKeyLabel(inactiveMonth)} onward are marked <strong>Left Early</strong>.
        </div>
      )}

      {overdueMonths.length > 0 && (
        <div className="due-alert-banner" role="status">
          <AlertCircle size={18} />
          <span>
            <strong>
              {overdueMonths.length} {overdueMonths.length === 1 ? 'Month' : 'Months'} Overdue:
            </strong>{' '}
            {overdueMonths.map((m) => m.shortLabel).join(', ')} (Total Due: ₹{totalOverdueAmount})
          </span>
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

      <table className="printable-table">
        <thead>
          <tr>
            <th>Month</th>
            <th>Status</th>
            <th>Paid Amount / Date</th>
            <th className="no-print">Action</th>
          </tr>
        </thead>
        <tbody>
          {months.map((m) => {
            const record = byMonthKey.get(m.key)
            const isPaid = Boolean(record)
            const isLeftEarly = !isPaid && Boolean(inactiveMonth) && m.key >= inactiveMonth
            const isOverdue = !isPaid && !isLeftEarly && m.key <= lastCompletedKey
            const isCurrentMonth = !isPaid && !isLeftEarly && m.key === currentMonthKey
            const periodLabel = `${m.label} ${m.year}`
            const statusClass = isPaid
              ? 'badge-paid'
              : isLeftEarly
                ? 'badge-left-early'
                : isOverdue
                  ? 'badge-unpaid'
                  : 'badge-neutral'
            const statusText = isPaid
              ? 'Paid'
              : isLeftEarly
                ? 'Left Early'
                : isOverdue
                  ? 'Overdue'
                  : isCurrentMonth
                    ? 'Current Month'
                    : 'Upcoming'
            return (
              <tr key={m.key}>
                <td>
                  <strong>{m.label}</strong> <span className="cell-sub">{m.year}</span>
                </td>
                <td>
                  <span className={statusClass}>{statusText}</span>
                </td>
                <td>
                  {isPaid ? (
                    <div>
                      ₹{record.amount_paid} ({record.payment_date})
                      {record.notes && <div className="cell-sub">{record.notes}</div>}
                    </div>
                  ) : (
                    '-'
                  )}
                </td>
                <td className="no-print">
                  {isPaid ? (
                    <div className="action-buttons">
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() =>
                          onOpenReceipt({
                            ...student,
                            fee_id: record.fee_id,
                            fee_frequency: 'Monthly',
                            expected_fee: expectedFee,
                            amount_paid: record.amount_paid,
                            payment_date: record.payment_date,
                            notes: record.notes,
                            period_label: periodLabel
                          })
                        }
                      >
                        <FileText size={14} /> Receipt
                      </button>
                      <span className="locked-pill" title="Monthly payment cannot be updated once paid">
                        <Lock size={13} /> Locked
                      </span>
                    </div>
                  ) : isLeftEarly ? (
                    <span className="cell-sub">No fee applicable</span>
                  ) : (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() =>
                        onOpenMarkPaid({
                          student,
                          monthYear: m.key,
                          periodLabel
                        })
                      }
                    >
                      Mark Paid
                    </button>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
