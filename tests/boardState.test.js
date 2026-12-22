import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  addColumn,
  addSubtask,
  classifyDueDate,
  createBoard,
  createTask,
  deleteColumn,
  deleteSubtask,
  deleteTask,
  filterTasks,
  formatIsoDate,
  getColumn,
  getColumnTasks,
  getStats,
  getSubtaskProgress,
  getTask,
  hasActiveFilters,
  isWipExceeded,
  isoToDayNumber,
  moveColumn,
  moveTask,
  resolveDropIndex,
  setSprint,
  toggleSubtask,
  toIsoDate,
  updateColumn,
  updateTask,
} from '../js/boardState.js';
import { LIMITS } from '../js/constants.js';

const NOW = new Date(2026, 11, 23, 10, 0);
const LATER = new Date(2026, 11, 24, 10, 0);

function boardWith(...specs) {
  return specs.reduce(
    (board, spec) =>
      createTask(board, { columnId: 'todo', title: spec.id, ...spec }, { id: spec.id, now: NOW }),
    createBoard(),
  );
}
const order = (board, columnId) => getColumnTasks(board, columnId).map((task) => task.id).join('');

describe('tasks', () => {
  it('creates a task with defaults and trimmed text', () => {
    const board = createTask(createBoard(), { columnId: 'todo', title: '  Hello  ' }, { id: 't', now: NOW });
    assert.deepEqual(getTask(board, 't'), {
      id: 't', columnId: 'todo', title: 'Hello', description: '', priority: 'medium', labels: [],
      dueDate: null, blockedReason: null, subtasks: [],
      enteredColumnAt: NOW.toISOString(), createdAt: NOW.toISOString(), updatedAt: NOW.toISOString(),
    });
  });

  it('does not mutate the original board', () => {
    const board = boardWith({ id: 'a' }, { id: 'b' });
    const before = structuredClone(board);
    updateTask(board, 'a', { title: 'New', columnId: 'done' }, { now: LATER });
    moveTask(board, 'a', 'done', 0, { now: LATER });
    deleteTask(board, 'a');
    assert.deepEqual(board, before);
  });

  it('rejects invalid input with readable messages', () => {
    const make = (input) => () =>
      createTask(createBoard(), { columnId: 'todo', title: 'x', ...input }, { id: 't', now: NOW });
    assert.throws(make({ title: '   ' }), /Title is required/);
    assert.throws(make({ title: 'x'.repeat(LIMITS.title + 1) }), /120 characters/);
    assert.throws(make({ priority: 'asap' }), /valid priority/);
    assert.throws(make({ dueDate: '2026-02-30' }), /valid date/);
    assert.throws(make({ columnId: 'nope' }), /column no longer exists/);
  });

  it('updates only the given fields and the updated time', () => {
    const board = updateTask(boardWith({ id: 'a', description: 'keep' }), 'a', { title: 'New' }, { now: LATER });
    const task = getTask(board, 'a');
    assert.equal(task.title, 'New');
    assert.equal(task.description, 'keep');
    assert.equal(task.createdAt, NOW.toISOString());
    assert.equal(task.updatedAt, LATER.toISOString());
    assert.equal(task.enteredColumnAt, NOW.toISOString());
  });

  it('returns the same board when an update changes nothing', () => {
    const board = boardWith({ id: 'a', labels: ['Bug'] });
    assert.equal(updateTask(board, 'a', { title: 'a', labels: ['Bug'], columnId: 'todo' }, { now: LATER }), board);
  });

  it('moves the task when an update changes its column', () => {
    const board = updateTask(boardWith({ id: 'a' }), 'a', { title: 'New', columnId: 'done' }, { now: LATER });
    assert.equal(getTask(board, 'a').columnId, 'done');
    assert.equal(getTask(board, 'a').title, 'New');
    assert.equal(getTask(board, 'a').enteredColumnAt, LATER.toISOString());
  });

  it('deletes a task and reports missing ones', () => {
    const board = deleteTask(boardWith({ id: 'a' }, { id: 'b' }), 'a');
    assert.equal(order(board, 'todo'), 'b');
    assert.throws(() => deleteTask(board, 'a'), /no longer exists/);
  });

  it('enforces the task limit', () => {
    const task = boardWith({ id: 'a' }).tasks[0];
    const full = { ...createBoard(), tasks: Array.from({ length: LIMITS.tasks }, (_, i) => ({ ...task, id: `${i}` })) };
    assert.throws(() => createTask(full, { columnId: 'todo', title: 'x' }, { id: 'x', now: NOW }), /up to 1000/);
  });
});

describe('moveTask', () => {
  const base = boardWith({ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'x', columnId: 'done' }, { id: 'y', columnId: 'done' });
  const move = (id, column, index) => moveTask(base, id, column, index, { now: LATER });

  it('reorders within a column', () => {
    assert.equal(order(move('a', 'todo', 1), 'todo'), 'bac');
    assert.equal(order(move('a', 'todo', 2), 'todo'), 'bca');
    assert.equal(order(move('c', 'todo', 0), 'todo'), 'cab');
  });

  it('moves across columns at an exact position', () => {
    const board = move('b', 'done', 1);
    assert.equal(order(board, 'todo'), 'ac');
    assert.equal(order(board, 'done'), 'xby');
  });

  it('moves into an empty column', () => {
    assert.equal(order(move('a', 'in-review', 0), 'in-review'), 'a');
  });

  it('clamps out-of-range indexes', () => {
    assert.equal(order(move('a', 'done', -5), 'done'), 'axy');
    assert.equal(order(move('a', 'done', 99), 'done'), 'xya');
    assert.equal(order(move('a', 'done', Infinity), 'done'), 'xya');
    assert.equal(order(move('a', 'done', NaN), 'done'), 'xya');
  });

  it('returns the same board for a move to the same place', () => {
    assert.equal(move('b', 'todo', 1), base);
    assert.equal(move('c', 'todo', 99), base);
  });

  it('resets time in column only when the column changes', () => {
    assert.equal(getTask(move('a', 'todo', 2), 'a').enteredColumnAt, NOW.toISOString());
    assert.equal(getTask(move('a', 'done', 0), 'a').enteredColumnAt, LATER.toISOString());
  });

  it('keeps hidden cards in order when dropping next to a visible card', () => {
    // b is hidden by a filter; c is dropped above a, then a below c.
    assert.equal(resolveDropIndex(base, 'c', 'todo', { beforeId: 'a' }), 0);
    const index = resolveDropIndex(base, 'a', 'todo', { afterId: 'c' });
    assert.equal(order(move('a', 'todo', index), 'todo'), 'bca');
    assert.equal(resolveDropIndex(base, 'a', 'done', { afterId: 'x' }), 1);
    assert.equal(resolveDropIndex(base, 'a', 'done', {}), 2);
  });
});

describe('subtasks', () => {
  const empty = { subtasks: [] };

  it('adds, toggles and deletes without mutating', () => {
    const one = addSubtask(empty, ' Write tests ', { id: 's1' });
    const two = addSubtask(one, 'Ship', { id: 's2' });
    const toggled = toggleSubtask(two, 's1');
    assert.deepEqual(empty.subtasks, []);
    assert.deepEqual(one.subtasks, [{ id: 's1', text: 'Write tests', done: false }]);
    assert.deepEqual(getSubtaskProgress(toggled), { done: 1, total: 2 });
    assert.deepEqual(getSubtaskProgress(toggleSubtask(toggled, 's1')), { done: 0, total: 2 });
    assert.deepEqual(deleteSubtask(toggled, 's1').subtasks.map((item) => item.id), ['s2']);
  });

  it('rejects empty text and enforces the limit', () => {
    assert.throws(() => addSubtask(empty, '  ', { id: 's' }), /required/);
    const full = { subtasks: Array.from({ length: LIMITS.subtasksPerTask }, (_, i) => ({ id: `${i}`, text: 'x', done: false })) };
    assert.throws(() => addSubtask(full, 'x', { id: 's' }), /up to 50/);
  });
});

describe('columns', () => {
  it('adds, renames and edits a column', () => {
    let board = addColumn(createBoard(), { name: ' QA ', wipLimit: '2' }, { id: 'qa' });
    assert.deepEqual(getColumn(board, 'qa'), { id: 'qa', name: 'QA', wipLimit: 2, isDone: false });
    board = updateColumn(board, 'qa', { name: 'Testing', wipLimit: '', isDone: true });
    assert.deepEqual(getColumn(board, 'qa'), { id: 'qa', name: 'Testing', wipLimit: null, isDone: true });
    assert.equal(updateColumn(board, 'qa', { name: 'Testing' }), board);
  });

  it('rejects invalid names and WIP limits', () => {
    assert.throws(() => addColumn(createBoard(), { name: '' }, { id: 'x' }), /required/);
    for (const wipLimit of [0, -1, 1.5, 'abc', 1000]) {
      assert.throws(() => updateColumn(createBoard(), 'todo', { wipLimit }), /WIP limit/);
    }
  });

  it('moves columns and stops at the edges', () => {
    const ids = (board) => board.columns.map((column) => column.id);
    const board = createBoard();
    assert.deepEqual(ids(moveColumn(board, 'todo', 1)), ['in-progress', 'todo', 'in-review', 'done']);
    assert.equal(moveColumn(board, 'todo', -1), board);
    assert.equal(moveColumn(board, 'done', 1), board);
  });

  it('deletes an empty column', () => {
    assert.equal(getColumn(deleteColumn(createBoard(), 'in-review'), 'in-review'), null);
  });

  it('requires a choice before deleting a column with tasks', () => {
    const board = boardWith({ id: 'a' }, { id: 'x', columnId: 'done' });
    assert.throws(() => deleteColumn(board, 'todo'), /has tasks/);
    assert.throws(() => deleteColumn(board, 'todo', { moveTasksTo: 'todo', now: LATER }), /different column/);
    assert.equal(deleteColumn(board, 'todo', { deleteTasks: true }).tasks.length, 1);
    const moved = deleteColumn(board, 'todo', { moveTasksTo: 'done', now: LATER });
    assert.equal(order(moved, 'done'), 'xa');
    assert.equal(getTask(moved, 'a').enteredColumnAt, LATER.toISOString());
  });

  it('never deletes the last column', () => {
    const board = { ...createBoard(), columns: createBoard().columns.slice(0, 1) };
    assert.throws(() => deleteColumn(board, 'todo'), /at least one column/);
  });

  it('reports WIP as exceeded only above the limit', () => {
    const column = { wipLimit: 3 };
    assert.deepEqual([2, 3, 4].map((count) => isWipExceeded(column, count)), [false, false, true]);
    assert.equal(isWipExceeded({ wipLimit: null }, 500), false);
  });
});

describe('sprint', () => {
  const sprint = { name: 'Sprint 1', goal: 'Ship', startDate: '2026-12-21', endDate: '2026-12-31' };

  it('sets, keeps and clears a sprint', () => {
    const board = setSprint(createBoard(), sprint);
    assert.deepEqual(board.sprint, sprint);
    assert.equal(setSprint(board, { ...sprint }), board);
    assert.equal(setSprint(board, null).sprint, null);
  });

  it('rejects missing names and impossible dates', () => {
    assert.throws(() => setSprint(createBoard(), { ...sprint, name: '' }), /required/);
    assert.throws(() => setSprint(createBoard(), { ...sprint, endDate: '' }), /start date and an end date/);
    assert.throws(() => setSprint(createBoard(), { ...sprint, endDate: '2026-12-20' }), /before the start/);
  });
});

describe('due dates', () => {
  const classify = (dueDate, now = NOW, isDone = false) => classifyDueDate(dueDate, { now, isDone });

  it('classifies each boundary', () => {
    assert.equal(classify('2026-12-22'), 'overdue');
    assert.equal(classify('2026-12-23'), 'today');
    assert.equal(classify('2026-12-24'), 'soon');
    assert.equal(classify('2026-12-26'), 'soon');
    assert.equal(classify('2026-12-27'), 'later');
    assert.equal(classify(null), 'none');
    assert.equal(classify('2020-01-01', NOW, true), 'done');
  });

  it('uses the local day just after and just before midnight', () => {
    assert.equal(classify('2026-12-23', new Date(2026, 11, 23, 0, 0, 1)), 'today');
    assert.equal(classify('2026-12-23', new Date(2026, 11, 23, 23, 59, 59)), 'today');
    assert.equal(classify('2026-12-23', new Date(2026, 11, 24, 0, 0, 1)), 'overdue');
  });

  it('handles year ends, leap days and daylight saving weeks', () => {
    assert.equal(classify('2027-01-01', new Date(2026, 11, 31, 22)), 'soon');
    assert.equal(classify('2028-02-29', new Date(2028, 1, 28, 12)), 'soon');
    assert.equal(classify('2026-03-09', new Date(2026, 2, 6, 23, 30)), 'soon');
    assert.equal(classify('2026-11-02', new Date(2026, 9, 30, 23, 30)), 'soon');
  });

  it('accepts only real YYYY-MM-DD dates', () => {
    for (const bad of ['2026-02-29', '2026-13-01', '2026-00-10', '2026-1-1', '23/12/2026', '2026-12-23T00:00', '', null, 5]) {
      assert.equal(isoToDayNumber(bad), null);
    }
    assert.notEqual(isoToDayNumber('2028-02-29'), null);
  });

  it('formats and shifts local dates', () => {
    assert.equal(toIsoDate(new Date(2026, 11, 31, 23, 59)), '2026-12-31');
    assert.equal(toIsoDate(new Date(2026, 11, 31, 0, 1), 1), '2027-01-01');
    assert.equal(formatIsoDate('2026-12-05', NOW), 'Dec 5');
    assert.equal(formatIsoDate('2027-01-05', NOW), 'Jan 5, 2027');
  });
});

describe('filters and stats', () => {
  const board = boardWith(
    { id: 'a', title: 'Fix login', priority: 'high', labels: ['Bug'], dueDate: '2026-12-20' },
    { id: 'b', title: 'Write docs', description: 'login guide', labels: ['Docs'], dueDate: '2026-12-23' },
    { id: 'c', title: 'Old work', priority: 'high', labels: ['Bug'], dueDate: '2026-12-01', columnId: 'done' },
    { id: 'd', title: 'Plain', subtasks: [{ id: 's', text: 'Check Safari', done: false }] },
  );
  const find = (filters) => filterTasks(board, filters, NOW).map((task) => task.id).join('');

  it('returns everything without filters', () => {
    assert.equal(find({}), 'abcd');
    assert.equal(hasActiveFilters({ search: '  ', priority: '', label: '', due: '' }), false);
    assert.equal(hasActiveFilters({ search: '', priority: 'low', label: '', due: '' }), true);
  });

  it('searches several fields without case and requires every word', () => {
    assert.equal(find({ search: 'LOGIN' }), 'ab');
    assert.equal(find({ search: 'login guide' }), 'b');
    assert.equal(find({ search: 'safari' }), 'd');
    assert.equal(find({ search: 'docs' }), 'b');
  });

  it('treats special characters as plain text', () => {
    assert.equal(find({ search: '.*' }), '');
  });

  it('filters by each criterion and combines them', () => {
    assert.equal(find({ priority: 'high' }), 'ac');
    assert.equal(find({ label: 'Bug' }), 'ac');
    assert.equal(find({ due: 'overdue' }), 'a');
    assert.equal(find({ due: 'today' }), 'b');
    assert.equal(find({ due: 'done' }), 'c');
    assert.equal(find({ due: 'none' }), 'd');
    assert.equal(find({ search: 'login', priority: 'high', label: 'Bug', due: 'overdue' }), 'a');
    assert.equal(find({ search: 'login', due: 'done' }), '');
  });

  it('counts done tasks as done, never overdue', () => {
    assert.deepEqual(getStats(board, 2, NOW), { visible: 2, total: 4, overdue: 1, done: 1 });
  });

  it('counts nothing as done when no column counts as done', () => {
    const open = updateColumn(board, 'done', { isDone: false });
    assert.deepEqual(getStats(open, 4, NOW), { visible: 4, total: 4, overdue: 2, done: 0 });
  });
});
