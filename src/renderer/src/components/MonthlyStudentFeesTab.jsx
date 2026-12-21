import { useState, useEffect } from 'react'
import { Printer, FileText, Lock, ChevronRight } from 'lucide-react'
import { InitialsAvatar } from './SharedUI'
import { requireApi, getErrorMessage } from '../utils/api'
import { formatCurrency } from '../utils/format'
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

  // Esc returns back to Fees List when no modal/dialog/popover is open
  useEffect(() => {
    const handleEsc = (e) => {
      if (
        e.key === 'Escape' &&
        !document.querySelector('.modal-overlay') &&
        !document.querySelector('.dialog-overlay') &&
        !document.querySelector('.calendar-popover')
      ) {
        onBack()
      }
    }
    document.addEventListener('keydown', handleEsc)
    return () => document.removeEventListener('keydown', handleEsc)
  }, [onBack])

  const byMonthKey = new Map(history.map((row) => [row.month_year, row]))
  const expectedFee = Number(student.expected_fee ?? student.monthly_fee ?? 0) || 0
  const joiningLabel = student.joining_month || 'April'
  const isInactive = student.is_active === 0 || student.is_active === false
  const inactiveMonth =
    isInactive && isValidMonthKey(student.inactive_month) ? student.inactive_month.trim() : ''
  const currentMonthKey = getCurrentMonthKey()
  const lastCompletedKey = getLastCompletedMonthKey()

  const applicableMonths = months.filter(
    (m) => byMonthKey.has(m.key) || !inactiveMonth || m.key < inactiveMonth
  )
  const paidMonthsCount = months.filter((m) => byMonthKey.has(m.key)).length
  const totalPaidAmount = history.reduce((sum, r) => sum + (Number(r.amount_paid) || 0), 0)
  const overdueMonths = months.filter(
    (m) =>
      m.key <= lastCompletedKey &&
      (!inactiveMonth || m.key < inactiveMonth) &&
      !byMonthKey.has(m.key)
  )
  const totalOverdueAmount = overdueMonths.length * expectedFee
  const denominator = Math.max(1, applicableMonths.length)
  const progressPct =
    applicableMonths.length === 0
      ? 100
      : Math.min(100, Math.round((paidMonthsCount / denominator) * 100))

  return (
    <div className="monthly-ledger-view list-view-root">
      <div className="print-only-header">
        <h1>Lakshya Classes — Monthly Fee Statement ({sessionLabel})</h1>
        <p>
          Student: {student.name} (Roll {student.roll_no || 'Pending'}) · Branch:{' '}
          {student.coaching_branch || '-'} · Course: {student.class_grade} · Session: {sessionLabel}{' '}
          · Joining Month: {joiningLabel} · Monthly Fee: {formatCurrency(expectedFee)}
          {isInactive
            ? ` · Status: Inactive (From ${formatMonthKeyLabel(inactiveMonth)}${student.inactive_reason ? ` — ${student.inactive_reason}` : ''})`
            : ''}
        </p>
      </div>

      <div className="breadcrumb-row no-print">
        <button type="button" className="breadcrumb-link" onClick={onBack}>
          Fees Tracker
        </button>
        <ChevronRight size={13} />
        <span className="breadcrumb-current">{student.name}</span>
      </div>

      <div className="page-header-row no-print">
        <h2>
          {student.name} — Monthly Fees ({sessionLabel})
        </h2>
        <button type="button" className="btn-secondary" onClick={() => window.print()}>
          <Printer size={15} /> Print Statement
        </button>
      </div>

      {/* Summary Header Card */}
      <div className="student-summary-card">
        <div className="summary-card-top">
          <div className="summary-identity">
            <span className="no-print">
              <InitialsAvatar photoPath={student.photo_path} name={student.name} size="lg" />
            </span>
            <div>
              <div style={{ fontSize: '1.08rem', fontWeight: 700, color: 'var(--ink-heading)' }}>
                {student.name}
              </div>
              <div className="summary-pills-row">
                <span className="roll-pill">{student.roll_no || 'Pending Lock'}</span>
                <span className="pill-blue">{student.class_grade}</span>
                {student.coaching_branch && (
                  <span className="pill-slate">{student.coaching_branch}</span>
                )}
                <span className="pill-slate tabular-nums">{formatCurrency(expectedFee)} /mo</span>
                <span className="pill-slate">From {joiningLabel}</span>
                {isInactive && (
                  <span className="badge-left-early">
                    Inactive · From {formatMonthKeyLabel(inactiveMonth)}
                    {student.inactive_reason ? ` (${student.inactive_reason})` : ''}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="summary-totals-grid">
            <div className="summary-stat">
              <span className="summary-stat-label">Paid Total</span>
              <span className="summary-stat-value emerald">{formatCurrency(totalPaidAmount)}</span>
            </div>
            <div className="summary-stat">
              <span className="summary-stat-label">Overdue Total</span>
              <span className={`summary-stat-value ${totalOverdueAmount > 0 ? 'rose' : ''}`}>
                {formatCurrency(totalOverdueAmount)}
              </span>
            </div>
          </div>
        </div>

        <div className="progress-block">
          <div className="progress-meta">
            <span>
              <strong className="tabular-nums">
                {paidMonthsCount} of {applicableMonths.length}
              </strong>{' '}
              applicable {applicableMonths.length === 1 ? 'month' : 'months'} paid
              {overdueMonths.length > 0 && (
                <span style={{ color: 'var(--rose-text)', fontWeight: 600 }}>
                  {' '}
                  · {overdueMonths.length} overdue (
                  {overdueMonths.map((m) => m.shortLabel).join(', ')})
                </span>
              )}
            </span>
            <strong className="tabular-nums">{progressPct}%</strong>
          </div>
          <div className="progress-track" aria-label={`Payment progress ${progressPct}%`}>
            <div className="progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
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

      <div className="table-scroll-wrap">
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
              const rowClass = isPaid
                ? 'row-accent-paid'
                : isOverdue
                  ? 'row-accent-overdue'
                  : isLeftEarly
                    ? 'row-accent-left-early'
                    : ''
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
                <tr key={m.key} className={rowClass}>
                  <td>
                    <strong>{m.label}</strong>{' '}
                    <span className="cell-sub tabular-nums">{m.year}</span>
                  </td>
                  <td>
                    <span className={statusClass}>{statusText}</span>
                  </td>
                  <td>
                    {isPaid ? (
                      <div className="tabular-nums">
                        <strong>{formatCurrency(record.amount_paid)}</strong>
                        <span className="cell-sub"> · {record.payment_date}</span>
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
                          className="btn-soft-primary btn-sm"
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
                          <FileText size={13} /> Receipt
                        </button>
                        <span
                          className="locked-pill"
                          title="Monthly payment cannot be updated once paid"
                        >
                          <Lock size={11} /> Locked
                        </span>
                      </div>
                    ) : isLeftEarly ? (
                      <span className="cell-sub">No fee applicable</span>
                    ) : (
                      <button
                        type="button"
                        className="btn-soft-emerald btn-sm"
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
    </div>
  )
}
