/** Browser download helper for CSV exports produced by the Pulse Remote. */

function safeFilename(filename) {
  const cleaned = String(filename ?? '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[._-]+/, '')
    .replace(/[-.]+$/g, '')
    .slice(0, 120);
  return cleaned.length > 0 ? cleaned : 'deepseek-pulse.csv';
}

/**
 * Trigger a local file download through a Blob URL and a temporary anchor.
 * The CSV never leaves the browser through a network request.
 * @param {string} filename suggested name.
 * @param {string} content UTF-8 text.
 * @param {string} mimeType content type.
 * @returns {boolean} whether a download was triggered.
 */
export function downloadTextFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
  if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
    return false;
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeFilename(filename);
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return true;
}

export { safeFilename };
