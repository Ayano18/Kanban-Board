// Starts the app and owns the current board. Every change goes through
// commit(): remember the old board for undo, save, then redraw.

import {
  addColumn,
  createBoard,
  createTask,
  deleteColumn,
  deleteTask,
  EMPTY_FILTERS,
  filterTasks,
  getColumn,
  getColumnTasks,
  getStats,
  getTask,
  hasActiveFilters,
  localDayNumber,
  moveColumn,
  moveTask,
  resolveDropIndex,
  setSprint,
  updateColumn,
  updateTask,
} from './boardState.js';
import { DESIGNS, MAX_IMPORT_BYTES, STORAGE_KEY } from './constants.js';
import { createDemoBoard } from './demoData.js';
import { initDragAndDrop } from './dnd.js';
import { tasksToCsv } from './exportCsv.js';
import { canRedo, canUndo, createHistory, push, redo, undo } from './history.js';
import { buildStandup, getAttentionCounts, getSprintProgress } from './insights.js';
import { initShortcuts } from './shortcuts.js';
import {
  downloadCsv,
  downloadJson,
  loadBoard,
  loadTheme,
  parseStored,
  readBackupFile,
  saveBoard,
  saveDesign,
  saveTheme,
} from './storage.js';
import { renderBoard } from './ui/board.js';
import { byId } from './ui/dom.js';
import { initModals } from './ui/modals.js';
import {
  announce,
  dismissToast,
  initFilters,
  renderFilters,
  renderSprint,
  renderStats,
  showSaveWarning,
  showToast,
  syncHistoryButtons,
  syncThemeButton,
} from './ui/toolbar.js';

let history;
let filters = { ...EMPTY_FILTERS };
let renderedDay;
let modals;

const getBoard = () => history.present;

/** randomUUID needs HTTPS or localhost, so opening the app over a LAN address uses the fallback. */
const createId = () =>
  crypto.randomUUID?.() ??
  [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

// ---------------------------------------------------------------------------
// State changes
// ---------------------------------------------------------------------------

function render() {
  const board = getBoard();
  const now = new Date();
  const visible = filterTasks(board, filters, now);
  renderedDay = localDayNumber(now);
  renderBoard({
    board,
    visibleIds: new Set(visible.map((task) => task.id)),
    isFiltered: hasActiveFilters(filters),
    now,
    actions,
  });
  renderSprint(board.sprint, getSprintProgress(board, now), () => modals.openSprint());
  renderStats({ ...getStats(board, visible.length, now), ...getAttentionCounts(board, now) });
  renderFilters(filters, board, changeFilters);
  syncHistoryButtons({ undo: canUndo(history), redo: canRedo(history) });
}

function saveAndRender() {
  showSaveWarning(!saveBoard(getBoard()));
  // An Undo button in a message must only ever undo the change it describes.
  dismissToast('undo');
  render();
}

function commit(next, message) {
  if (next === getBoard()) return;
  history = push(history, next);
  saveAndRender();
  if (message) announce(message);
}

/** Commits a change and offers Undo in a message. */
function commitWithUndo(next, message) {
  commit(next);
  showToast(message, { key: 'undo', action: { label: 'Undo', onClick: undoChange } });
}

/** Runs an action started outside a dialog and reports a failure in a message. */
function attempt(action) {
  try {
    action();
  } catch (error) {
    showToast(error.message, { isError: true });
  }
}

function undoChange() {
  if (!canUndo(history)) return;
  history = undo(history);
  saveAndRender();
  announce('Change undone');
}

function redoChange() {
  if (!canRedo(history)) return;
  history = redo(history);
  saveAndRender();
  announce('Change redone');
}

function changeFilters(changes) {
  filters = { ...filters, ...changes };
  render();
  const shown = filterTasks(getBoard(), filters, new Date()).length;
  announce(`${shown} of ${getBoard().tasks.length} tasks shown`);
}

/** Says so when a saved task cannot be seen because of the filters. */
function warnIfHidden(taskId) {
  if (!filterTasks(getBoard(), filters, new Date()).some((task) => task.id === taskId)) {
    showToast('Task saved. It is hidden by the current filters.', {
      action: { label: 'Clear filters', onClick: () => { dismissToast('message'); changeFilters(EMPTY_FILTERS); } },
    });
  }
}

// ---------------------------------------------------------------------------
// Actions from the board
// ---------------------------------------------------------------------------

function placeTask(taskId, columnId, neighbours) {
  const board = getBoard();
  const task = getTask(board, taskId);
  if (!task) throw new Error('This task no longer exists.');
  const index = resolveDropIndex(board, taskId, columnId, neighbours);
  const next = moveTask(board, taskId, columnId, index, { now: new Date() });
  commit(next, `Moved ${task.title} to ${getColumn(next, columnId).name}`);
}

function removeTask(taskId) {
  const title = getTask(getBoard(), taskId)?.title;
  commitWithUndo(deleteTask(getBoard(), taskId), `Deleted "${title}"`);
}

function removeColumn(columnId, options = {}) {
  const name = getColumn(getBoard(), columnId)?.name;
  commitWithUndo(
    deleteColumn(getBoard(), columnId, { ...options, now: new Date() }),
    `Deleted column "${name}"`,
  );
}

const actions = {
  addTask: (columnId) => modals.openTask(null, columnId),
  editTask: (taskId) => modals.openTask(taskId),
  deleteTask: (taskId) => attempt(() => removeTask(taskId)),
  moveTask: (taskId, columnId) => attempt(() => placeTask(taskId, columnId, {})),
  shiftTask: (taskId, offset) =>
    attempt(() => {
      const { columnId } = getTask(getBoard(), taskId);
      const visible = filterTasks(getBoard(), filters, new Date()).filter((task) => task.columnId === columnId);
      const neighbour = visible[visible.findIndex((task) => task.id === taskId) + offset];
      if (neighbour) placeTask(taskId, columnId, offset < 0 ? { beforeId: neighbour.id } : { afterId: neighbour.id });
    }),
  editColumn: (columnId) => modals.openColumn(columnId),
  moveColumn: (columnId, offset) =>
    attempt(() => commit(moveColumn(getBoard(), columnId, offset), 'Column moved')),
  deleteColumn: (columnId) => {
    if (getColumnTasks(getBoard(), columnId).length > 0) modals.openDeleteColumn(columnId);
    else attempt(() => removeColumn(columnId));
  },
};

// ---------------------------------------------------------------------------
// Actions from dialogs. Errors are shown inside the dialog.
// ---------------------------------------------------------------------------

const handlers = {
  createTask(fields) {
    const id = createId();
    commit(createTask(getBoard(), fields, { id, now: new Date() }), 'Task created');
    warnIfHidden(id);
  },
  updateTask(taskId, changes) {
    commit(updateTask(getBoard(), taskId, changes, { now: new Date() }), 'Task saved');
    warnIfHidden(taskId);
  },
  deleteTask: removeTask,
  saveColumn(columnId, fields) {
    commit(
      columnId ? updateColumn(getBoard(), columnId, fields) : addColumn(getBoard(), fields, { id: createId() }),
      'Column saved',
    );
  },
  deleteColumn: removeColumn,
  saveSprint: (sprint) => commit(setSprint(getBoard(), sprint), sprint ? 'Sprint saved' : 'Sprint removed'),
  chooseDesign(design) {
    document.documentElement.dataset.design = design;
    saveDesign(design);
  },
  importBoard(board) {
    filters = { ...EMPTY_FILTERS };
    commitWithUndo(board, 'Backup imported');
  },
};

// ---------------------------------------------------------------------------
// Toolbar
// ---------------------------------------------------------------------------

async function copyStandup() {
  const text = buildStandup(getBoard(), new Date());
  try {
    await navigator.clipboard.writeText(text);
    showToast('Standup copied to the clipboard.');
  } catch {
    modals.openStandup(text);
  }
}

function exportJson() {
  const text = JSON.stringify(getBoard(), null, 2);
  downloadJson(text);
  if (new Blob([text]).size > MAX_IMPORT_BYTES) {
    showToast('This backup is larger than the 2 MB import limit. Shorten or delete some tasks and export again.', {
      isError: true,
      isLasting: true,
    });
  }
}

function confirmSample() {
  modals.openConfirm({
    title: 'Load sample data?',
    text: 'This replaces your current board with a sample sprint. You can undo this.',
    acceptLabel: 'Load sample data',
    onAccept: () => {
      filters = { ...EMPTY_FILTERS };
      commitWithUndo(createDemoBoard(new Date()), 'Sample data loaded');
    },
  });
}

function confirmClear() {
  modals.openConfirm({
    title: 'Clear the board?',
    text: 'This deletes every task. Your columns and sprint stay. You can undo this.',
    acceptLabel: 'Clear board',
    isDanger: true,
    onAccept: () => {
      if (getBoard().tasks.length > 0) commitWithUndo({ ...getBoard(), tasks: [] }, 'Board cleared');
    },
  });
}

function setTheme(theme) {
  document.documentElement.dataset.bsTheme = theme;
  syncThemeButton(theme);
}

function initTheme() {
  const root = document.documentElement;
  if (!DESIGNS.some((design) => design.id === root.dataset.design)) root.dataset.design = DESIGNS[0].id;
  const getTheme = () => document.documentElement.dataset.bsTheme;
  syncThemeButton(getTheme()); // The script in index.html has already applied it.
  byId('theme-toggle').addEventListener('click', () => {
    const next = getTheme() === 'dark' ? 'light' : 'dark';
    setTheme(next);
    saveTheme(next);
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (event) => {
    if (!loadTheme()) setTheme(event.matches ? 'dark' : 'light');
  });
}

function initToolbar() {
  const buttons = {
    'new-task': () => modals.openTask(null),
    'copy-standup': copyStandup,
    undo: undoChange,
    redo: redoChange,
    'choose-design': () => modals.openDesigns(),
    'choose-design-menu': () => modals.openDesigns(),
    'add-column': () => modals.openColumn(),
    'export-json': exportJson,
    'import-json': () => modals.openImport(),
    'export-csv': () => downloadCsv(tasksToCsv(getBoard())),
    'load-sample': confirmSample,
    'clear-board': confirmClear,
    'open-shortcuts': () => modals.openShortcuts(),
  };
  for (const [id, onClick] of Object.entries(buttons)) byId(id).addEventListener('click', onClick);
}

// ---------------------------------------------------------------------------
// Startup
// ---------------------------------------------------------------------------

/** Loads the board another tab just saved, so this tab never overwrites it. */
function handleStorageEvent(event) {
  if (event.key !== STORAGE_KEY || event.newValue === null) return;
  const result = parseStored(event.newValue);
  if (!result.ok) return;
  history = createHistory(result.board);
  dismissToast('undo');
  render();
  modals.refreshColumns();
  showToast('Updated with changes from another tab. Undo history was cleared.', { key: 'sync' });
}

function init() {
  const loaded = loadBoard();
  const initial = {
    ok: () => loaded.board,
    empty: () => createDemoBoard(new Date()),
    damaged: () => createBoard(),
  }[loaded.status]();
  history = createHistory(initial);

  modals = initModals({ getBoard, createId, readFile: readBackupFile, handlers });
  initTheme();
  initToolbar();
  initFilters(changeFilters);
  initDragAndDrop(byId('board'), {
    onDrop: (taskId, columnId, neighbours) => attempt(() => placeTask(taskId, columnId, neighbours)),
  });
  initShortcuts({
    newTask: () => modals.openTask(null),
    focusSearch: () => byId('filter-search').focus(),
    showShortcuts: () => modals.openShortcuts(),
    clearFilters: () => hasActiveFilters(filters) && changeFilters(EMPTY_FILTERS),
    undo: undoChange,
    redo: redoChange,
  });
  window.addEventListener('storage', handleStorageEvent);
  // Due dates and time in column change overnight in a tab that stays open.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && localDayNumber(new Date()) !== renderedDay) render();
  });

  render();
  if (loaded.status === 'empty') showSaveWarning(!saveBoard(initial));
  if (loaded.status === 'damaged') {
    // The damaged data also stays in place until the first change is saved.
    showToast('Your saved board could not be read, so an empty board is open. Download the damaged copy to keep it.', {
      key: 'recovery',
      isError: true,
      isLasting: true,
      action: { label: 'Download', onClick: () => downloadJson(loaded.raw, 'kanban-damaged-copy') },
    });
  }
}

init();
