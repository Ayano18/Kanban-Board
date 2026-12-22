// Global keyboard shortcuts. They are ignored while typing, and while a
// dialog or menu is open, where Bootstrap already handles Esc.

const isTyping = (target) =>
  target instanceof Element && (target.isContentEditable || target.closest('input, textarea, select') !== null);

const hasOpenLayer = () => document.querySelector('.modal.show, .dropdown-menu.show') !== null;

export function initShortcuts(actions) {
  const plainKeys = {
    n: actions.newTask,
    '/': actions.focusSearch,
    '?': actions.showShortcuts,
    escape: actions.clearFilters,
  };

  function findAction(event) {
    const key = event.key.toLowerCase();
    if (event.altKey) return null;
    if (event.ctrlKey || event.metaKey) {
      if (key === 'z') return event.shiftKey ? actions.redo : actions.undo;
      return key === 'y' && event.ctrlKey ? actions.redo : null;
    }
    return plainKeys[key] ?? null;
  }

  // Capturing on window runs before Bootstrap's document listener closes a menu
  // on Esc, so the same key press does not also clear the filters.
  window.addEventListener(
    'keydown',
    (event) => {
      if (isTyping(event.target) || hasOpenLayer()) return;
      const action = findAction(event);
      if (!action) return;
      event.preventDefault();
      if (!event.repeat || event.ctrlKey || event.metaKey) action();
    },
    { capture: true },
  );
}
