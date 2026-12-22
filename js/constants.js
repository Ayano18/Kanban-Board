// Shared constants. Pure data only: no document or window access.

export const SCHEMA_VERSION = 2;

export const STORAGE_KEY = 'kanban-board-static:board';
export const RECOVERY_KEY = 'kanban-board-static:recovery';
export const THEME_KEY = 'kanban-board-static:theme';
export const DESIGN_KEY = 'kanban-board-static:design';

// Each ID matches a data-design block in css/designs.css. The first is the default.
export const DESIGNS = Object.freeze([
  { id: 'default', name: 'Default', description: 'Neutral grays with color only where it matters.' },
  { id: 'minimal', name: 'Minimal', description: 'White background and thin lines.' },
  { id: 'classic', name: 'Classic', description: 'A blue board with gray lists and white cards.' },
  { id: 'compact', name: 'Compact', description: 'Fits more tasks. Descriptions show when you open a task.' },
  { id: 'contrast', name: 'High contrast', description: 'Strong borders and larger text.' },
]);

export const MAX_HISTORY = 50;
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

export const DEFAULT_WIP_LIMIT = null; // null means unlimited
export const MAX_WIP_LIMIT = 999;

export const STUCK_DAYS = 3;
export const DUE_SOON_DAYS = 3;

export const DEFAULT_COLUMNS = Object.freeze([
  Object.freeze({ id: 'todo', name: 'To Do', wipLimit: DEFAULT_WIP_LIMIT, isDone: false }),
  Object.freeze({ id: 'in-progress', name: 'In Progress', wipLimit: DEFAULT_WIP_LIMIT, isDone: false }),
  Object.freeze({ id: 'in-review', name: 'In Review', wipLimit: DEFAULT_WIP_LIMIT, isDone: false }),
  Object.freeze({ id: 'done', name: 'Done', wipLimit: DEFAULT_WIP_LIMIT, isDone: true }),
]);

export const PRIORITIES = Object.freeze(['low', 'medium', 'high', 'urgent']);
export const DEFAULT_PRIORITY = 'medium';

export const LABELS = Object.freeze([
  'Bug',
  'Feature',
  'Design',
  'Docs',
  'Research',
  'Testing',
  'Chore',
  'Refactor',
]);

export const DUE_STATUSES = Object.freeze(['overdue', 'today', 'soon', 'later', 'done', 'none']);

export const LIMITS = Object.freeze({
  id: 100,
  title: 120,
  description: 2000,
  columnName: 40,
  label: 30,
  labelsPerTask: 10,
  subtaskText: 200,
  subtasksPerTask: 50,
  blockedReason: 200,
  sprintName: 60,
  sprintGoal: 200,
  columns: 20,
  tasks: 1000,
});
