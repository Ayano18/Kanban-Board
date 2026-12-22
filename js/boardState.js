// Board rules. Pure functions only: every change returns a new board, and the
// same board reference is returned when nothing changed. IDs and the current
// time are passed in, which keeps results predictable in tests.

import {
  DEFAULT_COLUMNS,
  DEFAULT_PRIORITY,
  DUE_SOON_DAYS,
  LIMITS,
  MAX_WIP_LIMIT,
  PRIORITIES,
  SCHEMA_VERSION,
} from './constants.js';

// ---------------------------------------------------------------------------
// Local calendar dates
//
// "YYYY-MM-DD" strings are never handed to new Date(string), because that
// parses them as UTC midnight and shifts the day in western time zones.
// Days are compared as whole day numbers built from calendar parts, which is
// also unaffected by daylight saving changes.
// ---------------------------------------------------------------------------

const MS_PER_DAY = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Day number of an ISO date, or null when it is not a real YYYY-MM-DD date. */
export function isoToDayNumber(iso) {
  const match = typeof iso === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null;
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  if (year < 1000) return null;
  const utc = new Date(Date.UTC(year, month - 1, day));
  const isReal = utc.getUTCMonth() === month - 1 && utc.getUTCDate() === day;
  return isReal ? utc.getTime() / MS_PER_DAY : null;
}

/** Day number of a Date, using the user's local calendar day. */
export function localDayNumber(date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS_PER_DAY;
}

/** Local calendar date as YYYY-MM-DD, optionally shifted by whole days. */
export function toIsoDate(date, offsetDays = 0) {
  return new Date((localDayNumber(date) + offsetDays) * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Short display date such as "Dec 23", with the year when it is not this year. */
export function formatIsoDate(iso, now) {
  if (isoToDayNumber(iso) === null) return '';
  const [year, month, day] = iso.split('-').map(Number);
  const short = `${MONTHS[month - 1]} ${day}`;
  return year === now.getFullYear() ? short : `${short}, ${year}`;
}

/** Returns done, none, overdue, today, soon (within 3 days) or later. */
export function classifyDueDate(dueDate, { now, isDone = false }) {
  if (isDone) return 'done';
  const due = isoToDayNumber(dueDate);
  if (due === null) return 'none';
  const difference = due - localDayNumber(now);
  if (difference < 0) return 'overdue';
  if (difference === 0) return 'today';
  return difference <= DUE_SOON_DAYS ? 'soon' : 'later';
}

// ---------------------------------------------------------------------------
// Input checks
// ---------------------------------------------------------------------------

function requireText(value, max, name) {
  const text = String(value ?? '').trim();
  if (!text) throw new Error(`${name} is required.`);
  return limitText(text, max, name);
}

function limitText(value, max, name) {
  const text = String(value ?? '').trim();
  if (text.length > max) throw new Error(`${name} must be ${max} characters or fewer.`);
  return text;
}

function optionalDate(value, name) {
  if (value === null || value === undefined || value === '') return null;
  if (isoToDayNumber(value) === null) throw new Error(`${name} must be a valid date.`);
  return value;
}

function cleanWipLimit(value) {
  if (value === null || value === undefined || value === '') return null;
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_WIP_LIMIT) {
    throw new Error(`WIP limit must be a whole number from 1 to ${MAX_WIP_LIMIT}, or empty for no limit.`);
  }
  return limit;
}

const TASK_CLEANERS = {
  title: (value) => requireText(value, LIMITS.title, 'Title'),
  description: (value) => limitText(value, LIMITS.description, 'Description'),
  priority: (value) => {
    if (!PRIORITIES.includes(value)) throw new Error('Choose a valid priority.');
    return value;
  },
  labels: (value) => {
    const labels = [...new Set(value.map((label) => requireText(label, LIMITS.label, 'Label')))];
    if (labels.length > LIMITS.labelsPerTask) {
      throw new Error(`A task can have up to ${LIMITS.labelsPerTask} labels.`);
    }
    return labels;
  },
  dueDate: (value) => optionalDate(value, 'Due date'),
  blockedReason: (value) => limitText(value, LIMITS.blockedReason, 'Blocked reason') || null,
  subtasks: (value) => value.map(({ id, text, done }) => ({ id, text, done })),
};

function cleanTaskFields(input) {
  const fields = {};
  for (const [key, clean] of Object.entries(TASK_CLEANERS)) {
    if (input[key] !== undefined) fields[key] = clean(input[key]);
  }
  return fields;
}

const isSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------

export function createBoard() {
  return {
    schemaVersion: SCHEMA_VERSION,
    sprint: null,
    columns: DEFAULT_COLUMNS.map((column) => ({ ...column })),
    tasks: [],
  };
}

export const getTask = (board, taskId) => board.tasks.find((task) => task.id === taskId) ?? null;

export const getColumn = (board, columnId) =>
  board.columns.find((column) => column.id === columnId) ?? null;

export const getColumnTasks = (board, columnId) =>
  board.tasks.filter((task) => task.columnId === columnId);

export const isTaskDone = (board, task) => getColumn(board, task.columnId)?.isDone === true;

function requireTask(board, taskId) {
  const task = getTask(board, taskId);
  if (!task) throw new Error('This task no longer exists.');
  return task;
}

function requireColumn(board, columnId) {
  const column = getColumn(board, columnId);
  if (!column) throw new Error('This column no longer exists.');
  return column;
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

export function createTask(board, input, { id, now }) {
  if (board.tasks.length >= LIMITS.tasks) {
    throw new Error(`A board can hold up to ${LIMITS.tasks} tasks.`);
  }
  requireColumn(board, input.columnId);
  const timestamp = now.toISOString();
  const task = {
    id,
    columnId: input.columnId,
    title: TASK_CLEANERS.title(input.title),
    description: '',
    priority: DEFAULT_PRIORITY,
    labels: [],
    dueDate: null,
    blockedReason: null,
    subtasks: [],
    ...cleanTaskFields(input),
    enteredColumnAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  return { ...board, tasks: [...board.tasks, task] };
}

/** Applies only the given fields. A new columnId moves the task to that column's end. */
export function updateTask(board, taskId, changes, { now }) {
  const task = requireTask(board, taskId);
  const fields = cleanTaskFields(changes);
  const changed = Object.keys(fields).some((key) => !isSame(fields[key], task[key]));

  let next = board;
  if (changed) {
    const updated = { ...task, ...fields, updatedAt: now.toISOString() };
    next = { ...board, tasks: board.tasks.map((item) => (item.id === taskId ? updated : item)) };
  }
  if (changes.columnId !== undefined && changes.columnId !== task.columnId) {
    next = moveTask(next, taskId, changes.columnId, Infinity, { now });
  }
  return next;
}

export function deleteTask(board, taskId) {
  requireTask(board, taskId);
  return { ...board, tasks: board.tasks.filter((task) => task.id !== taskId) };
}

/**
 * Moves a task to a position in a column. The index counts the column's other
 * tasks and is clamped to the valid range. Reordering inside a column keeps
 * enteredColumnAt, so it never resets how long a task has been there.
 */
export function moveTask(board, taskId, columnId, index, { now }) {
  const task = requireTask(board, taskId);
  requireColumn(board, columnId);

  const others = board.tasks.filter((item) => item.id !== taskId);
  const siblings = others.filter((item) => item.columnId === columnId);
  const wanted = Number.isNaN(Number(index)) ? siblings.length : Number(index);
  const position = Math.trunc(Math.min(Math.max(wanted, 0), siblings.length));

  if (task.columnId === columnId) {
    const current = getColumnTasks(board, columnId).findIndex((item) => item.id === taskId);
    if (current === position) return board;
  }

  const timestamp = now.toISOString();
  const moved =
    task.columnId === columnId
      ? task
      : { ...task, columnId, enteredColumnAt: timestamp, updatedAt: timestamp };

  const insertAt =
    position < siblings.length ? others.indexOf(siblings[position]) : others.length;
  return { ...board, tasks: [...others.slice(0, insertAt), moved, ...others.slice(insertAt)] };
}

/**
 * Converts a drop next to a visible card into a real column index, so cards
 * hidden by a filter keep their order. Pass the visible card below the drop
 * point (beforeId), or the one above it (afterId) when dropping at the end.
 */
export function resolveDropIndex(board, taskId, columnId, { beforeId = null, afterId = null }) {
  const siblings = getColumnTasks(board, columnId).filter((task) => task.id !== taskId);
  const before = siblings.findIndex((task) => task.id === beforeId);
  if (before !== -1) return before;
  const after = siblings.findIndex((task) => task.id === afterId);
  return after !== -1 ? after + 1 : siblings.length;
}

// ---------------------------------------------------------------------------
// Subtasks. These take and return a task, so the task form can edit a draft
// and save everything as one undo step.
// ---------------------------------------------------------------------------

export function addSubtask(task, text, { id }) {
  if (task.subtasks.length >= LIMITS.subtasksPerTask) {
    throw new Error(`A task can have up to ${LIMITS.subtasksPerTask} subtasks.`);
  }
  const subtask = { id, text: requireText(text, LIMITS.subtaskText, 'Subtask'), done: false };
  return { ...task, subtasks: [...task.subtasks, subtask] };
}

export function toggleSubtask(task, subtaskId) {
  return {
    ...task,
    subtasks: task.subtasks.map((item) =>
      item.id === subtaskId ? { ...item, done: !item.done } : item,
    ),
  };
}

export function deleteSubtask(task, subtaskId) {
  return { ...task, subtasks: task.subtasks.filter((item) => item.id !== subtaskId) };
}

export function getSubtaskProgress(task) {
  return { done: task.subtasks.filter((item) => item.done).length, total: task.subtasks.length };
}

// ---------------------------------------------------------------------------
// Columns
// ---------------------------------------------------------------------------

export function addColumn(board, { name, wipLimit = null, isDone = false }, { id }) {
  if (board.columns.length >= LIMITS.columns) {
    throw new Error(`A board can have up to ${LIMITS.columns} columns.`);
  }
  const column = {
    id,
    name: requireText(name, LIMITS.columnName, 'Column name'),
    wipLimit: cleanWipLimit(wipLimit),
    isDone: Boolean(isDone),
  };
  return { ...board, columns: [...board.columns, column] };
}

export function updateColumn(board, columnId, changes) {
  const column = requireColumn(board, columnId);
  const updated = { ...column };
  if (changes.name !== undefined) {
    updated.name = requireText(changes.name, LIMITS.columnName, 'Column name');
  }
  if (changes.wipLimit !== undefined) updated.wipLimit = cleanWipLimit(changes.wipLimit);
  if (changes.isDone !== undefined) updated.isDone = Boolean(changes.isDone);
  if (isSame(updated, column)) return board;
  return {
    ...board,
    columns: board.columns.map((item) => (item.id === columnId ? updated : item)),
  };
}

/** Moves a column left (negative offset) or right, stopping at the edges. */
export function moveColumn(board, columnId, offset) {
  const column = requireColumn(board, columnId);
  const from = board.columns.indexOf(column);
  const to = Math.min(Math.max(from + offset, 0), board.columns.length - 1);
  if (from === to) return board;
  const columns = board.columns.filter((item) => item.id !== columnId);
  columns.splice(to, 0, column);
  return { ...board, columns };
}

/**
 * Deletes a column. A column with tasks needs an explicit choice: moveTasksTo
 * (a column ID) or deleteTasks: true.
 */
export function deleteColumn(board, columnId, { moveTasksTo = null, deleteTasks = false, now } = {}) {
  requireColumn(board, columnId);
  if (board.columns.length === 1) throw new Error('A board needs at least one column.');

  const columns = board.columns.filter((column) => column.id !== columnId);
  const affected = getColumnTasks(board, columnId);
  if (affected.length === 0) return { ...board, columns };

  const remaining = board.tasks.filter((task) => task.columnId !== columnId);
  if (moveTasksTo !== null) {
    if (moveTasksTo === columnId) throw new Error('Choose a different column for the tasks.');
    requireColumn(board, moveTasksTo);
    const timestamp = now.toISOString();
    const moved = affected.map((task) => ({
      ...task,
      columnId: moveTasksTo,
      enteredColumnAt: timestamp,
      updatedAt: timestamp,
    }));
    return { ...board, columns, tasks: [...remaining, ...moved] };
  }
  if (!deleteTasks) {
    throw new Error('This column has tasks. Move them or confirm deleting them.');
  }
  return { ...board, columns, tasks: remaining };
}

/** True only above the limit: 3 of 3 is fine, 4 of 3 is exceeded. */
export function isWipExceeded(column, taskCount) {
  return column.wipLimit !== null && taskCount > column.wipLimit;
}

// ---------------------------------------------------------------------------
// Sprint
// ---------------------------------------------------------------------------

export function setSprint(board, sprint) {
  if (sprint === null) return board.sprint === null ? board : { ...board, sprint: null };
  const next = {
    name: requireText(sprint.name, LIMITS.sprintName, 'Sprint name'),
    goal: limitText(sprint.goal, LIMITS.sprintGoal, 'Sprint goal'),
    startDate: optionalDate(sprint.startDate, 'Start date'),
    endDate: optionalDate(sprint.endDate, 'End date'),
  };
  if (!next.startDate || !next.endDate) throw new Error('Choose a start date and an end date.');
  if (next.endDate < next.startDate) throw new Error('The end date must not be before the start date.');
  return isSame(next, board.sprint) ? board : { ...board, sprint: next };
}

// ---------------------------------------------------------------------------
// Filters and counts
// ---------------------------------------------------------------------------

export const EMPTY_FILTERS = Object.freeze({ search: '', priority: '', label: '', due: '' });

export const hasActiveFilters = (filters) =>
  Object.values(filters).some((value) => value.trim() !== '');

/** Tasks matching every active filter. Search covers title, description, labels and subtasks. */
export function filterTasks(board, filters, now) {
  const { search, priority, label, due } = { ...EMPTY_FILTERS, ...filters };
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);

  return board.tasks.filter((task) => {
    if (priority && task.priority !== priority) return false;
    if (label && !task.labels.includes(label)) return false;
    if (due && classifyDueDate(task.dueDate, { now, isDone: isTaskDone(board, task) }) !== due) {
      return false;
    }
    if (words.length === 0) return true;
    const text = [
      task.title,
      task.description,
      ...task.labels,
      ...task.subtasks.map((item) => item.text),
    ]
      .join('\n')
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

export function getStats(board, visibleCount, now) {
  let overdue = 0;
  let done = 0;
  for (const task of board.tasks) {
    const status = classifyDueDate(task.dueDate, { now, isDone: isTaskDone(board, task) });
    if (status === 'overdue') overdue += 1;
    if (status === 'done') done += 1;
  }
  return { visible: visibleCount, total: board.tasks.length, overdue, done };
}
