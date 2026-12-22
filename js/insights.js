// "What needs attention" logic: time in column, stuck and blocked tasks,
// sprint progress and the standup summary. Pure functions only.

import { STUCK_DAYS } from './constants.js';
import {
  classifyDueDate,
  formatIsoDate,
  getColumn,
  isoToDayNumber,
  isTaskDone,
  localDayNumber,
  toIsoDate,
} from './boardState.js';

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** Whole local calendar days since the task entered its current column. */
export function getDaysInColumn(task, now) {
  return Math.max(0, localDayNumber(now) - localDayNumber(new Date(task.enteredColumnAt)));
}

/** In progress means past the first column and not in a done column. */
function isInProgress(board, task) {
  return task.columnId !== board.columns[0].id && !isTaskDone(board, task);
}

export function isStuck(board, task, now) {
  return isInProgress(board, task) && getDaysInColumn(task, now) >= STUCK_DAYS;
}

export function isBlocked(board, task) {
  return Boolean(task.blockedReason) && !isTaskDone(board, task);
}

export function getAttentionCounts(board, now) {
  return {
    stuck: board.tasks.filter((task) => isStuck(board, task, now)).length,
    blocked: board.tasks.filter((task) => isBlocked(board, task)).length,
  };
}

function describeSprintTime(untilStart, untilEnd) {
  if (untilStart > 0) return untilStart === 1 ? 'Starts tomorrow' : `Starts in ${untilStart} days`;
  if (untilEnd > 0) return `${plural(untilEnd, 'day')} left`;
  if (untilEnd === 0) return 'Ends today';
  return untilEnd === -1 ? 'Ended yesterday' : `Ended ${-untilEnd} days ago`;
}

/** Progress across every task on the board, or null when there is no sprint. */
export function getSprintProgress(board, now) {
  if (!board.sprint) return null;
  const today = localDayNumber(now);
  const untilStart = isoToDayNumber(board.sprint.startDate) - today;
  const untilEnd = isoToDayNumber(board.sprint.endDate) - today;
  const total = board.tasks.length;
  const done = board.tasks.filter((task) => isTaskDone(board, task)).length;

  let phase = 'active';
  if (untilStart > 0) phase = 'upcoming';
  else if (untilEnd < 0) phase = 'ended';

  return {
    done,
    total,
    percent: total === 0 ? 0 : Math.round((done / total) * 100),
    phase,
    timeText: describeSprintTime(untilStart, untilEnd),
  };
}

/** Days back to the previous working day: Friday when today is Saturday to Monday. */
function daysToPreviousWorkday(now) {
  const weekday = now.getDay();
  if (weekday === 1) return 3;
  if (weekday === 0) return 2;
  return 1;
}

/** Plain-text standup, ready to paste into a chat. */
export function buildStandup(board, now) {
  const oneLine = (text) => text.replace(/\s+/g, ' ').trim();
  const sinceOffset = daysToPreviousWorkday(now);
  const sinceIso = toIsoDate(now, -sinceOffset);

  const finished = board.tasks.filter(
    (task) => isTaskDone(board, task) && getDaysInColumn(task, now) <= sinceOffset,
  );
  const blocked = board.tasks.filter((task) => isBlocked(board, task));
  const active = board.tasks.filter((task) => isInProgress(board, task) && !isBlocked(board, task));
  const overdue = board.tasks.filter(
    (task) => classifyDueDate(task.dueDate, { now, isDone: isTaskDone(board, task) }) === 'overdue',
  );

  const describeActive = (task) => {
    const column = oneLine(getColumn(board, task.columnId).name);
    const age = isStuck(board, task, now) ? `, ${plural(getDaysInColumn(task, now), 'day')}` : '';
    return `${oneLine(task.title)} (${column}${age})`;
  };

  const section = (heading, tasks, describe) => [
    '',
    `${heading}:`,
    ...(tasks.length ? tasks.map((task) => `- ${describe(task)}`) : ['- None']),
  ];

  const progress = getSprintProgress(board, now);
  const lines = [`Standup, ${formatIsoDate(toIsoDate(now), now)}`];
  if (progress) {
    lines.push(
      `${oneLine(board.sprint.name)}: ${progress.done} of ${progress.total} done, ${progress.timeText.toLowerCase()}`,
    );
  }
  lines.push(
    ...section(`Finished since ${formatIsoDate(sinceIso, now)}`, finished, (task) => oneLine(task.title)),
    ...section('In progress', active, describeActive),
    ...section('Blocked', blocked, (task) => `${oneLine(task.title)}: ${oneLine(task.blockedReason)}`),
    ...section(
      'Overdue',
      overdue,
      (task) => `${oneLine(task.title)} (due ${formatIsoDate(task.dueDate, now)})`,
    ),
  );
  return lines.join('\n');
}
