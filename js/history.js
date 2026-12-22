// Bounded undo/redo. Pure functions: each one returns a new history object.
// Every stored state is a deep copy, so later changes to the caller's object
// can never alter the past.

import { MAX_HISTORY } from './constants.js';

export function createHistory(present) {
  return { past: [], present: structuredClone(present), future: [] };
}

/** Records a new state and clears the redo branch. */
export function push(history, next) {
  return {
    past: [...history.past, history.present].slice(-MAX_HISTORY),
    present: structuredClone(next),
    future: [],
  };
}

export const canUndo = (history) => history.past.length > 0;
export const canRedo = (history) => history.future.length > 0;

export function undo(history) {
  if (!canUndo(history)) return history;
  return {
    past: history.past.slice(0, -1),
    present: history.past.at(-1),
    future: [history.present, ...history.future],
  };
}

export function redo(history) {
  if (!canRedo(history)) return history;
  return {
    past: [...history.past, history.present],
    present: history.future[0],
    future: history.future.slice(1),
  };
}
