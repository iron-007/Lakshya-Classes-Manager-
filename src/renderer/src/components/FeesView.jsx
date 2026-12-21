import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import {
  Printer,
  FileText,
  Eye,
  X,
  Users,
  CheckCircle2,
  AlertCircle,
  IndianRupee,
  Search
} from 'lucide-react'
import { ModernDatePicker } from './ModernDatePicker'
import { InitialsAvatar, KpiCard, SegmentedControl, EmptyState } from './SharedUI'
import MonthlyStudentFeesTab from './MonthlyStudentFeesTab'
import FeeReceiptModal from './FeeReceiptModal'
import { useToast } from '../utils/toast'
import { requireApi, getErrorMessage } from '../utils/api'
import { formatCurrency } from '../utils/format'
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

export default function FeesView({ initialMonthlyStudent = null }) {
  const { toast } = useToast()
  const defaultSession = getCurrentAcademicSession()
  const [feeFrequency, setFeeFrequency] = useState('Monthly') // Monthly | Yearly
  const [academicSession, setAcademicSession] = useState(() => getCurrentAcademicSession())
  const [studentStatusFilter, setStudentStatusFilter] = useState('active') // active | inactive | all
  const [search, setSearch] = useState('')
  const [branchFilter, setBranchFilter] = useState('')
  const [classFilter, setClassFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('All') // All | Paid | Unpaid | LeftEarly (Yearly only)
  const [duesFilter, setDuesFilter] = useState('All') // All | Due | Clear | LeftEarly (Monthly only)
  const [records, setRecords] = useState([])

  // Dedicated tab state for viewing a Monthly student's ledger
  const [monthlyStudentTab, setMonthlyStudentTab] = useState(() =>
    initialMonthlyStudent
      ? {
          active: true,
          student: {
            ...initialMonthlyStudent,
            student_id: initialMonthlyStudent.student_id ?? initialMonthlyStudent.id,
            expected_fee:
              initialMonthlyStudent.expected_fee ??
              initialMonthlyStudent.fee_amount ??
              initialMonthlyStudent.monthly_fee ??
              0
          }
        }
      : null
  )
  const [ledgerRefreshToken, setLedgerRefreshToken] = useState(0)

  // Payment modal state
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
      const paidAmt = paymentAmount === '' ? expectedFee : parsedAmount
      await requireApi().markFeePaid({
        student_id: paymentModal.student.student_id,
        month_year: paymentModal.monthYear,
        fee_frequency: paymentModal.frequency,
        amount_paid: paidAmt,
        payment_date: paymentDate || getTodayIso(),
        notes: paymentNotes
      })
      const targetStudent = paymentModal.student.name
      const targetPeriod = paymentModal.periodLabel
      const targetFreq = paymentModal.frequency
      setPaymentModal(null)
      if (targetFreq === 'Monthly') {
        setLedgerRefreshToken((n) => n + 1)
      }
      await loadFees()
      toast({
        title: paymentModal.isUpdate ? 'Payment Updated' : 'Payment Recorded',
        message: `${targetStudent} · ${targetPeriod} · ${formatCurrency(paidAmt)}`,
        variant: 'success'
      })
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
      ? searchedRecords.filter((r) => {
          if (statusFilter === 'Paid') return r.status === 'Paid'
          if (statusFilter === 'Unpaid') return r.status === 'Unpaid' && r.is_active !== 0
          if (statusFilter === 'LeftEarly') return r.status === 'Unpaid' && r.is_active === 0
          return true
        })
      : searchedRecords.filter((r) => {
          if (duesFilter === 'Due') return (r.due_count || 0) > 0
          if (duesFilter === 'Clear') return (r.due_count || 0) === 0 && r.is_active !== 0
          if (duesFilter === 'LeftEarly') return (r.due_count || 0) === 0 && r.is_active === 0
          return true
        })

  const paidCount = searchedRecords.filter((r) => r.status === 'Paid').length
  const unpaidCount = searchedRecords.filter(
    (r) => r.status === 'Unpaid' && r.is_active !== 0
  ).length
  const leftEarlyYearlyCount = searchedRecords.filter(
    (r) => r.status === 'Unpaid' && r.is_active === 0
  ).length
  const dueStudentsCount = searchedRecords.filter((r) => (r.due_count || 0) > 0).length
  const upToDateCount = searchedRecords.filter(
    (r) => (r.due_count || 0) === 0 && r.is_active !== 0
  ).length
  const leftEarlyMonthlyCount = searchedRecords.filter(
    (r) => (r.due_count || 0) === 0 && r.is_active === 0
  ).length

  const totalPendingAmount =
    feeFrequency === 'Monthly'
      ? searchedRecords.reduce((sum, r) => sum + (Number(r.total_due) || 0), 0)
      : searchedRecords.reduce(
          (sum, r) =>
            sum + (r.status === 'Unpaid' && r.is_active !== 0 ? Number(r.expected_fee) || 0 : 0),
          0
        )

  const yearlyStatusPrintLabel =
    statusFilter === 'Unpaid'
      ? 'Unpaid Only'
      : statusFilter === 'LeftEarly'
        ? 'Left Early'
        : 'Paid Only'
  const monthlyDuesPrintLabel =
    duesFilter === 'Due'
      ? 'Pending Dues Only'
      : duesFilter === 'LeftEarly'
        ? 'Left Early (No Dues)'
        : 'Up to Date'
  const availableCourses = [
    ...new Set([...COURSE_OPTIONS, ...records.map((r) => r.class_grade)])
  ].filter(Boolean)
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

  const clearFilters = () => {
    setSearch('')
    setBranchFilter('')
    setClassFilter('')
    setStudentStatusFilter('active')
    setStatusFilter('All')
    setDuesFilter('All')
  }

  const isMonthlyStudentTabActive = feeFrequency === 'Monthly' && Boolean(monthlyStudentTab?.active)

  return (
    <div className="fees-view list-view-root">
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
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {isMonthlyStudentTabActive ? (
        <div
          key={`ledger-${monthlyStudentTab.student.student_id}`}
          className="view-animate list-view-shell"
        >
          <MonthlyStudentFeesTab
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
        </div>
      ) : (
        <>
          <div className="print-only-header">
            <h1>Lakshya Classes — {feeFrequency} Fee Students List</h1>
            <p>
              Printed on {new Date().toLocaleDateString()} · Total Students: {displayed.length}
              {feeFrequency === 'Yearly' ? ` · Session: ${normalizedSession}` : ''}
              {search.trim() ? ` · Search: "${search.trim()}"` : ''}
              {branchFilter ? ` · Branch: ${branchFilter}` : ''}
              {classFilter ? ` · Course: ${classFilter}` : ''}
              {studentStatusFilter !== 'active'
                ? ` · Students: ${studentStatusFilter === 'inactive' ? 'Inactive Only' : 'All (Active & Inactive)'}`
                : ''}
              {feeFrequency === 'Yearly' && statusFilter !== 'All'
                ? ` · Status: ${yearlyStatusPrintLabel}`
                : ''}
              {feeFrequency === 'Monthly' && duesFilter !== 'All'
                ? ` · Dues: ${monthlyDuesPrintLabel}`
                : ''}
            </p>
          </div>

          <div className="page-header-row no-print">
            <div>
              <h2>Course-Wise Fees Tracker</h2>
              <p className="subtitle">
                {feeFrequency === 'Monthly'
                  ? 'Postpaid month-by-month dues tracking with immutable paid receipts.'
                  : `Annual session fee tracking for ${normalizedSession}.`}
              </p>
            </div>
            <button type="button" className="btn-secondary" onClick={() => window.print()}>
              <Printer size={15} /> Print List
            </button>
          </div>

          <div className="kpi-grid no-print">
            <KpiCard
              label="Total Students"
              value={searchedRecords.length}
              hint={`${feeFrequency} plan`}
              icon={Users}
              tone="blue"
            />
            <KpiCard
              label={feeFrequency === 'Monthly' ? 'Up to Date' : 'Paid'}
              value={feeFrequency === 'Monthly' ? upToDateCount : paidCount}
              hint={
                feeFrequency === 'Monthly' ? 'No overdue months' : `Session ${normalizedSession}`
              }
              icon={CheckCircle2}
              tone="emerald"
            />
            <KpiCard
              label={feeFrequency === 'Monthly' ? 'Overdue Count' : 'Unpaid Count'}
              value={feeFrequency === 'Monthly' ? dueStudentsCount : unpaidCount}
              hint={feeFrequency === 'Monthly' ? 'Pending completed months' : 'Active unpaid'}
              icon={AlertCircle}
              tone="rose"
            />
            <KpiCard
              label="Total Pending"
              value={formatCurrency(totalPendingAmount)}
              hint={feeFrequency === 'Monthly' ? 'Overdue dues sum' : 'Unpaid yearly sum'}
              icon={IndianRupee}
              tone="amber"
            />
          </div>

          {error && (
            <div className="error-banner no-print" role="alert">
              <span>{error}</span>
              <button type="button" className="btn-secondary btn-sm" onClick={() => setError('')}>
                Dismiss
              </button>
            </div>
          )}

          <div className="controls-row no-print">
            <SegmentedControl
              ariaLabel="Fee frequency view"
              value={feeFrequency}
              onChange={(nextFreq) => {
                if (nextFreq === 'Yearly') setMonthlyStudentTab(null)
                setFeeFrequency(nextFreq)
              }}
              options={[
                { value: 'Monthly', label: 'Monthly Fee Students' },
                { value: 'Yearly', label: 'Yearly Fee Students' }
              ]}
            />
          </div>

          {feeFrequency === 'Yearly' && !isYearlySessionValid && (
            <div className="error-banner no-print" role="alert">
              <span>
                Invalid Academic Session &ldquo;{trimmedSession}&rdquo;. Enter a 1-year session such
                as {defaultSession}. Showing {defaultSession} records instead.
              </span>
            </div>
          )}

          <div className="filter-bar-nowrap no-print">
            <div className="search-input-wrap compact">
              <Search size={15} className="search-input-icon" />
              <input
                data-page-search="true"
                placeholder="Search name or roll no..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <kbd className="search-kbd-hint">/</kbd>
            </div>

            {feeFrequency === 'Yearly' && (
              <label className="fees-session-wrap">
                <span>Session</span>
                <input
                  list="fees-session-options"
                  placeholder="2026-27"
                  className="tabular-nums"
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
              className="filter-select"
              value={studentStatusFilter}
              onChange={(e) => {
                const nextStatus = e.target.value
                setMonthlyStudentTab(null)
                setStudentStatusFilter(nextStatus)
                if (
                  (nextStatus === 'inactive' &&
                    (statusFilter === 'Unpaid' || duesFilter === 'Clear')) ||
                  (nextStatus === 'active' &&
                    (statusFilter === 'LeftEarly' || duesFilter === 'LeftEarly'))
                ) {
                  setStatusFilter('All')
                  setDuesFilter('All')
                }
              }}
              aria-label="Filter by student active status"
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="all">All Status</option>
            </select>

            <select
              className="filter-select"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
            >
              <option value="">All Branches</option>
              {availableBranches.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>

            <select
              className="filter-select"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
            >
              <option value="">All Courses</option>
              {availableCourses.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            {feeFrequency === 'Yearly' ? (
              <select
                className="filter-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="All">All Students ({searchedRecords.length})</option>
                {studentStatusFilter !== 'inactive' && (
                  <option value="Unpaid">Unpaid Only ({unpaidCount})</option>
                )}
                {studentStatusFilter !== 'active' && (
                  <option value="LeftEarly">Left Early ({leftEarlyYearlyCount})</option>
                )}
                <option value="Paid">Paid Only ({paidCount})</option>
              </select>
            ) : (
              <select
                className="filter-select"
                value={duesFilter}
                onChange={(e) => setDuesFilter(e.target.value)}
              >
                <option value="All">All Students ({searchedRecords.length})</option>
                <option value="Due">Pending Dues ({dueStudentsCount})</option>
                {studentStatusFilter !== 'inactive' && (
                  <option value="Clear">Up to Date ({upToDateCount})</option>
                )}
                {studentStatusFilter !== 'active' && (
                  <option value="LeftEarly">Left Early ({leftEarlyMonthlyCount})</option>
                )}
              </select>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                className="btn-secondary btn-sm"
                style={{ flexShrink: 0 }}
                onClick={clearFilters}
              >
                Clear
              </button>
            )}
          </div>

          {feeFrequency === 'Monthly' ? (
            <div className="table-scroll-wrap">
              <table className="printable-table">
                <thead>
                  <tr>
                    <th>Roll No</th>
                    <th>Student</th>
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
                        <EmptyState
                          icon={IndianRupee}
                          title="No monthly fee records found"
                          description={
                            hasActiveFilters
                              ? 'Try adjusting or clearing your filters to see more students.'
                              : 'Enroll a student on the Monthly plan to start tracking fees.'
                          }
                          action={
                            hasActiveFilters ? (
                              <button
                                type="button"
                                className="btn-secondary btn-sm"
                                onClick={clearFilters}
                              >
                                Clear Filters
                              </button>
                            ) : null
                          }
                        />
                      </td>
                    </tr>
                  ) : (
                    displayed.map((r) => {
                      const expectedFee = r.expected_fee ?? r.monthly_fee ?? 0
                      const dueCount = r.due_count || 0
                      const dueMonths = Array.isArray(r.due_months) ? r.due_months : []
                      const totalDue = r.total_due || 0
                      const monthsSummary = dueMonths.join(', ')
                      return (
                        <tr key={r.student_id}>
                          <td className="whitespace-nowrap">
                            {r.roll_no ? (
                              <span className="roll-pill">{r.roll_no}</span>
                            ) : (
                              <span className="badge-neutral">Pending</span>
                            )}
                          </td>
                          <td>
                            <div className="person-cell">
                              <span className="no-print">
                                <InitialsAvatar photoPath={r.photo_path} name={r.name} />
                              </span>
                              <div className="person-meta">
                                <span className="person-name whitespace-nowrap">{r.name}</span>
                                {r.is_active === 0 && (
                                  <div className="cell-sub">
                                    Inactive · From {formatMonthKeyLabel(r.inactive_month)}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap">
                            {r.coaching_branch ? (
                              <span className="pill-slate">{r.coaching_branch}</span>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td>
                            <span className="pill-blue">{r.class_grade}</span>
                            {r.academic_session && (
                              <div className="cell-sub tabular-nums">{r.academic_session}</div>
                            )}
                          </td>
                          <td className="whitespace-nowrap">
                            <div className="tabular-nums">
                              <strong>{formatCurrency(expectedFee)}</strong>
                              <span className="cell-sub"> /mo</span>
                            </div>
                            {r.joining_month && (
                              <div className="cell-sub">From {r.joining_month}</div>
                            )}
                          </td>
                          <td>
                            {dueCount > 0 ? (
                              <div className="dues-summary-cell">
                                <div className="dues-top-line">
                                  <span className="dues-amount">{formatCurrency(totalDue)}</span>
                                  <span className="badge-unpaid tabular-nums">
                                    {dueCount} {dueCount === 1 ? 'mo' : 'mos'} due
                                  </span>
                                </div>
                                <span className="dues-months-hint" title={monthsSummary}>
                                  {monthsSummary}
                                </span>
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
                              className="btn-soft-primary btn-sm"
                              onClick={() => setMonthlyStudentTab({ active: true, student: r })}
                            >
                              <Eye size={14} /> View
                            </button>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="table-scroll-wrap">
              <table className="printable-table">
                <thead>
                  <tr>
                    <th>Roll No</th>
                    <th>Student</th>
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
                        <EmptyState
                          icon={IndianRupee}
                          title="No yearly fee records found"
                          description={
                            hasActiveFilters
                              ? 'Try adjusting the session or clearing active filters.'
                              : 'Enroll a student on the Yearly plan to track annual payments.'
                          }
                          action={
                            hasActiveFilters ? (
                              <button
                                type="button"
                                className="btn-secondary btn-sm"
                                onClick={clearFilters}
                              >
                                Clear Filters
                              </button>
                            ) : null
                          }
                        />
                      </td>
                    </tr>
                  ) : (
                    displayed.map((r) => {
                      const expectedFee = r.expected_fee ?? r.monthly_fee ?? 0
                      const isPaid = r.status === 'Paid'
                      const sessionLabel = `Session ${normalizedSession}`
                      return (
                        <tr key={r.student_id}>
                          <td className="whitespace-nowrap">
                            {r.roll_no ? (
                              <span className="roll-pill">{r.roll_no}</span>
                            ) : (
                              <span className="badge-neutral">Pending</span>
                            )}
                          </td>
                          <td>
                            <div className="person-cell">
                              <span className="no-print">
                                <InitialsAvatar photoPath={r.photo_path} name={r.name} />
                              </span>
                              <div className="person-meta">
                                <span className="person-name whitespace-nowrap">{r.name}</span>
                                {r.is_active === 0 && (
                                  <div className="cell-sub">
                                    Inactive · From {formatMonthKeyLabel(r.inactive_month)}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap">
                            {r.coaching_branch ? (
                              <span className="pill-slate">{r.coaching_branch}</span>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td>
                            <span className="pill-blue">{r.class_grade}</span>
                            {r.academic_session && (
                              <div className="cell-sub tabular-nums">{r.academic_session}</div>
                            )}
                          </td>
                          <td className="tabular-nums whitespace-nowrap">
                            <strong>{formatCurrency(expectedFee)}</strong>
                          </td>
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
                              <div className="tabular-nums">
                                <strong>{formatCurrency(r.amount_paid)}</strong>
                                <div className="cell-sub">
                                  {r.payment_date}
                                  {r.notes ? ` · ${r.notes}` : ''}
                                </div>
                              </div>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="no-print">
                            <div className="action-buttons">
                              {isPaid ? (
                                <>
                                  <button
                                    type="button"
                                    className="btn-secondary btn-sm"
                                    onClick={() =>
                                      openPaymentModal({
                                        student: r,
                                        frequency: 'Yearly',
                                        monthYear: activePeriodKey,
                                        periodLabel: sessionLabel,
                                        isUpdate: true
                                      })
                                    }
                                  >
                                    Update
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-soft-primary btn-sm"
                                    onClick={() =>
                                      setReceiptData({
                                        ...r,
                                        fee_frequency: 'Yearly',
                                        expected_fee: expectedFee,
                                        period_label: sessionLabel
                                      })
                                    }
                                  >
                                    <FileText size={13} /> Receipt
                                  </button>
                                </>
                              ) : r.is_active === 0 ? (
                                <span className="cell-sub">No fee applicable</span>
                              ) : (
                                <button
                                  type="button"
                                  className="btn-soft-emerald btn-sm"
                                  onClick={() =>
                                    openPaymentModal({
                                      student: r,
                                      frequency: 'Yearly',
                                      monthYear: activePeriodKey,
                                      periodLabel: sessionLabel,
                                      isUpdate: false
                                    })
                                  }
                                >
                                  Mark Paid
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
            </div>
          )}
        </>
      )}

      {paymentModal &&
        createPortal(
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
                  <h3>{paymentModal.isUpdate ? 'Update Fee Payment' : 'Record Fee Payment'}</h3>
                  <p className="subtitle">
                    {paymentModal.student.name} (Roll {paymentModal.student.roll_no || 'Pending'}) ·{' '}
                    {paymentModal.periodLabel}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-icon"
                  onClick={() => setPaymentModal(null)}
                  disabled={savingPayment}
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
                    className="tabular-nums"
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
          </div>,
          document.body
        )}

      {receiptData && (
        <FeeReceiptModal receipt={receiptData} onClose={() => setReceiptData(null)} />
      )}
    </div>
  )
}
