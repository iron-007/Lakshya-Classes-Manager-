import { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { MoreVertical } from 'lucide-react'
import { StoredPhoto } from './PassportPhotoField'
import { getInitials, getAvatarStyle } from '../utils/format'

export function DefaultInstituteLogo({ className = 'admission-logo-img' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle cx="32" cy="32" r="29" fill="#0f172a" stroke="#2563eb" strokeWidth="3" />
      <circle cx="32" cy="32" r="19" stroke="#38bdf8" strokeWidth="2.5" />
      <circle cx="32" cy="32" r="7" fill="#38bdf8" />
    </svg>
  )
}

export function InitialsAvatar({ photoPath, name, size = 'md' }) {
  const style = getAvatarStyle(name)
  const fallback = (
    <span className={`initials-avatar initials-${size}`} style={style} aria-hidden="true">
      {getInitials(name)}
    </span>
  )
  return (
    <div className={`avatar-circle avatar-${size}`}>
      {photoPath ? (
        <StoredPhoto
          key={photoPath}
          photoPath={photoPath}
          alt={name}
          className="avatar-photo-img"
          placeholder={fallback}
        />
      ) : (
        fallback
      )}
    </div>
  )
}

export function KpiCard({ label, value, hint, icon: Icon, tone = 'slate' }) {
  return (
    <div className="kpi-card">
      <div className="kpi-top">
        <span className="kpi-label">{label}</span>
        {Icon && (
          <span className={`kpi-icon kpi-icon-${tone}`} aria-hidden="true">
            <Icon size={16} />
          </span>
        )}
      </div>
      <div className="kpi-value tabular-nums">{value}</div>
      {hint && <div className="kpi-hint">{hint}</div>}
    </div>
  )
}

export function SegmentedControl({ options, value, onChange, ariaLabel }) {
  const containerRef = useRef(null)
  const btnRefs = useRef(new Map())
  const [indicator, setIndicator] = useState({ width: 0, x: 0, ready: false })

  const updateIndicator = useCallback(() => {
    const activeBtn = btnRefs.current.get(value)
    const container = containerRef.current
    if (!activeBtn || !container) return
    const cRect = container.getBoundingClientRect()
    const bRect = activeBtn.getBoundingClientRect()
    setIndicator({
      width: bRect.width,
      x: bRect.left - cRect.left - 3,
      ready: true
    })
  }, [value])

  useLayoutEffect(() => {
    updateIndicator()
  }, [updateIndicator, options])

  useEffect(() => {
    const container = containerRef.current
    if (!container || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(updateIndicator)
    ro.observe(container)
    return () => ro.disconnect()
  }, [updateIndicator])

  return (
    <div className="segmented-control" role="tablist" aria-label={ariaLabel} ref={containerRef}>
      {indicator.ready && (
        <span
          className="segmented-indicator"
          style={{
            width: `${indicator.width}px`,
            transform: `translateX(${indicator.x}px)`
          }}
          aria-hidden="true"
        />
      )}
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            ref={(el) => {
              if (el) btnRefs.current.set(opt.value, el)
              else btnRefs.current.delete(opt.value)
            }}
            type="button"
            role="tab"
            aria-selected={active}
            className={`segmented-btn ${active ? 'active' : ''}`}
            onClick={() => onChange(opt.value)}
          >
            <span>{opt.label}</span>
            {opt.count !== undefined && (
              <span className={`segmented-count ${active ? 'active' : ''}`}>{opt.count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, description, action = null }) {
  return (
    <div className="empty-state-box">
      {Icon && (
        <div className="empty-state-icon" aria-hidden="true">
          <Icon size={26} strokeWidth={1.6} />
        </div>
      )}
      <div className="empty-state-title">{title}</div>
      {description && <p className="empty-state-desc">{description}</p>}
      {action && <div className="empty-state-action">{action}</div>}
    </div>
  )
}

export function ActionMenu({ items, label = 'More actions' }) {
  const [open, setOpen] = useState(false)
  const [coords, setCoords] = useState({ top: 0, left: 0 })
  const triggerRef = useRef(null)
  const menuRef = useRef(null)

  const close = useCallback(() => setOpen(false), [])

  const toggle = () => {
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect()
      const menuWidth = 186
      const estimatedHeight = Math.max(48, items.length * 36 + 12)
      const openUp =
        window.innerHeight - rect.bottom < estimatedHeight && rect.top > estimatedHeight
      const top = openUp ? rect.top - estimatedHeight - 4 : rect.bottom + 4
      const left = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8))
      setCoords({ top, left })
    }
    setOpen((prev) => !prev)
  }

  useEffect(() => {
    if (!open) return undefined
    const handlePointer = (e) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(e.target) &&
        triggerRef.current &&
        !triggerRef.current.contains(e.target)
      ) {
        close()
      }
    }
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        close()
      }
    }
    document.addEventListener('mousedown', handlePointer)
    document.addEventListener('keydown', handleKey, true)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('mousedown', handlePointer)
      document.removeEventListener('keydown', handleKey, true)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [open, close])

  if (!items || items.length === 0) return null

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`icon-action-btn ${open ? 'open' : ''}`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        title={label}
        onClick={toggle}
      >
        <MoreVertical size={15} />
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            className="action-menu-popover no-print"
            role="menu"
            style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
          >
            {items.map((item) => {
              const Icon = item.icon
              if (item.divider) {
                return <div key={item.key} className="action-menu-divider" />
              }
              return (
                <button
                  key={item.key}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  className={`action-menu-item ${item.tone ? `tone-${item.tone}` : ''}`}
                  onClick={() => {
                    close()
                    item.onClick?.()
                  }}
                >
                  {Icon && <Icon size={14} />}
                  <span>{item.label}</span>
                </button>
              )
            })}
          </div>,
          document.body
        )}
    </>
  )
}
