// Sample sprint shown on the first visit. Pure: every date is relative to now.

import { createBoard, createTask, setSprint, toIsoDate, updateColumn } from './boardState.js';

const DEMO_TASKS = [
  {
    columnId: 'todo', title: 'Write onboarding guide', priority: 'medium', labels: ['Docs'],
    description: 'Cover account setup, inviting teammates and the first project.',
    due: 6, daysInColumn: 2,
    subtasks: ['Outline the main steps', 'Add screenshots', 'Ask a new teammate to try it'],
  },
  {
    columnId: 'todo', title: 'Compare email delivery services', priority: 'low', labels: ['Research'],
    description: 'Look at free tiers, delivery reports and setup effort.', due: null, daysInColumn: 6,
  },
  {
    columnId: 'todo', title: 'Fix password reset link on mobile', priority: 'urgent', labels: ['Bug'],
    description: 'The link opens a blank page in Safari on iPhone.', due: -1, daysInColumn: 1,
  },
  {
    columnId: 'in-progress', title: 'Build the search results page', priority: 'high', labels: ['Feature'],
    description: 'Show matches grouped by project, with a clear empty state.', due: 2, daysInColumn: 1,
    subtasks: ['Result list', 'Empty state', 'Keyboard navigation', 'Loading state'], done: 2,
  },
  {
    columnId: 'in-progress', title: 'Connect the payment sandbox', priority: 'high', labels: ['Feature', 'Testing'],
    description: 'Run test payments end to end before the demo.', due: 3, daysInColumn: 4,
    blockedReason: 'Waiting for sandbox access from the payment provider',
    subtasks: ['Request access', 'Test a successful payment', 'Test a declined card'], done: 1,
  },
  {
    columnId: 'in-progress', title: 'Refresh dashboard icons', priority: 'low', labels: ['Design'],
    description: '', due: null, daysInColumn: 0,
  },
  {
    columnId: 'in-review', title: 'Speed up the project list', priority: 'medium', labels: ['Refactor'],
    description: 'Load projects in pages instead of all at once.', due: 0, daysInColumn: 5,
    subtasks: ['Measure current load time', 'Add paging', 'Measure again'], done: 3,
  },
  {
    columnId: 'done', title: 'Set up automated tests', priority: 'medium', labels: ['Testing', 'Chore'],
    description: 'Tests run on every push and pull request.', due: -2, daysInColumn: 1,
    subtasks: ['Add the workflow', 'Show the status badge'], done: 2,
  },
  {
    columnId: 'done', title: 'Agree on the sprint goal', priority: 'high', labels: ['Chore'],
    description: '', due: -4, daysInColumn: 4,
  },
];

export function createDemoBoard(now) {
  let board = updateColumn(createBoard(), 'in-progress', { wipLimit: 2 });
  board = setSprint(board, {
    name: 'Sprint 12',
    goal: 'New customers can find a project and pay without help',
    startDate: toIsoDate(now, -5),
    endDate: toIsoDate(now, 4),
  });
  return DEMO_TASKS.reduce((current, demo, index) => {
    const { due, daysInColumn, subtasks = [], done = 0, ...fields } = demo;
    const entered = new Date(now);
    entered.setDate(entered.getDate() - daysInColumn);
    return createTask(
      current,
      {
        ...fields,
        dueDate: due === null ? null : toIsoDate(now, due),
        subtasks: subtasks.map((text, i) => ({ id: `demo-${index + 1}-${i + 1}`, text, done: i < done })),
      },
      { id: `demo-${index + 1}`, now: entered },
    );
  }, board);
}
