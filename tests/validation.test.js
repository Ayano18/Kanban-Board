import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getSizeError, migrate, parseBackup, validateBoard } from '../js/validation.js';
import { createDemoBoard } from '../js/demoData.js';
import { createBoard } from '../js/boardState.js';
import { getAttentionCounts } from '../js/insights.js';
import { LIMITS, MAX_IMPORT_BYTES } from '../js/constants.js';

const NOW = new Date(2026, 11, 23, 10, 0);
const demo = () => createDemoBoard(NOW);

/** Error message after changing a valid board. */
function errorAfter(change) {
  const board = structuredClone(demo());
  change(board);
  const result = parseBackup(JSON.stringify(board));
  assert.equal(result.ok, false, 'expected the backup to be rejected');
  return result.error;
}

describe('valid backups', () => {
  it('round-trips the demo board and an empty board unchanged', () => {
    for (const board of [demo(), createBoard()]) {
      assert.deepEqual(parseBackup(JSON.stringify(board, null, 2)), { ok: true, board });
    }
  });

  it('accepts a file that starts with a byte order mark', () => {
    assert.equal(parseBackup(`\uFEFF${JSON.stringify(demo())}`).ok, true);
  });

  it('drops unknown fields', () => {
    const board = demo();
    board.extra = 1;
    board.tasks[0].extra = 1;
    const result = parseBackup(JSON.stringify(board));
    assert.deepEqual(result.board, demo());
  });

  it('keeps HTML-like text exactly as written', () => {
    const board = demo();
    board.tasks[0].title = '<img src=x onerror=alert(1)>';
    assert.equal(parseBackup(JSON.stringify(board)).board.tasks[0].title, '<img src=x onerror=alert(1)>');
  });
});

describe('demo board', () => {
  it('has 8 to 10 tasks and shows every attention state', () => {
    const board = demo();
    assert.ok(board.tasks.length >= 8 && board.tasks.length <= 10);
    assert.deepEqual(getAttentionCounts(board, NOW), { stuck: 2, blocked: 1 });
  });
});

describe('schema upgrades', () => {
  const version1 = () => ({
    schemaVersion: 1,
    columns: [{ id: 'todo', name: 'To Do' }, { id: 'done', name: 'Done' }],
    tasks: [
      {
        id: 'a', columnId: 'todo', title: 'Old task', description: '', priority: 'low', labels: [],
        dueDate: null, createdAt: '2026-01-01T10:00:00.000Z', updatedAt: '2026-01-05T10:00:00.000Z',
      },
    ],
  });

  it('fills in fields missing from version 1', () => {
    const { ok, board } = parseBackup(JSON.stringify(version1()));
    assert.equal(ok, true);
    assert.equal(board.schemaVersion, 2);
    assert.equal(board.sprint, null);
    assert.deepEqual(board.columns, [
      { id: 'todo', name: 'To Do', wipLimit: null, isDone: false },
      { id: 'done', name: 'Done', wipLimit: null, isDone: true },
    ]);
    assert.deepEqual(board.tasks[0].subtasks, []);
    assert.equal(board.tasks[0].blockedReason, null);
    assert.equal(board.tasks[0].enteredColumnAt, '2026-01-05T10:00:00.000Z');
  });

  it('keeps version 1 fields that are present', () => {
    const data = version1();
    data.columns[0].wipLimit = 4;
    data.tasks[0].subtasks = [{ id: 's', text: 'Step', done: true }];
    const { board } = parseBackup(JSON.stringify(data));
    assert.equal(board.columns[0].wipLimit, 4);
    assert.equal(board.tasks[0].subtasks.length, 1);
  });

  it('does not change the input', () => {
    const data = version1();
    migrate(data);
    assert.deepEqual(data, version1());
  });

  it('rejects malformed version 1 data without crashing', () => {
    assert.equal(parseBackup('{"schemaVersion":1}').ok, false);
    assert.equal(parseBackup('{"schemaVersion":1,"columns":[null],"tasks":[5]}').ok, false);
  });

  it('rejects missing, invalid and newer versions', () => {
    assert.match(errorAfter((board) => delete board.schemaVersion), /missing or invalid/);
    assert.match(errorAfter((board) => (board.schemaVersion = '2')), /missing or invalid/);
    assert.match(errorAfter((board) => (board.schemaVersion = 99)), /newer version/);
  });
});

describe('malformed files', () => {
  it('rejects empty, truncated and non-board content', () => {
    assert.match(parseBackup('').error, /empty/);
    assert.match(parseBackup(undefined).error, /empty/);
    assert.match(parseBackup(JSON.stringify(demo()).slice(0, 200)).error, /not valid JSON/);
    for (const text of ['null', '[]', '5', '"text"']) {
      assert.match(parseBackup(text).error, /not a Kanban board backup/);
    }
  });

  it('rejects oversized files by bytes, not characters', () => {
    assert.match(parseBackup(' '.repeat(MAX_IMPORT_BYTES) + '{}').error, /too large. The limit is 2 MB/);
    assert.match(parseBackup('"éé"', { maxBytes: 5 }).error, /too large/);
    assert.equal(getSizeError(MAX_IMPORT_BYTES), null);
    assert.match(getSizeError(MAX_IMPORT_BYTES + 1), /too large/);
  });
});

describe('field checks', () => {
  const cases = [
    ['columns not a list', (b) => (b.columns = {}), /Columns must be a list/],
    ['no columns', (b) => { b.columns = []; b.tasks = []; }, /at least one column/],
    ['tasks not a list', (b) => (b.tasks = null), /Tasks must be a list/],
    ['task not an object', (b) => (b.tasks[1] = []), /Task 2: the format is invalid/],
    ['missing title', (b) => delete b.tasks[0].title, /Task 1: title must be text/],
    ['blank title', (b) => (b.tasks[0].title = '  '), /title is required/],
    ['long title', (b) => (b.tasks[0].title = 'x'.repeat(LIMITS.title + 1)), /longer than 120/],
    ['long description', (b) => (b.tasks[0].description = 'x'.repeat(LIMITS.description + 1)), /longer than 2000/],
    ['unknown priority', (b) => (b.tasks[0].priority = 'critical'), /priority must be one of low, medium, high, urgent/],
    ['impossible date', (b) => (b.tasks[0].dueDate = '2026-02-30'), /due date must be a real date/],
    ['wrong date format', (b) => (b.tasks[0].dueDate = '12/23/2026'), /due date must be a real date/],
    ['broken column reference', (b) => (b.tasks[0].columnId = 'ghost'), /column that is not in the file/],
    ['duplicate task ID', (b) => (b.tasks[1].id = b.tasks[0].id), /Task 2: the ID is used more than once/],
    ['duplicate column ID', (b) => (b.columns[1].id = 'todo'), /Column 2: the ID is used more than once/],
    ['duplicate subtask ID', (b) => (b.tasks[0].subtasks[1].id = b.tasks[0].subtasks[0].id), /subtask 2: the ID is used/],
    ['numeric ID', (b) => (b.tasks[0].id = 7), /ID is missing or invalid/],
    ['zero WIP limit', (b) => (b.columns[0].wipLimit = 0), /WIP limit/],
    ['fractional WIP limit', (b) => (b.columns[0].wipLimit = 1.5), /WIP limit/],
    ['text WIP limit', (b) => (b.columns[0].wipLimit = '3'), /WIP limit/],
    ['invalid done setting', (b) => (b.columns[0].isDone = 'yes'), /true or false/],
    ['labels not a list', (b) => (b.tasks[0].labels = 'Bug'), /labels must be a list/],
    ['subtask without text', (b) => delete b.tasks[0].subtasks[0].text, /subtask 1: text must be text/],
    ['subtask not an object', (b) => (b.tasks[0].subtasks[0] = 'x'), /subtask 1: the format is invalid/],
    ['invalid subtask state', (b) => (b.tasks[0].subtasks[0].done = 1), /true or false/],
    ['too many tasks', (b) => (b.tasks = Array(LIMITS.tasks + 1).fill(0)), /limit is 1000/],
    ['invalid timestamp', (b) => (b.tasks[0].createdAt = 'yesterday'), /created time/],
    ['sprint not an object', (b) => (b.sprint = 'Sprint'), /Sprint: the format is invalid/],
    ['sprint dates reversed', (b) => (b.sprint.endDate = '2020-01-01'), /end date is before/],
  ];
  for (const [name, change, expected] of cases) {
    it(`rejects ${name}`, () => assert.match(errorAfter(change), expected));
  }

  it('does not upgrade data passed straight to validateBoard', () => {
    assert.throws(() => validateBoard({ ...demo(), schemaVersion: 1 }), /not supported/);
  });
});
