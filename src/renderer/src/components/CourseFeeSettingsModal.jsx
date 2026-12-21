import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { requireApi, getErrorMessage } from '../utils/api'

export default function CourseFeeSettingsModal({ courseFees, onSaved, onClose }) {
  const [rows, setRows] = useState(() =>
    courseFees.map((item) => ({
      course: item.course,
      monthly_fee: String(item.monthly_fee ?? 0),
      yearly_fee: String(item.yearly_fee ?? 0)
    }))
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !saving && !document.querySelector('.dialog-overlay')) {
        onClose()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [saving, onClose])

  const updateRow = (index, field, value) => {
    setRows((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row
        if (field === 'monthly_fee') {
          const parsedMonthly = Number(value)
          const roundedYearly = Math.round(parsedMonthly * 12 * 100) / 100
          const autoYearly =
            value === ''
              ? ''
              : Number.isFinite(parsedMonthly)
                ? String(roundedYearly)
                : row.yearly_fee
          return { ...row, monthly_fee: value, yearly_fee: autoYearly }
        }
        return { ...row, [field]: value }
      })
    )
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      const payload = rows.map((row) => ({
        course: row.course,
        monthly_fee: Number(row.monthly_fee) || 0,
        yearly_fee: Number(row.yearly_fee) || 0
      }))
      await requireApi().saveCourseFees(payload)
      onSaved(payload)
      onClose()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return createPortal(
    <div
      className="modal-overlay no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Course-Wise Fee Settings"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose()
      }}
    >
      <div className="modal-card modal-md">
        <div className="modal-header">
          <div>
            <h3>Course-Wise Fee Settings</h3>
            <p className="subtitle">
              Enter Monthly fees (Yearly auto-calculates as 12 × Monthly; manual edits allowed).
            </p>
          </div>
          <button
            type="button"
            className="btn-icon"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="modal-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Course</th>
                  <th>Default Monthly Fee (₹)</th>
                  <th>Default Yearly Fee (₹)</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={row.course}>
                    <td>
                      <strong>{row.course}</strong>
                    </td>
                    <td>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={row.monthly_fee}
                        onChange={(e) => updateRow(index, 'monthly_fee', e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={row.yearly_fee}
                        onChange={(e) => updateRow(index, 'yearly_fee', e.target.value)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="modal-footer">
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Fee Defaults'}
            </button>
            <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  )
}
