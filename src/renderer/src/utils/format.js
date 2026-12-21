const INR_INT = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0
})

const INR_DEC = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
})

export function formatCurrency(amount) {
  const num = Number(amount)
  if (!Number.isFinite(num)) return INR_INT.format(0)
  return Number.isInteger(num) ? INR_INT.format(num) : INR_DEC.format(num)
}

export function getInitials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

const AVATAR_PALETTES = [
  { bg: '#dbeafe', color: '#1d4ed8' }, // blue
  { bg: '#d1fae5', color: '#047857' }, // emerald
  { bg: '#ede9fe', color: '#6d28d9' }, // violet
  { bg: '#fef3c7', color: '#b45309' }, // amber
  { bg: '#ffe4e6', color: '#be123c' }, // rose
  { bg: '#cffafe', color: '#0e7490' }, // cyan
  { bg: '#e0e7ff', color: '#4338ca' }, // indigo
  { bg: '#fce7f3', color: '#be185d' } // pink
]

export function getAvatarStyle(seed) {
  const str = String(seed || 'LC')
  let hash = 0
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0
  }
  const palette = AVATAR_PALETTES[hash % AVATAR_PALETTES.length]
  return {
    backgroundColor: palette.bg,
    color: palette.color
  }
}

export function formatRelativeBackupTime(isoString) {
  if (!isoString) return 'Not backed up yet'
  const dt = new Date(isoString)
  if (Number.isNaN(dt.getTime())) return 'Not backed up yet'
  const diffMs = Date.now() - dt.getTime()
  const mins = Math.floor(diffMs / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
}
