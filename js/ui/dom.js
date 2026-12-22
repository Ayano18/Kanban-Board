// Small DOM helpers. Text always goes through text nodes, so user input can
// never be interpreted as HTML.

export const byId = (id) => document.getElementById(id);

/**
 * Creates an element. Props: class, text, dataset, on (event listeners), and
 * anything else as an attribute (true for a bare attribute, false or null to skip).
 */
export function el(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') element.className = value;
    else if (key === 'text') element.textContent = value;
    else if (key === 'dataset') Object.assign(element.dataset, value);
    else if (key === 'on') {
      for (const [type, listener] of Object.entries(value)) element.addEventListener(type, listener);
    } else element.setAttribute(key, value === true ? '' : value);
  }
  element.append(...children.filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}

export const icon = (name) => el('i', { class: `bi bi-${name}`, 'aria-hidden': 'true' });

export const chip = (text, { color = '', iconName = null } = {}) =>
  el('span', { class: `chip ${color && `chip-${color}`}`.trim() }, iconName && icon(iconName), text);

/** Fills a select with [value, label] pairs and keeps the choice when possible. */
export function setOptions(select, pairs, value = select.value) {
  select.replaceChildren(...pairs.map(([id, label]) => el('option', { value: id, text: label })));
  select.value = pairs.some(([id]) => id === value) ? value : pairs[0]?.[0];
}

export const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

// ---------------------------------------------------------------------------
// Focus. Redrawing replaces elements, so focus is remembered by a stable key
// (data-focus-key) plus the column it was in.
// ---------------------------------------------------------------------------

/** Remembers the focused control, or its menu button when it is a menu item. */
export function captureFocus() {
  const active = document.activeElement;
  if (!active || active === document.body) return null;
  const owner = active.closest('.dropdown-menu')
    ? active.closest('.dropdown').querySelector('[data-focus-key]')
    : active;
  return {
    element: owner,
    key: owner?.dataset.focusKey,
    columnId: owner?.closest('[data-column-id]')?.dataset.columnId,
  };
}

const findByKey = (key) => key && document.querySelector(`[data-focus-key="${CSS.escape(key)}"]`);

/** Restores focus, falling back to the same column when the control is gone. */
export function restoreFocus(saved) {
  if (!saved) return;
  const target =
    (saved.element?.isConnected && saved.element) ||
    findByKey(saved.key) ||
    (saved.columnId && findByKey(`add:${saved.columnId}`)) ||
    (saved.key && byId('board'));
  if (target && target !== document.activeElement) target.focus({ preventScroll: true });
}
