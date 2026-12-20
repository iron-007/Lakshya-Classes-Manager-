import fs from 'fs'
import path from 'path'

// Precomputed IEEE 802.3 CRC-32 lookup table (avoids relying on newer Node zlib.crc32 APIs)
const CRC32_TABLE = new Uint32Array(256)
for (let i = 0; i < 256; i += 1) {
  let c = i
  for (let bit = 0; bit < 8; bit += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  }
  CRC32_TABLE[i] = c >>> 0
}

function crc32(buffer) {
  let crc = 0xffffffff
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function toDosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear()) - 1980
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    (Math.floor(date.getSeconds() / 2) & 0x1f)
  const dosDate =
    ((year & 0x7f) << 9) | (((date.getMonth() + 1) & 0x0f) << 5) | (date.getDate() & 0x1f)
  return { dosTime, dosDate }
}

function normalizeZipEntryName(name) {
  const normalized = String(name || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
  const segments = normalized.split('/')
  if (!normalized || segments.some((seg) => !seg || seg === '.' || seg === '..')) {
    throw new Error(`Invalid archive entry path: ${name}`)
  }
  return normalized
}

/**
 * Builds a standard PKZIP (STORE, UTF-8) archive buffer from [{ name, data, mtime? }] entries.
 */
export function buildZipBuffer(entries) {
  const localParts = []
  const centralParts = []
  let offset = 0
  let totalBytes = 0

  for (const entry of entries) {
    const entryName = normalizeZipEntryName(entry.name)
    const nameBuf = Buffer.from(entryName, 'utf8')
    const dataBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data)
    const checksum = crc32(dataBuf)
    const { dosTime, dosDate } = toDosDateTime(entry.mtime ? new Date(entry.mtime) : new Date())

    totalBytes += 30 + nameBuf.length + dataBuf.length + 46 + nameBuf.length
    if (totalBytes >= 0xffffffff || dataBuf.length >= 0xffffffff || offset >= 0xffffffff) {
      throw new Error('Backup exceeds the 4 GB ZIP archive limit.')
    }

    const localHeader = Buffer.alloc(30)
    localHeader.writeUInt32LE(0x04034b50, 0) // Local file header signature
    localHeader.writeUInt16LE(20, 4) // Version needed to extract (2.0)
    localHeader.writeUInt16LE(0x0800, 6) // UTF-8 filename flag
    localHeader.writeUInt16LE(0, 8) // STORE (no compression)
    localHeader.writeUInt16LE(dosTime, 10)
    localHeader.writeUInt16LE(dosDate, 12)
    localHeader.writeUInt32LE(checksum, 14)
    localHeader.writeUInt32LE(dataBuf.length, 18)
    localHeader.writeUInt32LE(dataBuf.length, 22)
    localHeader.writeUInt16LE(nameBuf.length, 26)
    localHeader.writeUInt16LE(0, 28) // Extra field length

    localParts.push(localHeader, nameBuf, dataBuf)

    const centralHeader = Buffer.alloc(46)
    centralHeader.writeUInt32LE(0x02014b50, 0) // Central directory signature
    centralHeader.writeUInt16LE(20, 4) // Version made by
    centralHeader.writeUInt16LE(20, 6) // Version needed to extract
    centralHeader.writeUInt16LE(0x0800, 8) // UTF-8 filename flag
    centralHeader.writeUInt16LE(0, 10) // STORE
    centralHeader.writeUInt16LE(dosTime, 12)
    centralHeader.writeUInt16LE(dosDate, 14)
    centralHeader.writeUInt32LE(checksum, 16)
    centralHeader.writeUInt32LE(dataBuf.length, 20)
    centralHeader.writeUInt32LE(dataBuf.length, 24)
    centralHeader.writeUInt16LE(nameBuf.length, 28)
    centralHeader.writeUInt16LE(0, 30) // Extra field length
    centralHeader.writeUInt16LE(0, 32) // File comment length
    centralHeader.writeUInt16LE(0, 34) // Disk number start
    centralHeader.writeUInt16LE(0, 36) // Internal file attributes
    centralHeader.writeUInt32LE(0, 38) // External file attributes
    centralHeader.writeUInt32LE(offset, 42) // Relative offset of local header

    centralParts.push(centralHeader, nameBuf)
    offset += localHeader.length + nameBuf.length + dataBuf.length
  }

  const centralDirBuffer = Buffer.concat(centralParts)
  const endRecord = Buffer.alloc(22)
  endRecord.writeUInt32LE(0x06054b50, 0) // End of central directory signature
  endRecord.writeUInt16LE(0, 4)
  endRecord.writeUInt16LE(0, 6)
  endRecord.writeUInt16LE(entries.length, 8)
  endRecord.writeUInt16LE(entries.length, 10)
  endRecord.writeUInt32LE(centralDirBuffer.length, 12)
  endRecord.writeUInt32LE(offset, 16)
  endRecord.writeUInt16LE(0, 20)

  return Buffer.concat([...localParts, centralDirBuffer, endRecord])
}

/**
 * Atomically writes a complete backup .zip archive containing the database and managed photos.
 */
export function writeBackupArchive({ outputPath, dbPath, photosRoot, categories }) {
  const entries = []
  const dbStat = fs.statSync(dbPath)
  entries.push({
    name: 'school_data.db',
    data: fs.readFileSync(dbPath),
    mtime: dbStat.mtime
  })

  let photoCount = 0
  for (const category of categories) {
    const dirPath = path.join(photosRoot, category)
    if (!fs.existsSync(dirPath)) continue
    const dirEntries = fs.readdirSync(dirPath, { withFileTypes: true })
    for (const dirent of dirEntries) {
      if (!dirent.isFile()) continue
      const fullPath = path.join(dirPath, dirent.name)
      const stat = fs.statSync(fullPath)
      entries.push({
        name: `photos/${category}/${dirent.name}`,
        data: fs.readFileSync(fullPath),
        mtime: stat.mtime
      })
      photoCount += 1
    }
  }

  const zipBuffer = buildZipBuffer(entries)
  fs.mkdirSync(path.dirname(outputPath), { recursive: true })
  const tempPath = `${outputPath}.${process.pid}.tmp`
  let fd = null
  let renamed = false
  try {
    fd = fs.openSync(tempPath, 'w')
    fs.writeFileSync(fd, zipBuffer)
    fs.fsyncSync(fd)
    fs.closeSync(fd)
    fd = null
    fs.renameSync(tempPath, outputPath)
    renamed = true
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd)
      } catch {
        // Ignore close failure during unwind
      }
    }
    if (!renamed) {
      try {
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath)
      } catch {
        // Ignore temp cleanup failure
      }
    }
  }

  return { photoCount }
}
