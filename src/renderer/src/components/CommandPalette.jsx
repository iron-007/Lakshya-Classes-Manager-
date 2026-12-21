import { useState, useEffect, useRef, useMemo } from 'react'
import { createPortal } from 'react-dom'
import {
  Search,
  Users,
  GraduationCap,
  BookOpen,
  IndianRupee,
  Plus,
  DatabaseBackup,
  ArrowRight,
  Lock
} from 'lucide-react'
import { requireApi } from '../utils/api'
import { formatCurrency } from '../utils/format'

export default function CommandPalette({
  open,
  onClose,
  onNavigateSection,
  onAddStudent,
  onAddTeacher,
  onBackup,
  onSelectStudent,
  onSelectStudentFees,
  onSelectTeacher
}) {
  const [query, setQuery] = useState('')
  const [students, setStudents] = useState([])
  const [teachers, setTeachers] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    let active = true
    const api = requireApi()
    Promise.all([api.getStudents(), api.getTeachers()])
      .then(([sRows, tRows]) => {
        if (!active) return
        setStudents(Array.isArray(sRows) ? sRows : [])
        setTeachers(Array.isArray(tRows) ? tRows : [])
      })
      .catch(() => {
        if (!active) return
        setStudents([])
        setTeachers([])
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    requestAnimationFrame(() => inputRef.current?.focus())
    return () => {
      active = false
    }
  }, [open])

  const items = useMemo(() => {
    const q = query.trim().toLowerCase()
    const quickActions = [
      {
        id: 'act-add-student',
        group: 'Quick Actions',
        label: 'Add New Student',
        sub: 'Open enrollment form tab',
        icon: Plus,
        run: () => onAddStudent()
      },
      {
        id: 'act-add-teacher',
        group: 'Quick Actions',
        label: 'Add New Teacher',
        sub: 'Open faculty joining form',
        icon: Plus,
        run: () => onAddTeacher()
      },
      {
        id: 'nav-students',
        group: 'Navigate',
        label: 'Students Management',
        sub: 'View, filter & print student list',
        icon: Users,
        run: () => onNavigateSection('students')
      },
      {
        id: 'nav-teachers',
        group: 'Navigate',
        label: 'Teachers Management',
        sub: 'View faculty profiles & forms',
        icon: GraduationCap,
        run: () => onNavigateSection('teachers')
      },
      {
        id: 'nav-activity',
        group: 'Navigate',
        label: 'Daily Class Activity',
        sub: 'Log classroom topics by branch & class',
        icon: BookOpen,
        run: () => onNavigateSection('activity')
      },
      {
        id: 'nav-fees',
        group: 'Navigate',
        label: 'Course-Wise Fees Tracker',
        sub: 'Track monthly dues & yearly fees',
        icon: IndianRupee,
        run: () => onNavigateSection('fees')
      },
      {
        id: 'act-backup',
        group: 'Quick Actions',
        label: 'Backup Data (.zip)',
        sub: 'Export database, photos & logo',
        icon: DatabaseBackup,
        run: () => onBackup()
      }
    ].filter((a) => !q || a.label.toLowerCase().includes(q) || a.sub.toLowerCase().includes(q))

    const matchingStudents = students
      .filter((s) => {
        if (!q) return false
        return (
          (s.name || '').toLowerCase().includes(q) ||
          (s.roll_no || '').toLowerCase().includes(q) ||
          (s.parent_name || '').toLowerCase().includes(q) ||
          (s.contact || '').includes(q) ||
          (s.whatsapp_number || '').includes(q) ||
          (s.class_grade || '').toLowerCase().includes(q)
        )
      })
      .slice(0, 6)
      .flatMap((s) => {
        const feeFreq = s.fee_frequency || 'Monthly'
        const meta = [
          s.roll_no || 'Pending Lock',
          s.class_grade,
          s.coaching_branch,
          s.is_active === 0 ? 'Inactive' : null
        ]
          .filter(Boolean)
          .join(' · ')
        const rows = [
          {
            id: `stu-${s.id}`,
            group: 'Students',
            label: s.name,
            sub: `${meta} · ${formatCurrency(s.fee_amount ?? s.monthly_fee ?? 0)} (${feeFreq})`,
            icon: s.is_locked ? Lock : Users,
            badge: s.is_locked ? 'Form' : 'Edit',
            run: () => onSelectStudent(s)
          }
        ]
        if (feeFreq === 'Monthly') {
          rows.push({
            id: `stu-fee-${s.id}`,
            group: 'Fees Ledgers',
            label: `${s.name} — Monthly Fees`,
            sub: `Open ${s.academic_session || 'session'} ledger`,
            icon: IndianRupee,
            badge: 'Fees',
            run: () => onSelectStudentFees(s)
          })
        }
        return rows
      })

    const matchingTeachers = teachers
      .filter((t) => {
        if (!q) return false
        return (
          (t.name || '').toLowerCase().includes(q) ||
          (t.subject || '').toLowerCase().includes(q) ||
          (t.contact || '').includes(q)
        )
      })
      .slice(0, 5)
      .map((t) => ({
        id: `tch-${t.id}`,
        group: 'Teachers',
        label: t.name,
        sub: [t.subject, t.coaching_branch, t.is_active === 0 ? 'Inactive' : null]
          .filter(Boolean)
          .join(' · '),
        icon: t.is_locked ? Lock : GraduationCap,
        badge: t.is_locked ? 'Form' : 'Edit',
        run: () => onSelectTeacher(t)
      }))

    return [...quickActions, ...matchingStudents, ...matchingTeachers]
  }, [
    query,
    students,
    teachers,
    onAddStudent,
    onAddTeacher,
    onNavigateSection,
    onBackup,
    onSelectStudent,
    onSelectStudentFees,
    onSelectTeacher
  ])

  const safeIndex = items.length > 0 ? Math.min(activeIndex, items.length - 1) : 0

  useEffect(() => {
    if (!open) return undefined
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActiveIndex((idx) => (items.length > 0 ? (idx + 1) % items.length : 0))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveIndex((idx) => (items.length > 0 ? (idx - 1 + items.length) % items.length : 0))
      } else if (e.key === 'Enter' && items[safeIndex]) {
        e.preventDefault()
        const target = items[safeIndex]
        onClose()
        target.run()
      }
    }
    document.addEventListener('keydown', handleKey, true)
    return () => document.removeEventListener('keydown', handleKey, true)
  }, [open, items, safeIndex, onClose])

  if (!open) return null

  return createPortal(
    <div
      className="modal-overlay cmd-overlay no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Command Search"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="cmd-card">
        <div className="cmd-input-row">
          <Search size={18} className="cmd-search-icon" />
          <input
            ref={inputRef}
            className="cmd-input"
            placeholder="Jump to student, teacher, fee sheet, or action..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActiveIndex(0)
            }}
          />
          <kbd className="cmd-kbd">Esc</kbd>
        </div>

        <div className="cmd-list" role="listbox">
          {items.length === 0 ? (
            <div className="cmd-empty">
              {loading ? 'Searching local records...' : `No matches found for "${query}".`}
            </div>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon
              const prevGroup = idx > 0 ? items[idx - 1].group : null
              const showHeader = item.group !== prevGroup
              return (
                <div key={item.id}>
                  {showHeader && <div className="cmd-group-label">{item.group}</div>}
                  <button
                    type="button"
                    role="option"
                    aria-selected={idx === safeIndex}
                    className={`cmd-item ${idx === safeIndex ? 'active' : ''}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      onClose()
                      item.run()
                    }}
                  >
                    <span className="cmd-item-icon">
                      <Icon size={15} />
                    </span>
                    <span className="cmd-item-text">
                      <span className="cmd-item-label">{item.label}</span>
                      {item.sub && <span className="cmd-item-sub">{item.sub}</span>}
                    </span>
                    {item.badge && <span className="cmd-item-badge">{item.badge}</span>}
                    <ArrowRight size={14} className="cmd-item-arrow" />
                  </button>
                </div>
              )
            })
          )}
        </div>

        <div className="cmd-footer">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> Navigate
          </span>
          <span>
            <kbd>Enter</kbd> Open
          </span>
          <span>
            <kbd>/</kbd> Search active page
          </span>
        </div>
      </div>
    </div>,
    document.body
  )
}
