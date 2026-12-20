import { useEffect, useState, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Printer, FileDown, ImagePlus, RotateCcw, X } from 'lucide-react'
import { StoredPhoto } from './PassportPhotoField'
import { useDialog } from '../utils/dialog'
import { requireApi, getErrorMessage } from '../utils/api'
import { MAX_IMAGE_BYTES } from '../utils/constants'

function DefaultInstituteLogo() {
  return (
    <svg
      className="admission-logo-img"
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

export default function FormPreviewShell({
  previewTitle,
  formTitle,
  metaBadges,
  photoPath,
  photoAlt,
  showPhoto = true,
  headerRightContent = null,
  defaultPdfName,
  pdfSuccessLabel,
  onClose,
  children
}) {
  const { alertDialog } = useDialog()
  const [savingPdf, setSavingPdf] = useState(false)
  const [logoDataUrl, setLogoDataUrl] = useState('')
  const [logoFailed, setLogoFailed] = useState(false)
  const [error, setError] = useState('')
  const logoInputRef = useRef(null)

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !savingPdf && !document.querySelector('.dialog-overlay')) {
        onClose()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [savingPdf, onClose])

  useEffect(() => {
    document.body.classList.add('printing-admission')
    let active = true
    requireApi()
      .getInstituteLogo()
      .then((dataUrl) => {
        if (active && dataUrl) setLogoDataUrl(dataUrl)
      })
      .catch(() => {
        // Fallback logo remains visible
      })
    return () => {
      active = false
      document.body.classList.remove('printing-admission')
    }
  }, [])

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      setError('Please select a .png or .jpg logo image.')
      e.target.value = ''
      return
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError('Logo image must be 5 MB or smaller.')
      e.target.value = ''
      return
    }
    const reader = new FileReader()
    reader.onload = async () => {
      if (typeof reader.result !== 'string') return
      setError('')
      try {
        const res = await requireApi().saveInstituteLogo(reader.result)
        if (res?.dataUrl) {
          setLogoFailed(false)
          setLogoDataUrl(res.dataUrl)
        }
      } catch (err) {
        setError(getErrorMessage(err))
      } finally {
        if (logoInputRef.current) logoInputRef.current.value = ''
      }
    }
    reader.onerror = () => {
      setError('Failed to read the selected logo file.')
      if (logoInputRef.current) logoInputRef.current.value = ''
    }
    reader.readAsDataURL(file)
  }

  const handleResetLogo = async () => {
    setError('')
    try {
      await requireApi().resetInstituteLogo()
      setLogoDataUrl('')
      setLogoFailed(false)
      if (logoInputRef.current) logoInputRef.current.value = ''
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  const handleSavePdf = async () => {
    setError('')
    setSavingPdf(true)
    try {
      const res = await requireApi().saveAdmissionFormPdf({
        defaultFileName: defaultPdfName
      })
      if (res?.success) {
        await alertDialog({
          title: 'PDF Saved',
          message: `${pdfSuccessLabel} saved to:\n${res.path}`
        })
      }
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setSavingPdf(false)
    }
  }

  return createPortal(
    <div
      className="modal-overlay admission-modal-overlay"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !savingPdf) onClose()
      }}
    >
      <div className="admission-modal-shell">
        <div className="admission-toolbar no-print">
          <h3>{previewTitle}</h3>
          <div className="action-buttons">
            <input
              ref={logoInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,image/jpeg,image/png"
              className="hidden-file-input"
              onChange={handleLogoUpload}
            />
            <button
              type="button"
              className="btn-secondary"
              onClick={() => logoInputRef.current?.click()}
            >
              <ImagePlus size={16} /> {logoDataUrl ? 'Change Logo' : 'Upload Logo'}
            </button>
            {logoDataUrl && (
              <button type="button" className="btn-secondary" onClick={handleResetLogo}>
                <RotateCcw size={15} /> Reset Logo
              </button>
            )}
            <button type="button" className="btn-primary" onClick={() => window.print()}>
              <Printer size={16} /> Print
            </button>
            <button type="button" className="btn-primary" onClick={handleSavePdf} disabled={savingPdf}>
              <FileDown size={16} /> {savingPdf ? 'Saving PDF...' : 'Save as PDF'}
            </button>
            <button type="button" className="btn-secondary" onClick={onClose}>
              <X size={16} /> Close
            </button>
          </div>
        </div>

        {error && (
          <div className="error-banner no-print" role="alert">
            <span>{error}</span>
          </div>
        )}

        <div className="admission-sheet">
          <div className="admission-header">
            <div className="admission-institute">
              <div className="admission-brand-row">
                {logoDataUrl && !logoFailed ? (
                  <img
                    src={logoDataUrl}
                    alt="Lakshya Classes logo"
                    className="admission-logo-img"
                    onError={() => setLogoFailed(true)}
                  />
                ) : (
                  <DefaultInstituteLogo />
                )}
                <h1>Lakshya Classes</h1>
              </div>
              <p className="admission-form-title">{formTitle}</p>
              <div className="admission-meta-stack">
                {metaBadges.map((badge) => (
                  <span key={badge.label} className={badge.className}>
                    {badge.label}: {badge.value}
                  </span>
                ))}
              </div>
            </div>

            {showPhoto ? (
              <div className="admission-photo-box">
                <StoredPhoto
                  key={photoPath || 'none'}
                  photoPath={photoPath}
                  alt={photoAlt}
                  className="passport-img"
                  placeholder="Passport Photo"
                />
              </div>
            ) : (
              headerRightContent
            )}
          </div>

          {children}
        </div>
      </div>
    </div>,
    document.body
  )
}
