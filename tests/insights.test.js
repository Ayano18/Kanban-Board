import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createBoard, createTask, setSprint } from '../js/boardState.js';
import {
  buildStandup,
  getAttentionCounts,
  getDaysInColumn,
  getSprintProgress,
  isBlocked,
  isStuck,
} from '../js/insights.js';

const NOW = new Date(2026, 11, 23, 9, 0); // a Wednesday
const daysAgo = (days, hour = 9, from = NOW) =>
  new Date(from.getFullYear(), from.getMonth(), from.getDate() - days, hour);

function add(board, id, columnId, enteredAt, extra = {}) {
  return createTask(board, { title: id, columnId, ...extra }, { id, now: enteredAt });
}
const single = (columnId, enteredAt, extra) => {
  const board = add(createBoard(), 't', columnId, enteredAt, extra);
  return [board, board.tasks[0]];
};

describe('time in column', () => {
  it('counts local calendar days, not 24-hour periods', () => {
    const [, late] = single('in-progress', daysAgo(1, 23));
    assert.equal(getDaysInColumn(late, new Date(2026, 11, 23, 0, 5)), 1);
    const [, today] = single('in-progress', NOW);
    assert.equal(getDaysInColumn(today, NOW), 0);
  });

  it('never goes below zero when the clock was changed', () => {
    const [, task] = single('in-progress', daysAgo(-2));
    assert.equal(getDaysInColumn(task, NOW), 0);
  });

  it('marks a task as stuck from day 3', () => {
    assert.equal(isStuck(...single('in-progress', daysAgo(2)), NOW), false);
    assert.equal(isStuck(...single('in-progress', daysAgo(3)), NOW), true);
  });

  it('ignores the first column and done columns', () => {
    assert.equal(isStuck(...single('todo', daysAgo(30)), NOW), false);
    assert.equal(isStuck(...single('done', daysAgo(30)), NOW), false);
  });
});

describe('attention counts', () => {
  it('does not count finished tasks as blocked', () => {
    assert.equal(isBlocked(...single('todo', NOW, { blockedReason: 'Waiting' })), true);
    assert.equal(isBlocked(...single('done', NOW, { blockedReason: 'Waiting' })), false);
  });

  it('counts stuck and blocked tasks', () => {
    let board = add(createBoard(), 'a', 'in-progress', daysAgo(5), { blockedReason: 'Waiting' });
    board = add(board, 'b', 'in-review', daysAgo(4));
    board = add(board, 'c', 'todo', daysAgo(9));
    assert.deepEqual(getAttentionCounts(board, NOW), { stuck: 2, blocked: 1 });
  });
});

describe('sprint progress', () => {
  const progress = (startDate, endDate) =>
    getSprintProgress(setSprint(createBoard(), { name: 'S', goal: '', startDate, endDate }), NOW);

  it('describes the time left', () => {
    assert.equal(progress('2026-12-20', '2026-12-27').timeText, '4 days left');
    assert.equal(progress('2026-12-20', '2026-12-24').timeText, '1 day left');
    assert.equal(progress('2026-12-20', '2026-12-23').timeText, 'Ends today');
    assert.equal(progress('2026-12-10', '2026-12-22').timeText, 'Ended yesterday');
    assert.equal(progress('2026-12-10', '2026-12-20').timeText, 'Ended 3 days ago');
    assert.equal(progress('2026-12-24', '2026-12-30').timeText, 'Starts tomorrow');
    assert.equal(progress('2026-12-28', '2026-12-30').timeText, 'Starts in 5 days');
  });

  it('counts done tasks and handles an empty board', () => {
    assert.equal(progress('2026-12-20', '2026-12-27').percent, 0);
    let board = add(createBoard(), 'a', 'done', NOW);
    board = add(add(board, 'b', 'todo', NOW), 'c', 'todo', NOW);
    board = setSprint(board, { name: 'S', goal: '', startDate: '2026-12-20', endDate: '2026-12-27' });
    const result = getSprintProgress(board, NOW);
    assert.deepEqual([result.done, result.total, result.percent, result.phase], [1, 3, 33, 'active']);
  });

  it('returns null without a sprint', () => {
    assert.equal(getSprintProgress(createBoard(), NOW), null);
  });
});

describe('standup', () => {
  it('lists each section', () => {
    let board = add(createBoard(), 'Shipped', 'done', daysAgo(1));
    board = add(board, 'Older', 'done', daysAgo(2));
    board = add(board, 'Building', 'in-progress', daysAgo(1));
    board = add(board, 'Reviewing', 'in-review', daysAgo(5));
    board = add(board, 'Waiting', 'in-progress', daysAgo(1), { blockedReason: 'Needs API key' });
    board = add(board, 'Late', 'todo', daysAgo(1), { dueDate: '2026-12-21' });
    board = setSprint(board, { name: 'Sprint 7', goal: '', startDate: '2026-12-14', endDate: '2026-12-27' });
    assert.equal(
      buildStandup(board, NOW),
      [
        'Standup, Dec 23',
        'Sprint 7: 2 of 6 done, 4 days left',
        '',
        'Finished since Dec 22:',
        '- Shipped',
        '',
        'In progress:',
        '- Building (In Progress)',
        '- Reviewing (In Review, 5 days)',
        '',
        'Blocked:',
        '- Waiting: Needs API key',
        '',
        'Overdue:',
        '- Late (due Dec 21)',
      ].join('\n'),
    );
  });

  it('looks back to Friday on Saturday, Sunday and Monday', () => {
    const friday = new Date(2026, 11, 18, 16);
    const board = add(createBoard(), 'Friday work', 'done', friday);
    for (const day of [19, 20, 21]) {
      const text = buildStandup(board, new Date(2026, 11, day, 9));
      assert.match(text, /Finished since Dec 18:\n- Friday work/);
    }
    assert.match(buildStandup(board, new Date(2026, 11, 22, 9)), /Finished since Dec 21:\n- None/);
  });

  it('keeps multi-line titles on one line', () => {
    const board = add(createBoard(), 'Two\nlines', 'in-progress', NOW);
    assert.match(buildStandup(board, NOW), /- Two lines \(In Progress\)/);
  });
});
