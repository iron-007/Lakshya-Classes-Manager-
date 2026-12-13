/**
 * Returns the Electron preload API or throws a clear error when running outside Electron.
 */
export function requireApi() {
  if (!window.api) {
    throw new Error('Desktop API unavailable. Please open this app inside the Electron window.')
  }
  return window.api
}

/**
 * Extracts a readable message from an IPC or runtime error.
 */
export function getErrorMessage(err) {
  return err?.message || 'An unexpected error occurred.'
}
