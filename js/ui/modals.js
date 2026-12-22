// All dialogs. Save handlers throw an Error with a readable message when the
// input is invalid, and the dialog shows that message and stays open.

import { DEFAULT_PRIORITY, DESIGNS, LABELS, LIMITS, PRIORITIES } from '../constants.js';
import {
  addSubtask,
  deleteSubtask,
  getColumn,
  getColumnTasks,
  getSubtaskProgress,
  getTask,
  toggleSubtask,
  toIsoDate,
} from '../boardState.js';
import { byId, capitalize, captureFocus, el, icon, restoreFocus, setOptions } from './dom.js';

const MAX_LENGTHS = {
  'task-title': LIMITS.title,
  'task-description': LIMITS.description,
  'task-blocked': LIMITS.blockedReason,
  'subtask-input': LIMITS.subtaskText,
  'column-name': LIMITS.columnName,
  'sprint-name': LIMITS.sprintName,
  'sprint-goal': LIMITS.sprintGoal,
};

const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;
const columnOptions = (columns) => columns.map((column) => [column.id, column.name]);

function setError(modalId, message) {
  const box = byId(modalId).querySelector('[data-error]');
  box.textContent = message ?? '';
  box.hidden = !message;
  if (message) box.scrollIntoView({ block: 'nearest' });
}

function open(modalId, focusId) {
  const modal = byId(modalId);
  const focus = captureFocus();
  modal.addEventListener('shown.bs.modal', () => focusId && byId(focusId).focus(), { once: true });
  modal.addEventListener('hidden.bs.modal', () => restoreFocus(focus), { once: true });
  window.bootstrap.Modal.getOrCreateInstance(modal).show();
}

const close = (modalId) => window.bootstrap.Modal.getInstance(byId(modalId))?.hide();

/** Runs a save handler, then closes the dialog or shows what went wrong. */
function attempt(modalId, save) {
  try {
    save();
  } catch (error) {
    setError(modalId, error.message);
    return;
  }
  close(modalId);
}

function onSubmit(formId, modalId, save) {
  byId(formId).addEventListener('submit', (event) => {
    event.preventDefault();
    attempt(modalId, save);
  });
}

/** Date and number inputs report an empty value for incomplete input. */
function readTypedInput(id, name) {
  const input = byId(id);
  if (input.validity.badInput) throw new Error(`${name} is incomplete or invalid.`);
  return input.value || null;
}

export function initModals({ getBoard, createId, readFile, handlers }) {
  for (const [id, max] of Object.entries(MAX_LENGTHS)) byId(id).maxLength = max;

  // ----- Task -----

  let editingTaskId = null;
  let draft = { subtasks: [] };
  let initialFields = {};

  function renderLabelOptions(selected) {
    const labels = [...new Set([...LABELS, ...selected])];
    byId('task-labels').replaceChildren(
      ...labels.flatMap((label, index) => {
        const input = el('input', {
          type: 'checkbox',
          class: 'btn-check',
          id: `task-label-${index}`,
          value: label,
          autocomplete: 'off',
        });
        input.checked = selected.includes(label);
        return [input, el('label', { class: 'btn btn-sm', for: input.id, text: label })];
      }),
    );
  }

  function renderSubtasks() {
    byId('subtask-list').replaceChildren(
      ...draft.subtasks.map((subtask, index) => {
        const input = el('input', {
          type: 'checkbox',
          class: 'form-check-input',
          id: `subtask-${index}`,
          on: {
            change: () => {
              draft = toggleSubtask(draft, subtask.id);
              renderSubtaskProgress();
            },
          },
        });
        input.checked = subtask.done;
        return el(
          'li',
          {},
          el(
            'div',
            { class: 'form-check' },
            input,
            el('label', { class: 'form-check-label', for: input.id, text: subtask.text }),
          ),
          el(
            'button',
            {
              type: 'button',
              class: 'btn btn-sm btn-tool',
              'aria-label': `Delete subtask ${subtask.text}`,
              on: {
                click: () => {
                  draft = deleteSubtask(draft, subtask.id);
                  renderSubtasks();
                  byId('subtask-input').focus();
                },
              },
            },
            icon('trash3'),
          ),
        );
      }),
    );
    renderSubtaskProgress();
  }

  function renderSubtaskProgress() {
    const { done, total } = getSubtaskProgress(draft);
    byId('subtask-progress').textContent = total ? `(${done}/${total})` : '';
  }

  /** Adds typed subtask text. Returns false when there was nothing to add. */
  function addTypedSubtask() {
    const input = byId('subtask-input');
    if (!input.value.trim()) return false;
    draft = addSubtask(draft, input.value, { id: createId() });
    input.value = '';
    renderSubtasks();
    return true;
  }

  function tryAddSubtask() {
    try {
      if (addTypedSubtask()) setError('task-modal', null);
    } catch (error) {
      setError('task-modal', error.message);
    }
    byId('subtask-input').focus();
  }

  const readTaskForm = () => ({
    title: byId('task-title').value,
    description: byId('task-description').value,
    columnId: byId('task-column').value,
    priority: byId('task-priority').value,
    dueDate: readTypedInput('task-due', 'Due date'),
    labels: [...byId('task-labels').querySelectorAll('input:checked')].map((input) => input.value),
    blockedReason: byId('task-blocked').value,
    subtasks: draft.subtasks,
  });

  function openTask(taskId, columnId) {
    const board = getBoard();
    const task = taskId ? getTask(board, taskId) : null;
    editingTaskId = task?.id ?? null;
    draft = { subtasks: task?.subtasks ?? [] };

    setError('task-modal', null);
    byId('task-modal-title').textContent = task ? 'Edit task' : 'New task';
    byId('task-delete').hidden = !task;
    byId('task-title').value = task?.title ?? '';
    byId('task-description').value = task?.description ?? '';
    setOptions(byId('task-column'), columnOptions(board.columns), task?.columnId ?? columnId ?? '');
    byId('task-priority').value = task?.priority ?? DEFAULT_PRIORITY;
    byId('task-due').value = task?.dueDate ?? '';
    byId('task-blocked').value = task?.blockedReason ?? '';
    byId('subtask-input').value = '';
    renderLabelOptions(task?.labels ?? []);
    renderSubtasks();
    initialFields = readTaskForm();
    open('task-modal', 'task-title');
  }

  setOptions(
    byId('task-priority'),
    PRIORITIES.map((priority) => [priority, capitalize(priority)]),
    DEFAULT_PRIORITY,
  );
  byId('subtask-add').addEventListener('click', tryAddSubtask);
  byId('subtask-input').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    tryAddSubtask();
  });
  byId('task-delete').addEventListener('click', () =>
    attempt('task-modal', () => handlers.deleteTask(editingTaskId)),
  );
  onSubmit('task-form', 'task-modal', () => {
    addTypedSubtask();
    const fields = readTaskForm();
    if (!editingTaskId) {
      handlers.createTask(fields);
      return;
    }
    // Only changed fields are sent, so an edit made in another tab survives.
    const changes = Object.fromEntries(
      Object.entries(fields).filter(
        ([key, value]) => JSON.stringify(value) !== JSON.stringify(initialFields[key]),
      ),
    );
    handlers.updateTask(editingTaskId, changes);
  });

  // ----- Column -----

  let editingColumnId = null;

  function openColumn(columnId = null) {
    const column = columnId ? getColumn(getBoard(), columnId) : null;
    editingColumnId = column?.id ?? null;
    setError('column-modal', null);
    byId('column-modal-title').textContent = column ? 'Edit column' : 'Add column';
    byId('column-name').value = column?.name ?? '';
    byId('column-wip').value = column?.wipLimit ?? '';
    byId('column-done').checked = column?.isDone ?? false;
    open('column-modal', 'column-name');
  }

  onSubmit('column-form', 'column-modal', () =>
    handlers.saveColumn(editingColumnId, {
      name: byId('column-name').value,
      wipLimit: readTypedInput('column-wip', 'WIP limit'),
      isDone: byId('column-done').checked,
    }),
  );

  // ----- Delete column -----

  let deletingColumnId = null;

  function openDeleteColumn(columnId) {
    const board = getBoard();
    const column = getColumn(board, columnId);
    deletingColumnId = columnId;
    setError('delete-column-modal', null);
    byId('delete-column-text').textContent =
      `"${column.name}" has ${count(getColumnTasks(board, columnId).length, 'task')}. What should happen to them?`;
    setOptions(
      byId('delete-column-target'),
      columnOptions(board.columns.filter((item) => item.id !== columnId)),
      '',
    );
    byId('delete-column-move').checked = true;
    open('delete-column-modal', 'delete-column-move');
  }

  byId('delete-column-target').addEventListener('change', () => {
    byId('delete-column-move').checked = true;
  });
  onSubmit('delete-column-form', 'delete-column-modal', () =>
    handlers.deleteColumn(
      deletingColumnId,
      byId('delete-column-move').checked
        ? { moveTasksTo: byId('delete-column-target').value }
        : { deleteTasks: true },
    ),
  );

  // ----- Sprint -----

  function openSprint() {
    const { sprint } = getBoard();
    const now = new Date();
    setError('sprint-modal', null);
    byId('sprint-modal-title').textContent = sprint ? 'Edit sprint' : 'Set up a sprint';
    byId('sprint-remove').hidden = !sprint;
    byId('sprint-name').value = sprint?.name ?? '';
    byId('sprint-goal').value = sprint?.goal ?? '';
    byId('sprint-start').value = sprint?.startDate ?? toIsoDate(now);
    byId('sprint-end').value = sprint?.endDate ?? toIsoDate(now, 13);
    open('sprint-modal', 'sprint-name');
  }

  byId('sprint-remove').addEventListener('click', () =>
    attempt('sprint-modal', () => handlers.saveSprint(null)),
  );
  onSubmit('sprint-form', 'sprint-modal', () =>
    handlers.saveSprint({
      name: byId('sprint-name').value,
      goal: byId('sprint-goal').value,
      startDate: readTypedInput('sprint-start', 'Start date'),
      endDate: readTypedInput('sprint-end', 'End date'),
    }),
  );

  // ----- Import -----

  let pendingImport = null;

  function resetImport() {
    pendingImport = null;
    byId('import-submit').disabled = true;
    byId('import-summary').textContent = '';
    setError('import-modal', null);
  }

  function openImport() {
    resetImport();
    byId('import-file').value = '';
    open('import-modal', 'import-file');
  }

  byId('import-file').addEventListener('change', async (event) => {
    resetImport();
    const [file] = event.target.files;
    if (!file) return;
    const result = await readFile(file);
    if (event.target.files[0] !== file) return; // Another file was chosen meanwhile.
    if (!result.ok) {
      setError('import-modal', `${result.error} Your board has not changed.`);
      return;
    }
    pendingImport = result.board;
    byId('import-summary').textContent =
      `This backup has ${count(result.board.tasks.length, 'task')} in ${count(result.board.columns.length, 'column')}. ` +
      `It will replace your current board, which has ${count(getBoard().tasks.length, 'task')}. You can undo this.`;
    byId('import-submit').disabled = false;
  });
  onSubmit('import-form', 'import-modal', () => {
    if (pendingImport) handlers.importBoard(pendingImport);
  });

  // ----- Design -----

  /** Previews carry the same attributes as the page, so they use each design's real colors. */
  function createDesignOption({ id, name, description }, theme) {
    const column = (cards) =>
      el('span', { class: 'preview-column' }, ...Array.from({ length: cards }, () => el('span', { class: 'preview-card' })));
    return el(
      'label',
      { class: 'design-option' },
      el('input', { type: 'radio', name: 'design', value: id }),
      el(
        'span',
        { class: 'design-preview', 'aria-hidden': 'true', dataset: { design: id, bsTheme: theme } },
        el('span', { class: 'preview-header' }),
        el('span', { class: 'preview-board' }, column(3), column(2), column(1)),
      ),
      el('span', { class: 'design-name' }, name, icon('check-lg')),
      el('span', { class: 'design-description', text: description }),
    );
  }

  function openDesigns() {
    const { design, bsTheme } = document.documentElement.dataset;
    byId('design-options').replaceChildren(...DESIGNS.map((item) => createDesignOption(item, bsTheme)));
    const selected = byId('design-options').querySelector(`input[value="${design}"]`);
    selected.checked = true;
    selected.id = 'design-selected';
    open('design-modal', 'design-selected');
  }

  byId('design-options').addEventListener('change', (event) => handlers.chooseDesign(event.target.value));

  // ----- Confirmation, standup and shortcuts -----

  let onConfirm = null;

  function openConfirm({ title, text, acceptLabel, isDanger = false, onAccept }) {
    onConfirm = onAccept;
    byId('confirm-title').textContent = title;
    byId('confirm-text').textContent = text;
    const accept = byId('confirm-accept');
    accept.textContent = acceptLabel;
    accept.className = `btn ${isDanger ? 'btn-danger' : 'btn-primary'}`;
    open('confirm-modal', 'confirm-accept');
  }

  byId('confirm-accept').addEventListener('click', () => {
    onConfirm?.();
    close('confirm-modal');
  });

  function openStandup(text) {
    byId('standup-text').value = text;
    open('standup-modal', 'standup-text');
    byId('standup-text').select();
  }

  return {
    openTask,
    openColumn,
    openDeleteColumn,
    openSprint,
    openImport,
    openConfirm,
    openStandup,
    openDesigns,
    openShortcuts: () => open('shortcuts-modal'),
    /** Updates the open task form's column list after the board changed elsewhere. */
    refreshColumns: () => setOptions(byId('task-column'), columnOptions(getBoard().columns)),
  };
}
