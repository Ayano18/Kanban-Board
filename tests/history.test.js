import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { canRedo, canUndo, createHistory, push, redo, undo } from '../js/history.js';
import { MAX_HISTORY } from '../js/constants.js';

const fill = (count) => {
  let history = createHistory({ n: 0 });
  for (let n = 1; n <= count; n += 1) history = push(history, { n });
  return history;
};

describe('history', () => {
  it('starts with nothing to undo or redo', () => {
    const history = createHistory({ n: 0 });
    assert.equal(canUndo(history), false);
    assert.equal(canRedo(history), false);
    assert.equal(undo(history), history);
    assert.equal(redo(history), history);
  });

  it('undoes and redoes in order', () => {
    let history = undo(undo(fill(3)));
    assert.equal(history.present.n, 1);
    history = redo(history);
    assert.equal(history.present.n, 2);
    history = redo(history);
    assert.equal(history.present.n, 3);
    assert.equal(canRedo(history), false);
  });

  it('clears the redo branch on a new change', () => {
    const history = push(undo(fill(3)), { n: 99 });
    assert.equal(canRedo(history), false);
    assert.equal(undo(history).present.n, 2);
  });

  it(`keeps at most ${MAX_HISTORY} undo steps, dropping the oldest`, () => {
    let history = fill(MAX_HISTORY + 10);
    assert.equal(history.past.length, MAX_HISTORY);
    let steps = 0;
    while (canUndo(history)) {
      history = undo(history);
      steps += 1;
    }
    assert.equal(steps, MAX_HISTORY);
    assert.equal(history.present.n, 10);
    assert.equal(history.future.length, MAX_HISTORY);
  });

  it('stores deep copies that later changes cannot alter', () => {
    const state = { tasks: [{ title: 'original' }] };
    const history = push(createHistory(state), state);
    state.tasks[0].title = 'changed';
    assert.equal(history.present.tasks[0].title, 'original');
    assert.equal(undo(history).present.tasks[0].title, 'original');
  });

  it('never mutates the history passed in', () => {
    const history = fill(3);
    const before = structuredClone(history);
    push(history, { n: 4 });
    redo(undo(history));
    assert.deepEqual(history, before);
  });
});
