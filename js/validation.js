// Backup validation and schema upgrades. Pure functions only. Nothing here
// changes the current board: a file is either fully valid or rejected.

import { isoToDayNumber } from './boardState.js';
import {
  LIMITS,
  MAX_IMPORT_BYTES,
  MAX_WIP_LIMIT,
  PRIORITIES,
  SCHEMA_VERSION,
} from './constants.js';

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

function fail(message) {
  throw new Error(message);
}

// ---------------------------------------------------------------------------
// Upgrades
// ---------------------------------------------------------------------------

/** Version 1 had no subtasks, WIP limits, sprint, blocked reason or done setting. */
function upgradeFrom1(data) {
  const upgradeColumn = (column) =>
    isObject(column) ? { wipLimit: null, isDone: column.id === 'done', ...column } : column;
  const upgradeTask = (task) =>
    isObject(task)
      ? {
          subtasks: [],
          blockedReason: null,
          enteredColumnAt: task.updatedAt ?? task.createdAt,
          ...task,
        }
      : task;
  return {
    sprint: null,
    ...data,
    schemaVersion: 2,
    columns: Array.isArray(data.columns) ? data.columns.map(upgradeColumn) : data.columns,
    tasks: Array.isArray(data.tasks) ? data.tasks.map(upgradeTask) : data.tasks,
  };
}

const UPGRADES = { 1: upgradeFrom1 };

/** Upgrades older data to the current schema version without changing the input. */
export function migrate(data) {
  if (!isObject(data)) fail('This file is not a Kanban board backup.');
  let version = data.schemaVersion;
  if (!Number.isInteger(version) || version < 1) {
    fail('This file is not a Kanban board backup: its schema version is missing or invalid.');
  }
  if (version > SCHEMA_VERSION) {
    fail('This backup was made by a newer version of the app. Reload the page and try again.');
  }
  let result = data;
  while (version < SCHEMA_VERSION) {
    result = UPGRADES[version](result);
    version = result.schemaVersion;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

function checkText(value, max, where, field, { required = false } = {}) {
  if (typeof value !== 'string') fail(`${where}: ${field} must be text.`);
  const text = value.trim();
  if (required && !text) fail(`${where}: ${field} is required.`);
  if (text.length > max) fail(`${where}: ${field} is longer than ${max} characters.`);
  return text;
}

function checkId(value, where, seen) {
  if (typeof value !== 'string' || !value || value.length > LIMITS.id) {
    fail(`${where}: the ID is missing or invalid.`);
  }
  if (seen.has(value)) fail(`${where}: the ID is used more than once.`);
  seen.add(value);
  return value;
}

function checkList(value, max, name) {
  if (!Array.isArray(value)) fail(`${name} must be a list.`);
  if (value.length > max) fail(`${name}: the limit is ${max}, but the file has ${value.length}.`);
  return value;
}

function checkBoolean(value, where, field) {
  if (typeof value !== 'boolean') fail(`${where}: ${field} must be true or false.`);
  return value;
}

function checkDate(value, where, field) {
  if (isoToDayNumber(value) === null) fail(`${where}: ${field} must be a real date in YYYY-MM-DD format.`);
  return value;
}

function checkTimestamp(value, where, field) {
  const isValid =
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(Date.parse(value));
  if (!isValid) fail(`${where}: ${field} must be a valid date and time.`);
  return value;
}

function checkSprint(sprint) {
  if (sprint === null) return null;
  if (!isObject(sprint)) fail('Sprint: the format is invalid.');
  const result = {
    name: checkText(sprint.name, LIMITS.sprintName, 'Sprint', 'name', { required: true }),
    goal: checkText(sprint.goal, LIMITS.sprintGoal, 'Sprint', 'goal'),
    startDate: checkDate(sprint.startDate, 'Sprint', 'start date'),
    endDate: checkDate(sprint.endDate, 'Sprint', 'end date'),
  };
  if (result.endDate < result.startDate) fail('Sprint: the end date is before the start date.');
  return result;
}

function checkColumn(column, index, seen) {
  const where = `Column ${index + 1}`;
  if (!isObject(column)) fail(`${where}: the format is invalid.`);
  const { wipLimit } = column;
  if (wipLimit !== null && !(Number.isInteger(wipLimit) && wipLimit >= 1 && wipLimit <= MAX_WIP_LIMIT)) {
    fail(`${where}: the WIP limit must be a whole number from 1 to ${MAX_WIP_LIMIT}, or null.`);
  }
  return {
    id: checkId(column.id, where, seen),
    name: checkText(column.name, LIMITS.columnName, where, 'name', { required: true }),
    wipLimit,
    isDone: checkBoolean(column.isDone, where, '"isDone"'),
  };
}

function checkSubtask(subtask, index, taskWhere, seen) {
  const where = `${taskWhere}, subtask ${index + 1}`;
  if (!isObject(subtask)) fail(`${where}: the format is invalid.`);
  return {
    id: checkId(subtask.id, where, seen),
    text: checkText(subtask.text, LIMITS.subtaskText, where, 'text', { required: true }),
    done: checkBoolean(subtask.done, where, '"done"'),
  };
}

function checkTask(task, index, seen, columnIds) {
  const where = `Task ${index + 1}`;
  if (!isObject(task)) fail(`${where}: the format is invalid.`);
  const id = checkId(task.id, where, seen);
  if (!columnIds.has(task.columnId)) fail(`${where}: it belongs to a column that is not in the file.`);
  if (!PRIORITIES.includes(task.priority)) {
    fail(`${where}: priority must be one of ${PRIORITIES.join(', ')}.`);
  }
  const labels = checkList(task.labels, LIMITS.labelsPerTask, `${where} labels`).map((label) =>
    checkText(label, LIMITS.label, where, 'label', { required: true }),
  );
  const subtaskIds = new Set();
  return {
    id,
    columnId: task.columnId,
    title: checkText(task.title, LIMITS.title, where, 'title', { required: true }),
    description: checkText(task.description, LIMITS.description, where, 'description'),
    priority: task.priority,
    labels: [...new Set(labels)],
    dueDate: task.dueDate === null ? null : checkDate(task.dueDate, where, 'due date'),
    blockedReason:
      task.blockedReason === null
        ? null
        : checkText(task.blockedReason, LIMITS.blockedReason, where, 'blocked reason') || null,
    subtasks: checkList(task.subtasks, LIMITS.subtasksPerTask, `${where} subtasks`).map((subtask, i) =>
      checkSubtask(subtask, i, where, subtaskIds),
    ),
    enteredColumnAt: checkTimestamp(task.enteredColumnAt, where, 'time entered column'),
    createdAt: checkTimestamp(task.createdAt, where, 'created time'),
    updatedAt: checkTimestamp(task.updatedAt, where, 'updated time'),
  };
}

/**
 * Checks data in the current schema and returns a clean copy that contains
 * only known fields. Throws an Error with a readable message on any problem.
 */
export function validateBoard(data) {
  if (!isObject(data)) fail('This file is not a Kanban board backup.');
  if (data.schemaVersion !== SCHEMA_VERSION) fail('The schema version is not supported.');

  const columnIds = new Set();
  const columns = checkList(data.columns, LIMITS.columns, 'Columns').map((column, index) =>
    checkColumn(column, index, columnIds),
  );
  if (columns.length === 0) fail('The board needs at least one column.');

  const taskIds = new Set();
  const tasks = checkList(data.tasks, LIMITS.tasks, 'Tasks').map((task, index) =>
    checkTask(task, index, taskIds, columnIds),
  );
  return { schemaVersion: SCHEMA_VERSION, sprint: checkSprint(data.sprint), columns, tasks };
}

const describeSize = (bytes) => `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;

/** Readable error for an oversized file, or null when the size is fine. */
export function getSizeError(bytes, maxBytes = MAX_IMPORT_BYTES) {
  return bytes > maxBytes ? `This file is too large. The limit is ${describeSize(maxBytes)}.` : null;
}

/** Parses, upgrades and validates backup text. Never throws. */
export function parseBackup(text, { maxBytes = MAX_IMPORT_BYTES } = {}) {
  try {
    if (typeof text !== 'string' || !text.trim()) fail('This file is empty.');
    const sizeError = getSizeError(new TextEncoder().encode(text).length, maxBytes);
    if (sizeError) fail(sizeError);

    let data;
    try {
      data = JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch {
      fail('This file is not valid JSON. It may be damaged or incomplete.');
    }
    return { ok: true, board: validateBoard(migrate(data)) };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}
