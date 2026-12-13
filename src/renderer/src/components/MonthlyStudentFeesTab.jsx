import { useState, useEffect, useCallback } from 'react'
import { ArrowLeft, Printer, FileText, Lock } from 'lucide-react'
import { requireApi, getErrorMessage } from '../utils/api'

const MONTHS = [
  { num: '01', label: 'January' },
  { num: '02', label: 'February' },
  { num: '03', label: 'March' },
  { num: '04', label: 'April' },
  { num: '05', label: 'May' },
  { num: '06', label: 'June' },
  { num: '07', label: 'July' },
  { num: '08', label: 'August' },
  { num: '09', label: 'September' },
  { num: '10', label: 'October' },
  { num: '11', label: 'November' },
  { num: '12', label: 'December' }
]

export default function MonthlyStudentFeesTab({
  student,
  onOpenMarkPaid,
  onOpenReceipt,
  onBack,
  refreshToken
}) {
  const currentYear = new Date().getFullYear()
  const [selectedYear, setSelectedYear] = useState(String(currentYear))
  const [history, setHistory] = useState([])
  const [error, setError] = useState('')

  const loadHistory = useCallback(async () => {
    try {
      const rows = await requireApi().getStudentMonthlyHistory({
        student_id: student.student_id,
        year: selectedYear
      })
      setHistory(rows)
      setError('')
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }, [student.student_id, selectedYear])

  useEffect(() => {
    let active = true
    const fetchInitial = async () => {
      try {
        const rows = await requireApi().getStudentMonthlyHistory({
          student_id: student.student_id,
          year: selectedYear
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
  }, [student.student_id, selectedYear, refreshToken])

  const byMonthKey = new Map(history.map((row) => [row.month_year, row]))
  const expectedFee = student.expected_fee ?? student.monthly_fee ?? 0
  const yearOptions = []
  for (let y = currentYear + 2; y >= currentYear - 4; y -= 1) {
    yearOptions.push(String(y))
  }

  return (
    <div>
      <div className="print-only-header">
        <h1>Lakshya Classes — Monthly Fee Statement ({selectedYear})</h1>
        <p>
          Student: {student.name} (Roll {student.roll_no}) · Branch:{' '}
          {student.coaching_branch || '-'} · Course: {student.class_grade} · Monthly Fee: ₹
          {expectedFee}
        </p>
      </div>

      <div className="page-header-row no-print">
        <div>
          <h2>
            {student.name} — Monthly Fees ({selectedYear})
          </h2>
          <p className="subtitle">
            Roll No: {student.roll_no} · Branch: {student.coaching_branch || '-'} · Course:{' '}
            {student.class_grade} · Monthly Fee: ₹{expectedFee}
          </p>
        </div>

        <div className="action-buttons">
          <label className="inline-filter-field">
            <span>Year:</span>
            <select value={selectedYear} onChange={(e) => setSelectedYear(e.target.value)}>
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="btn-secondary" onClick={() => window.print()}>
            <Printer size={16} /> Print Statement
          </button>
          <button type="button" className="btn-secondary" onClick={onBack}>
            <ArrowLeft size={16} /> Back to Fees List
          </button>
        </div>
      </div>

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
          {MONTHS.map((m) => {
            const monthKey = `${selectedYear}-${m.num}`
            const record = byMonthKey.get(monthKey)
            const isPaid = Boolean(record)
            const periodLabel = `${m.label} ${selectedYear}`
            return (
              <tr key={monthKey}>
                <td>
                  <strong>{m.label}</strong> <span className="cell-sub">{selectedYear}</span>
                </td>
                <td>
                  <span className={isPaid ? 'badge-paid' : 'badge-unpaid'}>
                    {isPaid ? 'Paid' : 'Unpaid'}
                  </span>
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
                  ) : (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() =>
                        onOpenMarkPaid({
                          student,
                          monthYear: monthKey,
                          periodLabel,
                          onSuccess: loadHistory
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
