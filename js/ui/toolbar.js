// Header, sprint summary, counts, filters, toasts and announcements.

import { DUE_STATUSES, LABELS, PRIORITIES } from '../constants.js';
import { EMPTY_FILTERS } from '../boardState.js';
import { byId, capitalize, captureFocus, chip, el, icon, restoreFocus, setOptions } from './dom.js';

const DUE_LABELS = {
  overdue: 'Overdue',
  today: 'Due today',
  soon: 'Due in 3 days',
  later: 'Due later',
  done: 'Done',
  none: 'No due date',
};

const FILTER_NAMES = { search: 'Search', priority: 'Priority', label: 'Label', due: 'Due' };
const describeFilter = (name, value) => {
  if (name === 'due') return DUE_LABELS[value];
  return name === 'priority' ? capitalize(value) : value;
};

// ---------------------------------------------------------------------------
// Sprint and counts
// ---------------------------------------------------------------------------

export function renderSprint(sprint, progress, onEdit) {
  const container = byId('sprint');
  const focus = container.contains(document.activeElement) ? captureFocus() : null;
  const editButton = (label, className, ...content) =>
    el(
      'button',
      { type: 'button', class: className, 'aria-label': label, dataset: { focusKey: 'sprint' }, on: { click: onEdit } },
      ...content,
    );

  if (!sprint) {
    container.replaceChildren(
      editButton('Set up a sprint', 'btn btn-tool ps-0', icon('flag'), ' Set up a sprint'),
    );
  } else {
    container.replaceChildren(
      el(
        'div',
        { class: 'sprint-heading' },
        el('h2', { class: 'sprint-name', text: sprint.name }),
        chip(progress.timeText, { color: progress.phase === 'ended' ? 'red' : '', iconName: 'clock' }),
        editButton('Edit sprint', 'btn btn-sm btn-tool', icon('pencil')),
      ),
      sprint.goal ? el('p', { class: 'sprint-goal', text: sprint.goal }) : '',
      el(
        'div',
        { class: 'sprint-progress' },
        el(
          'div',
          {
            class: 'progress',
            role: 'progressbar',
            'aria-label': 'Sprint progress',
            'aria-valuemin': '0',
            'aria-valuemax': '100',
            'aria-valuenow': String(progress.percent),
          },
          createProgressBar(progress.percent),
        ),
        el('span', { text: `${progress.done} of ${progress.total} done` }),
      ),
    );
  }
  restoreFocus(focus);
}

function createProgressBar(percent) {
  const bar = el('div', { class: 'progress-bar' });
  bar.style.width = `${percent}%`;
  return bar;
}

export function renderStats({ visible, total, overdue, done, stuck, blocked }) {
  const items = [
    chip(visible === total ? `${total} ${total === 1 ? 'task' : 'tasks'}` : `${visible} of ${total} shown`),
    chip(`${overdue} overdue`, { color: overdue ? 'red' : '', iconName: 'calendar-x' }),
    chip(`${blocked} blocked`, { color: blocked ? 'red' : '', iconName: 'slash-circle' }),
    chip(`${stuck} stuck`, { color: stuck ? 'amber' : '', iconName: 'hourglass-split' }),
    chip(`${done} done`, { iconName: 'check-lg' }),
  ];
  byId('stats').replaceChildren(...items.map((item) => el('li', {}, item)));
}

// ---------------------------------------------------------------------------
// Filters
// ---------------------------------------------------------------------------

export function initFilters(onChange) {
  setOptions(byId('filter-priority'), [
    ['', 'Priority'],
    ...PRIORITIES.map((priority) => [priority, capitalize(priority)]),
  ]);
  setOptions(byId('filter-due'), [
    ['', 'Due date'],
    ...DUE_STATUSES.map((status) => [status, DUE_LABELS[status]]),
  ]);
  for (const name of Object.keys(EMPTY_FILTERS)) {
    byId(`filter-${name}`).addEventListener('input', (event) => onChange({ [name]: event.target.value }));
  }
}

export function renderFilters(filters, board, onChange) {
  const inUse = board.tasks.flatMap((task) => task.labels);
  const labels = [...new Set([...LABELS, ...inUse, filters.label])].filter(Boolean);
  setOptions(
    byId('filter-label'),
    [['', 'Label'], ...labels.map((label) => [label, label])],
    filters.label,
  );
  for (const [name, value] of Object.entries(filters)) {
    const input = byId(`filter-${name}`);
    if (input.value !== value) input.value = value;
  }

  const container = byId('filter-chips');
  const hadFocus = container.contains(document.activeElement);
  const active = Object.entries(filters).filter(([, value]) => value.trim());
  const chips = active.map(([name, value]) => {
    const text = `${FILTER_NAMES[name]}: ${describeFilter(name, value)}`;
    return el(
      'button',
      {
        type: 'button',
        class: 'chip chip-blue',
        'aria-label': `Remove filter ${text}`,
        on: { click: () => onChange({ [name]: '' }) },
      },
      text,
      icon('x-lg'),
    );
  });
  if (active.length > 1) {
    chips.push(
      el('button', {
        type: 'button',
        class: 'chip',
        text: 'Clear all',
        on: { click: () => onChange(EMPTY_FILTERS) },
      }),
    );
  }
  container.replaceChildren(...chips);
  if (hadFocus) (container.querySelector('button') ?? byId('filter-search')).focus();
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

export function syncHistoryButtons({ undo, redo }) {
  const focused = document.activeElement;
  byId('undo').disabled = !undo;
  byId('redo').disabled = !redo;
  // A button that turns disabled while focused would drop keyboard focus.
  if (focused === byId('undo') && !undo) byId(redo ? 'redo' : 'new-task').focus();
  if (focused === byId('redo') && !redo) byId(undo ? 'undo' : 'new-task').focus();
}

export function syncThemeButton(theme) {
  const button = byId('theme-toggle');
  const next = theme === 'dark' ? 'light' : 'dark';
  button.setAttribute('aria-label', `Switch to ${next} mode`);
  button.title = `Switch to ${next} mode`;
  button.replaceChildren(icon(next === 'dark' ? 'moon-stars' : 'sun'));
}

export const showSaveWarning = (isVisible) => {
  byId('save-warning').hidden = !isVisible;
};

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

/** Announces a change to screen readers without showing anything. */
export const announce = (text) => {
  byId('live-region').textContent = text;
};

export function dismissToast(key) {
  const toast = byId('toasts').querySelector(`[data-toast-key="${key}"]`);
  if (!toast) return;
  window.bootstrap.Toast.getInstance(toast)?.dispose();
  toast.remove();
}

/** Shows a message. A toast replaces an earlier one with the same key. */
export function showToast(text, { key = 'message', isError = false, isLasting = false, action = null } = {}) {
  dismissToast(key);
  const toast = el(
    'div',
    {
      class: 'toast',
      role: isError ? 'alert' : 'status',
      'aria-live': isError ? 'assertive' : 'polite',
      'aria-atomic': 'true',
      dataset: { toastKey: key },
      on: { 'hidden.bs.toast': () => toast.remove() },
    },
    el(
      'div',
      { class: 'd-flex align-items-center' },
      el('div', { class: 'toast-body flex-grow-1' }, isError && icon('exclamation-triangle'), isError && ' ', text),
      action &&
        el('button', {
          type: 'button',
          class: 'btn btn-sm btn-primary flex-shrink-0',
          text: action.label,
          on: { click: action.onClick },
        }),
      el('button', {
        type: 'button',
        class: 'btn-close flex-shrink-0 mx-2',
        'data-bs-dismiss': 'toast',
        'aria-label': 'Close message',
      }),
    ),
  );
  byId('toasts').append(toast);
  // No fade: Bootstrap throws when a toast is removed while it is still animating.
  new window.bootstrap.Toast(toast, {
    animation: false,
    autohide: !isLasting,
    delay: action ? 8000 : 5000,
  }).show();
}
