import { useState, useCallback, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react'
import { ToastContext } from '../utils/toast'

const TOAST_ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  warning: AlertTriangle,
  info: Info
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const timersRef = useRef(new Map())
  const seqRef = useRef(1)

  const dismiss = useCallback((id) => {
    const timer = timersRef.current.get(id)
    if (timer) {
      clearTimeout(timer)
      timersRef.current.delete(id)
    }
    setToasts((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const toast = useCallback(
    ({ title = '', message = '', variant = 'info', duration = 4200 } = {}) => {
      const id = seqRef.current++
      setToasts((prev) => [...prev.slice(-3), { id, title, message, variant }])
      if (duration > 0) {
        const timer = setTimeout(() => {
          timersRef.current.delete(id)
          setToasts((prev) => prev.filter((item) => item.id !== id))
        }, duration)
        timersRef.current.set(id, timer)
      }
      return id
    },
    []
  )

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      for (const timer of timers.values()) clearTimeout(timer)
      timers.clear()
    }
  }, [])

  return (
    <ToastContext.Provider value={{ toast, dismiss }}>
      {children}
      {toasts.length > 0 &&
        createPortal(
          <div className="toast-stack no-print" role="region" aria-label="Notifications">
            {toasts.map((item) => {
              const Icon = TOAST_ICONS[item.variant] || Info
              return (
                <div
                  key={item.id}
                  className={`toast-item toast-${item.variant}`}
                  role={item.variant === 'error' ? 'alert' : 'status'}
                >
                  <span className="toast-icon" aria-hidden="true">
                    <Icon size={17} />
                  </span>
                  <div className="toast-body">
                    {item.title && <div className="toast-title">{item.title}</div>}
                    {item.message && <div className="toast-message">{item.message}</div>}
                  </div>
                  <button
                    type="button"
                    className="toast-close"
                    aria-label="Dismiss notification"
                    onClick={() => dismiss(item.id)}
                  >
                    <X size={14} />
                  </button>
                </div>
              )
            })}
          </div>,
          document.body
        )}
    </ToastContext.Provider>
  )
}
