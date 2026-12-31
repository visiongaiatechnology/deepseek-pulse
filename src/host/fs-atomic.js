/** Small atomic UTF-8 file writer shared by the ledger, budgets and reports. */

import { randomBytes } from 'node:crypto';
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

function isWindowsReplaceError(error) {
  return error !== null && typeof error === 'object'
    && (error.code === 'EPERM' || error.code === 'EEXIST' || error.code === 'EACCES' || error.code === 'EBUSY');
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function renameWithRetry(from, to, attempts = 5) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      lastError = error;
      if (!isWindowsReplaceError(error)) throw error;
      if (attempt + 1 < attempts) await wait(20 * (attempt + 1));
    }
  }
  throw lastError;
}

/**
 * Write a file through a sibling temporary file, then rename it into place.
 * @param {string} target absolute destination path.
 * @param {string} content UTF-8 content.
 * @returns {Promise<void>}
 */
export async function writeFileAtomic(target, content) {
  const directory = path.dirname(target);
  await mkdir(directory, { recursive: true });
  const temporary = path.join(
    directory,
    `.${path.basename(target)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`,
  );
  try {
    await writeFile(temporary, content, 'utf8');
    try {
      await renameWithRetry(temporary, target);
    } catch (error) {
      if (!isWindowsReplaceError(error)) throw error;
      // Windows can refuse a replace while another handle briefly owns the
      // destination. Keep the old file as a backup while swapping, so a failed
      // second rename never leaves the destination missing.
      const backup = `${temporary}.bak`;
      let hasBackup = false;
      try {
        await renameWithRetry(target, backup);
        hasBackup = true;
      } catch (backupError) {
        if (backupError?.code !== 'ENOENT') throw error;
      }
      try {
        await renameWithRetry(temporary, target);
      } catch (replaceError) {
        if (hasBackup) await renameWithRetry(backup, target).catch(() => {});
        throw replaceError;
      }
      if (hasBackup) await unlink(backup).catch(() => {});
    }
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
}
