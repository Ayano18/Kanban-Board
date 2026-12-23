// Saving, downloads and file reading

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

// no size limit for saved data
export const parseStored = (text) => parseBackup(text, { maxBytes: Infinity });

export function loadBoard() {
  const raw = read(STORAGE_KEY);
  if (raw === null) return { status: 'empty' };
  const result = parseStored(raw);
  if (result.ok) return { status: 'ok', board: result.board };
  write(RECOVERY_KEY, raw);
  return { status: 'damaged', raw };
}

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

// BOM so Excel shows accents correctly
export const downloadCsv = (text) => download(`\uFEFF${text}`, 'text/csv;charset=utf-8', 'kanban-tasks', 'csv');

export async function readBackupFile(file) {
  const sizeError = getSizeError(file.size);
  if (sizeError) return { ok: false, error: sizeError };
  try {
    return parseBackup(await file.text());
  } catch {
    return { ok: false, error: 'This file could not be read.' };
  }
}
