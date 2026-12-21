import { useState, useRef, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { DialogContext } from '../utils/dialog'

/**
 * Provides non-blocking in-app alert and confirm modals (avoids Windows Electron
 * focus quirks caused by synchronous window.alert / window.confirm dialogs).
 */
export function DialogProvider({ children }) {
  const [dialog, setDialog] = useState(null)
  const resolverRef = useRef(null)
  const activeTypeRef = useRef(null)
  const primaryBtnRef = useRef(null)
  const cancelBtnRef = useRef(null)
  const dialogCardRef = useRef(null)
  const previousFocusRef = useRef(null)

  const closeDialog = useCallback((result) => {
    const resolve = resolverRef.current
    resolverRef.current = null
    activeTypeRef.current = null
    setDialog(null)
    if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
      const target = previousFocusRef.current
      previousFocusRef.current = null
      requestAnimationFrame(() => {
        if (document.body.contains(target)) target.focus()
      })
    } else {
      previousFocusRef.current = null
    }
    resolve?.(result)
  }, [])

  const showDialog = useCallback((config) => {
    if (resolverRef.current) {
      resolverRef.current(activeTypeRef.current === 'confirm' ? false : undefined)
      resolverRef.current = null
    }
    activeTypeRef.current = config.type
    previousFocusRef.current = document.activeElement
    setDialog(config)
    return new Promise((resolve) => {
      resolverRef.current = resolve
    })
  }, [])

  const confirmDialog = useCallback(
    ({
      title = 'Please Confirm',
      message = '',
      confirmLabel = 'Confirm',
      cancelLabel = 'Cancel',
      variant = 'primary'
    } = {}) =>
      showDialog({
        type: 'confirm',
        title,
        message,
        confirmLabel,
        cancelLabel,
        variant
      }),
    [showDialog]
  )

  const alertDialog = useCallback(
    ({ title = 'Notice', message = '', okLabel = 'OK', variant = 'primary' } = {}) =>
      showDialog({
        type: 'alert',
        title,
        message,
        confirmLabel: okLabel,
        variant
      }),
    [showDialog]
  )

  useEffect(() => {
    if (!dialog) return undefined
    // Default keyboard focus to Cancel for destructive/warning confirmations so Enter won't delete/lock accidentally
    if (
      dialog.type === 'confirm' &&
      (dialog.variant === 'danger' || dialog.variant === 'warning')
    ) {
      cancelBtnRef.current?.focus()
    } else {
      primaryBtnRef.current?.focus()
    }
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        closeDialog(dialog.type === 'confirm' ? false : undefined)
        return
      }
      if (e.key === 'Tab' && dialogCardRef.current) {
        const focusables = [
          ...dialogCardRef.current.querySelectorAll(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ]
        if (focusables.length === 0) return
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        } else if (!dialogCardRef.current.contains(document.activeElement)) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [dialog, closeDialog])

  const confirmBtnClass =
    dialog?.variant === 'danger'
      ? 'btn-danger'
      : dialog?.variant === 'warning'
        ? 'btn-warning'
        : 'btn-primary'

  return (
    <DialogContext.Provider value={{ confirmDialog, alertDialog }}>
      {children}
      {dialog &&
        createPortal(
          <div
            className="modal-overlay dialog-overlay no-print"
            role="dialog"
            aria-modal="true"
            aria-label={dialog.title}
          >
            <div className="modal-card modal-sm" ref={dialogCardRef}>
              <div className="modal-header">
                <h3>{dialog.title}</h3>
                <button
                  type="button"
                  className="btn-icon"
                  onClick={() => closeDialog(dialog.type === 'confirm' ? false : undefined)}
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              </div>
              <p className="dialog-message">{dialog.message}</p>
              <div className="modal-footer">
                <button
                  ref={primaryBtnRef}
                  type="button"
                  className={confirmBtnClass}
                  onClick={() => closeDialog(dialog.type === 'confirm' ? true : undefined)}
                >
                  {dialog.confirmLabel}
                </button>
                {dialog.type === 'confirm' && (
                  <button
                    ref={cancelBtnRef}
                    type="button"
                    className="btn-secondary"
                    onClick={() => closeDialog(false)}
                  >
                    {dialog.cancelLabel}
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </DialogContext.Provider>
  )
}
