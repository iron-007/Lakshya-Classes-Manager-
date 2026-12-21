import { useState, useEffect, useRef } from 'react'
import { requireApi } from '../utils/api'
import { MAX_IMAGE_BYTES } from '../utils/constants'

/**
 * Displays a stored local photo via IPC data URL with an optional fallback label.
 */
export function StoredPhoto({
  photoPath,
  alt,
  className = 'passport-img',
  placeholder = 'No Photo'
}) {
  const [loaded, setLoaded] = useState({ path: '', src: '', failed: false })

  useEffect(() => {
    let active = true
    if (!photoPath) {
      return undefined
    }
    requireApi()
      .readPhoto(photoPath)
      .then((dataUrl) => {
        if (active) {
          setLoaded({ path: photoPath, src: dataUrl || '', failed: false })
        }
      })
      .catch(() => {
        if (active) {
          setLoaded({ path: photoPath, src: '', failed: true })
        }
      })
    return () => {
      active = false
    }
  }, [photoPath])

  const src = photoPath && loaded.path === photoPath && !loaded.failed ? loaded.src : ''

  if (!src) {
    return <span className="photo-placeholder-text">{placeholder}</span>
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      onError={() => setLoaded((prev) => ({ ...prev, failed: true }))}
    />
  )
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
  const [stored, setStored] = useState({ path: '', src: '' })
  const [failedSrc, setFailedSrc] = useState('')

  useEffect(() => {
    let active = true
    if (!photoPath || pendingDataUrl) {
      return undefined
    }
    requireApi()
      .readPhoto(photoPath)
      .then((dataUrl) => {
        if (active) setStored({ path: photoPath, src: dataUrl || '' })
      })
      .catch(() => {
        if (active) setStored({ path: photoPath, src: '' })
      })
    return () => {
      active = false
    }
  }, [photoPath, pendingDataUrl])

  const rawPreviewUrl = pendingDataUrl || (photoPath && stored.path === photoPath ? stored.src : '')
  const previewUrl = rawPreviewUrl && rawPreviewUrl !== failedSrc ? rawPreviewUrl : ''

  const handleFileChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      onError?.('Please select a valid .jpg or .png image file.')
      e.target.value = ''
      return
    }
    if (file.size > MAX_IMAGE_BYTES) {
      onError?.('Photo must be 5 MB or smaller.')
      e.target.value = ''
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFailedSrc('')
        onSelectPhoto(reader.result)
      }
      if (inputRef.current) inputRef.current.value = ''
    }
    reader.onerror = () => {
      onError?.('Failed to read the selected photo file.')
      if (inputRef.current) inputRef.current.value = ''
    }
    reader.readAsDataURL(file)
  }

  const handleClear = () => {
    if (inputRef.current) inputRef.current.value = ''
    setStored({ path: '', src: '' })
    setFailedSrc('')
    onClearPhoto()
  }

  return (
    <div className="photo-field">
      <div className="passport-preview-box">
        {previewUrl ? (
          <img
            src={previewUrl}
            alt="Passport preview"
            className="passport-img"
            onError={() => setFailedSrc(previewUrl)}
          />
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
