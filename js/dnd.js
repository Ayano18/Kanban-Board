// Drag and drop

export function initDragAndDrop(board, { onDrop }) {
  let draggedId = null;
  const indicator = document.createElement('li');
  indicator.className = 'drop-indicator';
  indicator.setAttribute('aria-hidden', 'true');

  function clearTarget() {
    indicator.remove();
    for (const column of board.querySelectorAll('.is-drop-target')) column.classList.remove('is-drop-target');
  }

  function cleanUp() {
    draggedId = null;
    clearTarget();
    for (const card of board.querySelectorAll('.is-dragging')) card.classList.remove('is-dragging');
  }

  function findNeighbours(column, pointerY) {
    const cards = [...column.querySelectorAll('.task-card')].filter((card) => card.dataset.taskId !== draggedId);
    const before = cards.find((card) => {
      const box = card.getBoundingClientRect();
      return pointerY < box.top + box.height / 2;
    });
    return { before, last: cards.at(-1) };
  }

  board.addEventListener('dragstart', (event) => {
    const card = event.target.closest?.('.task-card');
    if (!card) return;
    cleanUp();
    draggedId = card.dataset.taskId;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', card.querySelector('.task-title').textContent);
    // wait a frame or the drag image gets faded too
    requestAnimationFrame(() => {
      if (draggedId) card.classList.add('is-dragging');
    });
  });

  board.addEventListener('dragover', (event) => {
    const column = event.target.closest('.board-column');
    if (!draggedId || !column) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (!column.classList.contains('is-drop-target')) {
      clearTarget();
      column.classList.add('is-drop-target');
    }
    const { before } = findNeighbours(column, event.clientY);
    const list = column.querySelector('.card-list');
    const next = before ?? null;
    if (indicator.parentNode !== list || indicator.nextSibling !== next) list.insertBefore(indicator, next);
  });

  board.addEventListener('dragleave', (event) => {
    if (!board.contains(event.relatedTarget)) clearTarget();
  });

  board.addEventListener('drop', (event) => {
    const column = event.target.closest('.board-column');
    if (!draggedId || !column) return;
    event.preventDefault();
    const { before, last } = findNeighbours(column, event.clientY);
    const taskId = draggedId;
    // clean up here, dragend may not fire after the redraw
    cleanUp();
    onDrop(taskId, column.dataset.columnId, {
      beforeId: before?.dataset.taskId ?? null,
      afterId: last?.dataset.taskId ?? null,
    });
  });

  document.addEventListener('dragend', cleanUp);
}
