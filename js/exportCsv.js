// CSV formatting. Pure functions only.

import { getColumnTasks, getSubtaskProgress } from './boardState.js';

// Completed and total subtasks are separate columns because spreadsheets turn
// a value such as "2/5" into a date.
const HEADERS = [
  'Column',
  'Title',
  'Description',
  'Priority',
  'Labels',
  'Due date',
  'Subtasks completed',
  'Subtasks total',
  'Blocked reason',
  'Created',
  'Updated',
];

/**
 * Formats one CSV cell. Text that a spreadsheet could run as a formula gets a
 * leading apostrophe. Commas, quotes and line breaks are quoted.
 */
export function escapeCell(value) {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** All tasks as CSV, in board order. */
export function tasksToCsv(board) {
  const rows = board.columns.flatMap((column) =>
    getColumnTasks(board, column.id).map((task) => {
      const { done, total } = getSubtaskProgress(task);
      return [
        column.name,
        task.title,
        task.description,
        task.priority,
        task.labels.join('; '),
        task.dueDate,
        done,
        total,
        task.blockedReason,
        task.createdAt,
        task.updatedAt,
      ];
    }),
  );
  return [HEADERS, ...rows].map((row) => `${row.map(escapeCell).join(',')}\r\n`).join('');
}
