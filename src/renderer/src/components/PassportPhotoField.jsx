import { useState, useEffect, useRef } from 'react'
import { requireApi } from '../utils/api'

/**
 * Displays a stored local photo via IPC data URL with an optional fallback label.
 */
export function StoredPhoto({ photoPath, alt, className = 'passport-img', placeholder = 'No Photo' }) {
  const [src, setSrc] = useState('')

  useEffect(() => {
    let active = true
    if (!photoPath) {
      return undefined
    }
    requireApi()
      .readPhoto(photoPath)
      .then((dataUrl) => {
        if (active) setSrc(dataUrl || '')
      })
      .catch(() => {
        if (active) setSrc('')
      })
    return () => {
      active = false
    }
  }, [photoPath])

  if (!photoPath || !src) {
    return <span className="photo-placeholder-text">{placeholder}</span>
  }

  return <img src={src} alt={alt} className={className} />
}

/**
 * Passport-size photo upload input (.jpg/.png) with live preview box.
 */
export default function PassportPhotoField({
  photoPath,
  pendingDataUrl,
  onSelectPhoto,
  onClearPhoto,
  onError
}) {
  const inputRef = useRef(null)
  const [storedPreview, setStoredPreview] = useState('')

  useEffect(() => {
    let active = true
    if (!photoPath || pendingDataUrl) {
      return undefined
    }
    requireApi()
      .readPhoto(photoPath)
      .then((dataUrl) => {
        if (active) setStoredPreview(dataUrl || '')
      })
      .catch(() => {
        if (active) setStoredPreview('')
      })
    return () => {
      active = false
    }
  }, [photoPath, pendingDataUrl])

  const previewUrl = pendingDataUrl || (photoPath ? storedPreview : '')

  const handleFileChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      onError?.('Please select a valid .jpg or .png image file.')
      e.target.value = ''
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onSelectPhoto(reader.result)
      }
    }
    reader.onerror = () => {
      onError?.('Failed to read the selected photo file.')
    }
    reader.readAsDataURL(file)
  }

  const handleClear = () => {
    if (inputRef.current) inputRef.current.value = ''
    setStoredPreview('')
    onClearPhoto()
  }

  return (
    <div className="photo-field">
      <div className="passport-preview-box">
        {previewUrl ? (
          <img src={previewUrl} alt="Passport preview" className="passport-img" />
        ) : (
          <span className="photo-placeholder-text">Passport Photo</span>
        )}
      </div>
      <div className="photo-controls">
        <label className="field-label">Passport-Size Photo (.jpg / .png)</label>
        <input
          ref={inputRef}
          type="file"
          accept=".jpg,.jpeg,.png,image/jpeg,image/png"
          onChange={handleFileChange}
        />
        {previewUrl && (
          <button type="button" className="btn-secondary btn-sm" onClick={handleClear}>
            Remove Photo
          </button>
        )}
      </div>
    </div>
  )
}
