// Draws columns and cards.

import {
  classifyDueDate,
  formatIsoDate,
  getColumnTasks,
  getSubtaskProgress,
  isWipExceeded,
} from '../boardState.js';
import { getDaysInColumn, isBlocked, isStuck } from '../insights.js';
import { byId, capitalize, captureFocus, chip, el, icon, restoreFocus } from './dom.js';

// Color marks what needs attention. Routine details stay gray.
const PRIORITY_STYLE = {
  low: { iconName: 'chevron-down' },
  medium: { iconName: 'dash-lg' },
  high: { iconName: 'chevron-up', color: 'amber' },
  urgent: { iconName: 'chevron-double-up', color: 'red' },
};

const DUE_STYLE = {
  overdue: { color: 'red', iconName: 'calendar-x', describe: (date) => `Overdue, ${date}` },
  today: { color: 'amber', iconName: 'calendar-event', describe: () => 'Due today' },
  soon: { color: '', iconName: 'calendar-event', describe: (date) => `Due ${date}` },
  later: { color: '', iconName: 'calendar', describe: (date) => `Due ${date}` },
  done: { color: '', iconName: 'calendar-check', describe: (date) => `Due ${date}` },
};

const menuItem = (label, iconName, onClick, props = {}) =>
  el(
    'li',
    {},
    el('button', { type: 'button', class: 'dropdown-item', on: { click: onClick }, ...props }, icon(iconName), label),
  );
const menuDivider = () => el('li', {}, el('hr', { class: 'dropdown-divider' }));

/** The fixed strategy keeps menus from being clipped by the scrolling board. */
function createMenu({ label, focusKey, className = '' }, items) {
  return el(
    'div',
    { class: `dropdown ${className}`.trim() },
    el(
      'button',
      {
        type: 'button',
        class: 'btn btn-sm btn-tool',
        'data-bs-toggle': 'dropdown',
        'data-bs-popper-config': '{"strategy":"fixed"}',
        'aria-expanded': 'false',
        'aria-label': label,
        dataset: { focusKey },
      },
      icon('three-dots'),
    ),
    el('ul', { class: 'dropdown-menu dropdown-menu-end' }, ...items),
  );
}

function createTaskMenu(task, board, position, visibleCount, actions) {
  const moves = board.columns
    .filter((column) => column.id !== task.columnId)
    .map((column) => menuItem(column.name, 'arrow-right', () => actions.moveTask(task.id, column.id)));
  return createMenu(
    { label: `Move or delete ${task.title}`, focusKey: `menu:${task.id}`, className: 'task-menu' },
    [
      moves.length > 0 && el('li', {}, el('h4', { class: 'dropdown-header', text: 'Move to' })),
      ...moves,
      moves.length > 0 && menuDivider(),
      menuItem('Move up', 'arrow-up', () => actions.shiftTask(task.id, -1), { disabled: position === 0 }),
      menuItem('Move down', 'arrow-down', () => actions.shiftTask(task.id, 1), {
        disabled: position === visibleCount - 1,
      }),
      menuDivider(),
      menuItem('Delete task', 'trash3', () => actions.deleteTask(task.id)),
    ],
  );
}

function createTaskChips(task, board, isDone, now) {
  const { iconName, color } = PRIORITY_STYLE[task.priority];
  const chips = [chip(capitalize(task.priority), { iconName, color: isDone ? '' : color })];

  if (task.dueDate) {
    const style = DUE_STYLE[classifyDueDate(task.dueDate, { now, isDone })];
    chips.push(chip(style.describe(formatIsoDate(task.dueDate, now)), style));
  }
  if (isStuck(board, task, now)) {
    chips.push(chip(`${getDaysInColumn(task, now)} days in column`, { color: 'amber', iconName: 'hourglass-split' }));
  }
  const { done, total } = getSubtaskProgress(task);
  if (total > 0) {
    const badge = chip(`${done}/${total}`, { iconName: 'check2-square' });
    badge.append(el('span', { class: 'visually-hidden', text: ' subtasks done' }));
    chips.push(badge);
  }
  chips.push(
    ...task.labels.map((label) => {
      const badge = chip(label);
      badge.classList.add('chip-label');
      return badge;
    }),
  );
  return el('div', { class: 'task-chips' }, ...chips);
}

function createCard(task, column, board, position, visibleCount, now, actions) {
  const open = () => actions.editTask(task.id);
  return el(
    'li',
    {
      class: `task-card${column.isDone ? ' is-done' : ''}`,
      draggable: 'true',
      dataset: { taskId: task.id },
      on: {
        click: (event) => {
          if (!event.target.closest('.dropdown')) open();
        },
      },
    },
    el(
      'div',
      { class: 'task-top' },
      // A span, because Firefox does not start a drag from a button.
      el('span', {
        class: 'task-title',
        role: 'button',
        tabindex: '0',
        text: task.title,
        dataset: { focusKey: `task:${task.id}` },
        on: {
          keydown: (event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            open();
          },
        },
      }),
      createTaskMenu(task, board, position, visibleCount, actions),
    ),
    task.description && el('p', { class: 'task-description', text: task.description }),
    isBlocked(board, task) &&
      el('p', { class: 'task-blocked' }, icon('slash-circle'), ` Blocked: ${task.blockedReason}`),
    createTaskChips(task, board, column.isDone, now),
  );
}

function createColumn(column, index, board, visibleIds, isFiltered, now, actions) {
  const tasks = getColumnTasks(board, column.id);
  const visible = tasks.filter((task) => visibleIds.has(task.id));
  const isOver = isWipExceeded(column, tasks.length);
  const titleId = `column-title-${index}`;

  const limitText = column.wipLimit === null ? '' : ` / ${column.wipLimit}`;
  const countText = isFiltered ? `${visible.length} of ${tasks.length}${limitText}` : `${tasks.length}${limitText}`;
  const count = chip(countText, { color: isOver ? 'amber' : '' });
  count.classList.add('column-count');
  count.append(
    el('span', {
      class: 'visually-hidden',
      text: column.wipLimit === null ? ' tasks' : ` tasks, limit ${column.wipLimit}`,
    }),
  );

  let emptyText = 'No tasks';
  if (isFiltered && tasks.length > 0) emptyText = 'No tasks match the filters';
  else if (board.tasks.length === 0 && index === 0) emptyText = 'No tasks yet. Add one below.';

  return el(
    'section',
    {
      class: `board-column${isOver ? ' is-over-limit' : ''}`,
      'aria-labelledby': titleId,
      dataset: { columnId: column.id },
    },
    el(
      'div',
      { class: 'column-header' },
      el('h2', { class: 'column-title', id: titleId, text: column.name }),
      count,
      createMenu({ label: `Options for ${column.name}`, focusKey: `column:${column.id}` }, [
        menuItem('Edit column', 'pencil', () => actions.editColumn(column.id)),
        menuItem('Move left', 'arrow-left', () => actions.moveColumn(column.id, -1), { disabled: index === 0 }),
        menuItem('Move right', 'arrow-right', () => actions.moveColumn(column.id, 1), {
          disabled: index === board.columns.length - 1,
        }),
        menuDivider(),
        menuItem('Delete column', 'trash3', () => actions.deleteColumn(column.id), {
          disabled: board.columns.length === 1,
        }),
      ]),
    ),
    isOver &&
      el(
        'p',
        { class: 'chip chip-amber column-warning' },
        icon('exclamation-triangle'),
        `${tasks.length - column.wipLimit} over the limit`,
      ),
    el(
      'ul',
      { class: 'card-list', 'aria-labelledby': titleId },
      ...(visible.length
        ? visible.map((task, position) =>
            createCard(task, column, board, position, visible.length, now, actions),
          )
        : [el('li', { class: 'empty-state', text: emptyText })]),
    ),
    el(
      'button',
      {
        type: 'button',
        class: 'btn btn-tool add-task',
        'aria-label': `Add task to ${column.name}`,
        dataset: { focusKey: `add:${column.id}` },
        on: { click: () => actions.addTask(column.id) },
      },
      icon('plus-lg'),
      ' Add task',
    ),
  );
}

/** Redraws the board, keeping scroll position and keyboard focus. */
export function renderBoard({ board, visibleIds, isFiltered, now, actions }) {
  const container = byId('board');
  const focus = container.contains(document.activeElement) ? captureFocus() : null;
  const { scrollLeft } = container;
  const { scrollY } = window;

  for (const toggle of container.querySelectorAll('[data-bs-toggle="dropdown"]')) {
    window.bootstrap?.Dropdown.getInstance(toggle)?.dispose();
  }
  container.replaceChildren(
    ...board.columns.map((column, index) =>
      createColumn(column, index, board, visibleIds, isFiltered, now, actions),
    ),
  );

  container.scrollLeft = scrollLeft;
  window.scrollTo({ top: scrollY, behavior: 'instant' });
  restoreFocus(focus);
}
