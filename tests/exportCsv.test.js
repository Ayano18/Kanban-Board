import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { escapeCell, tasksToCsv } from '../js/exportCsv.js';
import { createBoard, createTask } from '../js/boardState.js';

const NOW = new Date(Date.UTC(2026, 11, 23, 10));

describe('escapeCell', () => {
  it('leaves plain values alone', () => {
    assert.equal(escapeCell('Plain text'), 'Plain text');
    assert.equal(escapeCell(5), '5');
    assert.equal(escapeCell(null), '');
    assert.equal(escapeCell('a=b'), 'a=b');
  });

  it('quotes commas, double quotes and line breaks', () => {
    assert.equal(escapeCell('a,b'), '"a,b"');
    assert.equal(escapeCell('say "hi"'), '"say ""hi"""');
    assert.equal(escapeCell('a\nb'), '"a\nb"');
    assert.equal(escapeCell('a\r\nb'), '"a\r\nb"');
  });

  it('neutralizes every formula prefix', () => {
    assert.equal(escapeCell('=1+1'), "'=1+1");
    assert.equal(escapeCell('+1'), "'+1");
    assert.equal(escapeCell('-1'), "'-1");
    assert.equal(escapeCell('@SUM(A1)'), "'@SUM(A1)");
    assert.equal(escapeCell('\t=1'), "'\t=1");
    assert.equal(escapeCell('\r=1'), '"\'\r=1"');
  });

  it('neutralizes and quotes together', () => {
    assert.equal(escapeCell('=HYPERLINK("http://x","y")'), '"\'=HYPERLINK(""http://x"",""y"")"');
  });
});

describe('tasksToCsv', () => {
  it('writes only headers for an empty board', () => {
    assert.equal(
      tasksToCsv(createBoard()),
      'Column,Title,Description,Priority,Labels,Due date,Subtasks completed,Subtasks total,Blocked reason,Created,Updated\r\n',
    );
  });

  it('writes tasks in column order with every field', () => {
    let board = createTask(createBoard(), { columnId: 'done', title: 'Second' }, { id: 'b', now: NOW });
    board = createTask(
      board,
      {
        columnId: 'todo', title: '=First', description: 'a, b', priority: 'high', labels: ['Bug', 'Docs'],
        dueDate: '2026-12-25', blockedReason: '-wait',
        subtasks: [{ id: '1', text: 'x', done: true }, { id: '2', text: 'y', done: false }],
      },
      { id: 'a', now: NOW },
    );
    const time = '2026-12-23T10:00:00.000Z';
    assert.deepEqual(tasksToCsv(board).split('\r\n').slice(1), [
      `To Do,'=First,"a, b",high,Bug; Docs,2026-12-25,1,2,'-wait,${time},${time}`,
      `Done,Second,,medium,,,0,0,,${time},${time}`,
      '',
    ]);
  });
});
