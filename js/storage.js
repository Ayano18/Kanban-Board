// Browser storage, downloads and file reading. Every localStorage call is
// guarded, because it can be full, blocked or unavailable in private windows.

import { DESIGN_KEY, RECOVERY_KEY, STORAGE_KEY, THEME_KEY } from './constants.js';
import { toIsoDate } from './boardState.js';
import { getSizeError, parseBackup } from './validation.js';

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Parses stored text. The import size limit does not apply to saved data. */
export const parseStored = (text) => parseBackup(text, { maxBytes: Infinity });

/**
 * Loads the saved board. Returns { status: 'empty' }, { status: 'ok', board }
 * or { status: 'damaged', raw }. Damaged data is copied to a recovery key.
 */
export function loadBoard() {
  const raw = read(STORAGE_KEY);
  if (raw === null) return { status: 'empty' };
  const result = parseStored(raw);
  if (result.ok) return { status: 'ok', board: result.board };
  write(RECOVERY_KEY, raw);
  return { status: 'damaged', raw };
}

/** Returns false when the board could not be saved. */
export const saveBoard = (board) => write(STORAGE_KEY, JSON.stringify(board));

export const loadTheme = () => read(THEME_KEY);
export const saveTheme = (theme) => write(THEME_KEY, theme);
export const saveDesign = (design) => write(DESIGN_KEY, design);

function download(text, type, name, extension) {
  const now = new Date();
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map((part) => String(part).padStart(2, '0'))
    .join('');
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}-${toIsoDate(now)}-${time}.${extension}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const downloadJson = (text, name = 'kanban-backup') =>
  download(text, 'application/json', name, 'json');

// The byte order mark makes Excel read accented characters correctly.
export const downloadCsv = (text) => download(`\uFEFF${text}`, 'text/csv;charset=utf-8', 'kanban-tasks', 'csv');

/** Reads and checks a backup file. Returns { ok, board } or { ok, error }. */
export async function readBackupFile(file) {
  const sizeError = getSizeError(file.size);
  if (sizeError) return { ok: false, error: sizeError };
  try {
    return parseBackup(await file.text());
  } catch {
    return { ok: false, error: 'This file could not be read.' };
  }
}
