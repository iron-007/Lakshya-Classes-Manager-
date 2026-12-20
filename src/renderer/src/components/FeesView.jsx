import { useState, useEffect } from 'react'
import { Printer, FileText, Eye, X } from 'lucide-react'
import { ModernDatePicker } from './ModernDatePicker'
import MonthlyStudentFeesTab from './MonthlyStudentFeesTab'
import FeeReceiptModal from './FeeReceiptModal'
import { requireApi, getErrorMessage } from '../utils/api'
import {
  COURSE_OPTIONS,
  BRANCH_OPTIONS,
  ACADEMIC_SESSIONS,
  getCurrentAcademicSession,
  isValidAcademicSession,
  canonicalizeAcademicSession,
  formatMonthKeyLabel,
  getTodayIso
} from '../utils/constants'

export default function FeesView() {
  const defaultSession = getCurrentAcademicSession()
  const [feeFrequency, setFeeFrequency] = useState('Monthly') // Monthly | Yearly
  const [academicSession, setAcademicSession] = useState(() => getCurrentAcademicSession())
  const [studentStatusFilter, setStudentStatusFilter] = useState('active') // active | inactive | all
  const [search, setSearch] = useState('')
  const [branchFilter, setBranchFilter] = useState('')
  const [classFilter, setClassFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('All') // All | Paid | Unpaid (Yearly only)
  const [duesFilter, setDuesFilter] = useState('All') // All | Due | Clear (Monthly only)
  const [records, setRecords] = useState([])

  // Dedicated tab state for viewing a Monthly student's Jan-Dec ledger
  const [monthlyStudentTab, setMonthlyStudentTab] = useState(null) // { active: boolean, student }
  const [ledgerRefreshToken, setLedgerRefreshToken] = useState(0)

  // Payment modal state (used for Monthly Jan-Dec Mark Paid & Yearly Mark Paid / Update)
  const [paymentModal, setPaymentModal] = useState(null)
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentDate, setPaymentDate] = useState(getTodayIso())
  const [paymentNotes, setPaymentNotes] = useState('')
  const [paymentError, setPaymentError] = useState('')
  const [savingPayment, setSavingPayment] = useState(false)

  // Receipt modal state
  const [receiptData, setReceiptData] = useState(null)
  const [error, setError] = useState('')

  const trimmedSession = academicSession.trim()
  const isYearlySessionValid = !trimmedSession || isValidAcademicSession(trimmedSession)
  const normalizedSession =
    canonicalizeAcademicSession(trimmedSession || defaultSession) || defaultSession
  const activePeriodKey = feeFrequency === 'Yearly' ? `YEARLY:${normalizedSession}` : ''

  const loadFees = async () => {
    try {
      const data = await requireApi().getFeesStatus({
        fee_frequency: feeFrequency,
        period_key: activePeriodKey,
        class_grade: classFilter,
        coaching_branch: branchFilter,
        student_status: studentStatusFilter
      })
      setRecords(data)
      setError('')
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  useEffect(() => {
    let active = true
    const fetchInitial = async () => {
      try {
        const data = await requireApi().getFeesStatus({
          fee_frequency: feeFrequency,
          period_key: activePeriodKey,
          class_grade: classFilter,
          coaching_branch: branchFilter,
          student_status: studentStatusFilter
        })
        if (active) {
          setRecords(data)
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
  }, [feeFrequency, activePeriodKey, classFilter, branchFilter, studentStatusFilter])

  const openPaymentModal = ({ student, frequency, monthYear, periodLabel, isUpdate = false }) => {
    const expectedFee = student.expected_fee ?? student.monthly_fee ?? 0
    const initialAmount =
      isUpdate && student.amount_paid !== null && student.amount_paid !== undefined
        ? student.amount_paid
        : expectedFee
    setError('')
    setPaymentError('')
    setPaymentModal({
      student,
      frequency,
      monthYear,
      periodLabel,
      isUpdate
    })
    setPaymentAmount(String(initialAmount))
    setPaymentDate((isUpdate && student.payment_date) || getTodayIso())
    setPaymentNotes((isUpdate && student.notes) || '')
  }

  const handleSavePayment = async (e) => {
    e.preventDefault()
    if (!paymentModal) return

    const expectedFee = paymentModal.student.expected_fee ?? paymentModal.student.monthly_fee ?? 0
    const parsedAmount = Number(paymentAmount)
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setPaymentError('Please enter a valid fee amount.')
      return
    }

    setPaymentError('')
    setSavingPayment(true)
    try {
      await requireApi().markFeePaid({
        student_id: paymentModal.student.student_id,
        month_year: paymentModal.monthYear,
        fee_frequency: paymentModal.frequency,
        amount_paid: paymentAmount === '' ? expectedFee : parsedAmount,
        payment_date: paymentDate || getTodayIso(),
        notes: paymentNotes
      })
      setPaymentModal(null)
      if (paymentModal.frequency === 'Monthly') {
        setLedgerRefreshToken((n) => n + 1)
      }
      await loadFees()
    } catch (err) {
      setPaymentError(getErrorMessage(err))
    } finally {
      setSavingPayment(false)
    }
  }

  useEffect(() => {
    if (!paymentModal) return undefined
    const handleKeyDown = (e) => {
      if (
        e.key === 'Escape' &&
        !savingPayment &&
        !document.querySelector('.dialog-overlay') &&
        !document.querySelector('.calendar-popover')
      ) {
        setPaymentModal(null)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [paymentModal, savingPayment])

  const q = search.trim().toLowerCase()
  const searchedRecords = records.filter((r) =>
    q
      ? (r.name || '').toLowerCase().includes(q) || (r.roll_no || '').toLowerCase().includes(q)
      : true
  )

  const displayed =
    feeFrequency === 'Yearly'
      ? searchedRecords.filter((r) =>
          statusFilter === 'All' ? true : r.status === statusFilter
        )
      : searchedRecords.filter((r) => {
          if (duesFilter === 'Due') return (r.due_count || 0) > 0
          if (duesFilter === 'Clear') return (r.due_count || 0) === 0
          return true
        })

  const unpaidCount = searchedRecords.filter((r) => r.status === 'Unpaid').length
  const dueStudentsCount = searchedRecords.filter((r) => (r.due_count || 0) > 0).length
  const availableCourses = [...new Set([...COURSE_OPTIONS, ...records.map((r) => r.class_grade)])].filter(
    Boolean
  )
  const availableBranches = [
    ...new Set([...BRANCH_OPTIONS, ...records.map((r) => r.coaching_branch)])
  ].filter(Boolean)

  const hasActiveFilters = Boolean(
    search ||
      branchFilter ||
      classFilter ||
      studentStatusFilter !== 'active' ||
      (feeFrequency === 'Yearly' && statusFilter !== 'All') ||
      (feeFrequency === 'Monthly' && duesFilter !== 'All')
  )

  const isMonthlyStudentTabActive =
    feeFrequency === 'Monthly' && Boolean(monthlyStudentTab?.active)

  return (
    <div>
      {feeFrequency === 'Monthly' && monthlyStudentTab && (
        <div className="workspace-tabs no-print" role="tablist" aria-label="Monthly fees tabs">
          <button
            type="button"
            role="tab"
            aria-selected={!isMonthlyStudentTabActive}
            className={`workspace-tab ${!isMonthlyStudentTabActive ? 'active' : ''}`}
            onClick={() => setMonthlyStudentTab((prev) => ({ ...prev, active: false }))}
          >
            Fees List
          </button>
          <div className={`workspace-tab ${isMonthlyStudentTabActive ? 'active' : ''}`}>
            <button
              type="button"
              role="tab"
              aria-selected={isMonthlyStudentTabActive}
              className="workspace-tab-label"
              onClick={() => setMonthlyStudentTab((prev) => ({ ...prev, active: true }))}
            >
              {monthlyStudentTab.student.name} — Monthly Fees
            </button>
            <button
              type="button"
              className="workspace-tab-close"
              aria-label="Close tab"
              onClick={() => setMonthlyStudentTab(null)}
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {isMonthlyStudentTabActive ? (
        <MonthlyStudentFeesTab
          key={monthlyStudentTab.student.student_id}
          student={monthlyStudentTab.student}
          refreshToken={ledgerRefreshToken}
          onBack={() => setMonthlyStudentTab(null)}
          onOpenReceipt={(receipt) => setReceiptData(receipt)}
          onOpenMarkPaid={({ student, monthYear, periodLabel }) =>
            openPaymentModal({
              student,
              frequency: 'Monthly',
              monthYear,
              periodLabel,
              isUpdate: false
            })
          }
        />
      ) : (
        <>
          <div className="print-only-header">
            <h1>Lakshya Classes — {feeFrequency} Fee Students List</h1>
            <p>
              Printed on {new Date().toLocaleDateString()} · Total Students: {displayed.length}
              {feeFrequency === 'Yearly' ? ` · Session: ${normalizedSession}` : ''}
              {branchFilter ? ` · Branch: ${branchFilter}` : ''}
              {classFilter ? ` · Course: ${classFilter}` : ''}
              {studentStatusFilter !== 'active'
                ? ` · Students: ${studentStatusFilter === 'inactive' ? 'Inactive Only' : 'All (Active & Inactive)'}`
                : ''}
              {feeFrequency === 'Yearly' && statusFilter !== 'All'
                ? ` · Status: ${statusFilter}`
                : ''}
              {feeFrequency === 'Monthly' && duesFilter !== 'All'
                ? ` · Dues: ${duesFilter === 'Due' ? 'Pending Dues Only' : 'Up to Date'}`
                : ''}
            </p>
          </div>

          <div className="page-header-row no-print">
            <h2>Course-Wise Fees Tracker</h2>
            <button type="button" className="btn-secondary" onClick={() => window.print()}>
              <Printer size={16} /> Print List
            </button>
          </div>

          {error && (
            <div className="error-banner no-print" role="alert">
              <span>{error}</span>
              <button type="button" className="btn-secondary" onClick={() => setError('')}>
                Dismiss
              </button>
            </div>
          )}

          <div className="frequency-tabs no-print" role="tablist" aria-label="Fee frequency view">
            <button
              type="button"
              role="tab"
              aria-selected={feeFrequency === 'Monthly'}
              className={`workspace-tab ${feeFrequency === 'Monthly' ? 'active' : ''}`}
              onClick={() => setFeeFrequency('Monthly')}
            >
              Monthly Fee Students
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={feeFrequency === 'Yearly'}
              className={`workspace-tab ${feeFrequency === 'Yearly' ? 'active' : ''}`}
              onClick={() => {
                setMonthlyStudentTab(null)
                setFeeFrequency('Yearly')
              }}
            >
              Yearly Fee Students
            </button>
          </div>

          {feeFrequency === 'Yearly' && !isYearlySessionValid && (
            <div className="error-banner no-print" role="alert">
              <span>
                Invalid Academic Session &ldquo;{trimmedSession}&rdquo;. Enter a 1-year session
                such as {defaultSession}. Showing {defaultSession} records instead.
              </span>
            </div>
          )}

          <div className="filter-bar no-print">
            <input
              placeholder="Search by student name or roll no..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

            {feeFrequency === 'Yearly' && (
              <label className="inline-filter-field">
                <span>Session:</span>
                <input
                  list="fees-session-options"
                  placeholder="e.g., 2026-27"
                  value={academicSession}
                  onChange={(e) => setAcademicSession(e.target.value)}
                />
                <datalist id="fees-session-options">
                  {ACADEMIC_SESSIONS.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </label>
            )}

            <select
              value={studentStatusFilter}
              onChange={(e) => {
                setMonthlyStudentTab(null)
                setStudentStatusFilter(e.target.value)
              }}
              aria-label="Filter by student active status"
            >
              <option value="active">Active Students</option>
              <option value="inactive">Inactive Students</option>
              <option value="all">All Students (Active &amp; Inactive)</option>
            </select>

            <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}>
              <option value="">All Branches</option>
              {availableBranches.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>

            <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
              <option value="">All Courses</option>
              {availableCourses.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            {feeFrequency === 'Yearly' ? (
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="All">All Students ({searchedRecords.length})</option>
                <option value="Unpaid">Unpaid Only ({unpaidCount})</option>
                <option value="Paid">Paid Only ({searchedRecords.length - unpaidCount})</option>
              </select>
            ) : (
              <select value={duesFilter} onChange={(e) => setDuesFilter(e.target.value)}>
                <option value="All">All Students ({searchedRecords.length})</option>
                <option value="Due">Pending Dues Only ({dueStudentsCount})</option>
                <option value="Clear">
                  Up to Date ({searchedRecords.length - dueStudentsCount})
                </option>
              </select>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setSearch('')
                  setBranchFilter('')
                  setClassFilter('')
                  setStudentStatusFilter('active')
                  setStatusFilter('All')
                  setDuesFilter('All')
                }}
              >
                Clear Filters
              </button>
            )}
          </div>

          {feeFrequency === 'Monthly' ? (
            <table className="printable-table">
              <thead>
                <tr>
                  <th>Roll No</th>
                  <th>Student Name</th>
                  <th>Branch</th>
                  <th>Course &amp; Session</th>
                  <th>Monthly Fee</th>
                  <th>Pending Dues</th>
                  <th className="no-print">Action</th>
                </tr>
              </thead>
              <tbody>
                {displayed.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="empty-row">
                      No monthly fee students found for the selected filters.
                    </td>
                  </tr>
                ) : (
                  displayed.map((r) => {
                    const expectedFee = r.expected_fee ?? r.monthly_fee ?? 0
                    const dueCount = r.due_count || 0
                    const dueMonths = Array.isArray(r.due_months) ? r.due_months : []
                    const totalDue = r.total_due || 0
                    return (
                      <tr key={r.student_id}>
                        <td>{r.roll_no || <span className="cell-sub">Pending</span>}</td>
                        <td>
                          <strong>{r.name}</strong>
                          {r.is_active === 0 && (
                            <div className="cell-sub">
                              Inactive · From {formatMonthKeyLabel(r.inactive_month)}
                            </div>
                          )}
                        </td>
                        <td>{r.coaching_branch || '-'}</td>
                        <td>
                          <div>{r.class_grade}</div>
                          {r.academic_session && (
                            <div className="cell-sub">{r.academic_session}</div>
                          )}
                        </td>
                        <td>
                          <div>₹{expectedFee}</div>
                          {r.joining_month && (
                            <div className="cell-sub">From {r.joining_month}</div>
                          )}
                        </td>
                        <td>
                          {dueCount > 0 ? (
                            <div>
                              <span className="badge-unpaid">
                                {dueCount} {dueCount === 1 ? 'Month' : 'Months'} Due
                              </span>
                              <div className="cell-sub">
                                {dueMonths.join(', ')} · ₹{totalDue}
                              </div>
                            </div>
                          ) : r.is_active === 0 ? (
                            <span className="badge-left-early">Left Early</span>
                          ) : (
                            <span className="badge-paid">Up to Date</span>
                          )}
                        </td>
                        <td className="no-print">
                          <button
                            type="button"
                            className="btn-primary"
                            onClick={() =>
                              setMonthlyStudentTab({ active: true, student: r })
                            }
                          >
                            <Eye size={15} /> View
                          </button>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className="printable-table">
              <thead>
                <tr>
                  <th>Roll No</th>
                  <th>Student Name</th>
                  <th>Branch</th>
                  <th>Course &amp; Session</th>
                  <th>Yearly Fee</th>
                  <th>Status</th>
                  <th>Paid Amount / Date</th>
                  <th className="no-print">Action</th>
                </tr>
              </thead>
              <tbody>
                {displayed.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="empty-row">
                      No yearly fee students found for the selected filters.
                    </td>
                  </tr>
                ) : (
                  displayed.map((r) => {
                    const expectedFee = r.expected_fee ?? r.monthly_fee ?? 0
                    const isPaid = r.status === 'Paid'
                    const sessionLabel = `Session ${normalizedSession}`
                    return (
                      <tr key={r.student_id}>
                        <td>{r.roll_no || <span className="cell-sub">Pending</span>}</td>
                        <td>
                          <strong>{r.name}</strong>
                          {r.is_active === 0 && (
                            <div className="cell-sub">
                              Inactive · From {formatMonthKeyLabel(r.inactive_month)}
                            </div>
                          )}
                        </td>
                        <td>{r.coaching_branch || '-'}</td>
                        <td>
                          <div>{r.class_grade}</div>
                          {r.academic_session && (
                            <div className="cell-sub">{r.academic_session}</div>
                          )}
                        </td>
                        <td>₹{expectedFee}</td>
                        <td>
                          <span
                            className={
                              isPaid
                                ? 'badge-paid'
                                : r.is_active === 0
                                  ? 'badge-left-early'
                                  : 'badge-unpaid'
                            }
                          >
                            {isPaid ? 'Paid' : r.is_active === 0 ? 'Left Early' : r.status}
                          </span>
                        </td>
                        <td>
                          {isPaid ? (
                            <div>
                              ₹{r.amount_paid} ({r.payment_date})
                              {r.notes && <div className="cell-sub">{r.notes}</div>}
                            </div>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="no-print">
                          <div className="action-buttons">
                            <button
                              type="button"
                              className="btn-primary"
                              onClick={() =>
                                openPaymentModal({
                                  student: r,
                                  frequency: 'Yearly',
                                  monthYear: activePeriodKey,
                                  periodLabel: sessionLabel,
                                  isUpdate: isPaid
                                })
                              }
                            >
                              {isPaid ? 'Update' : 'Mark Paid'}
                            </button>
                            {isPaid && (
                              <button
                                type="button"
                                className="btn-secondary"
                                onClick={() =>
                                  setReceiptData({
                                    ...r,
                                    fee_frequency: 'Yearly',
                                    expected_fee: expectedFee,
                                    period_label: sessionLabel
                                  })
                                }
                              >
                                <FileText size={14} /> Receipt
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          )}
        </>
      )}

      {paymentModal && (
        <div
          className="modal-overlay no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Record Fee Payment"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !savingPayment) setPaymentModal(null)
          }}
        >
          <div className="modal-card modal-sm">
            <div className="modal-header">
              <div>
                <h3>
                  {paymentModal.isUpdate ? 'Update Fee Payment' : 'Record Fee Payment'}
                </h3>
                <p className="subtitle">
                  {paymentModal.student.name} (Roll {paymentModal.student.roll_no || 'Pending'}) ·{' '}
                  {paymentModal.periodLabel}
                </p>
              </div>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setPaymentModal(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            {paymentError && (
              <div className="error-banner" role="alert">
                <span>{paymentError}</span>
              </div>
            )}

            <form onSubmit={handleSavePayment} className="modal-form-stack">
              <label className="field">
                <span>Amount Paid (₹) *</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  required
                  autoFocus
                />
              </label>

              <div className="field">
                <span>Payment Date *</span>
                <ModernDatePicker
                  value={paymentDate}
                  onChange={setPaymentDate}
                  placeholder="Select payment date"
                  required
                />
              </div>

              <label className="field">
                <span>Notes (Optional)</span>
                <input
                  placeholder="e.g., Cash, UPI, Receipt #"
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                />
              </label>

              <div className="modal-footer">
                <button type="submit" className="btn-primary" disabled={savingPayment}>
                  {savingPayment ? 'Saving...' : 'Confirm Payment'}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setPaymentModal(null)}
                  disabled={savingPayment}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {receiptData && (
        <FeeReceiptModal receipt={receiptData} onClose={() => setReceiptData(null)} />
      )}
    </div>
  )
}