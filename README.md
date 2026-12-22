# Kanban Board

[![CI](https://github.com/ayano18/kanban-board-static/actions/workflows/ci.yml/badge.svg)](https://github.com/ayano18/kanban-board-static/actions/workflows/ci.yml)

A sprint and task board that runs entirely in the browser. It highlights overdue, blocked and stuck tasks, and creates a standup summary from the board.

There is no account, backend or build step. Tasks are stored on your device.

**Live demo:** https://ayano18.github.io/kanban-board-static/

## Screenshots

<!-- Add your images to a screenshots folder, then replace these two lines:
![Board on desktop](./screenshots/desktop.png)
![Board on a phone](./screenshots/mobile.png)
-->
_Desktop screenshot: coming soon_

_Mobile screenshot: coming soon_

## Features

**Sprint overview**
- Sprint name, goal, time left and progress
- "Stuck" badge after 3 days in the same column, not counting the first column and done columns
- Blocked tasks that show the reason
- Warning when a column goes over its work-in-progress (WIP) limit
- One-click standup: finished, in progress, blocked and overdue tasks as plain text

**Task management**
- Drag and drop, plus a Move menu on every card for touch and keyboard
- Priorities, labels, due dates and subtasks
- Columns you can add, rename, reorder and delete
- Search and filters for priority, label and due date
- Undo and redo for the last 50 changes, including imports

**Appearance**
- Five designs to choose from: Default, Minimal, Classic, Compact and High contrast
- Light and dark mode in every design

**Data**
- JSON backup and import, checked before anything changes
- CSV export that is safe to open in a spreadsheet
- A copy of saved data is kept if it can't be read
- Changes from another open tab are picked up automatically

## Designs

Open the palette button in the toolbar, or **More actions > Change design** on a phone. The choice is saved in your browser.

| Design | Look |
|---|---|
| Default | Neutral grays with color only where it matters |
| Minimal | White background and thin lines |
| Classic | A blue board with gray lists and white cards |
| Compact | Small and dense, for boards with many tasks |
| High contrast | Strong borders and larger text |

To add your own, copy one block in `css/designs.css`, give it a new name, and add that name to `DESIGNS` in `js/constants.js`.

## Keyboard shortcuts

| Key | Action |
|---|---|
| `N` | New task |
| `/` | Search tasks |
| `?` | Show all shortcuts |
| `Esc` | Close a dialog, or clear the filters |
| `Ctrl` or `Cmd` + `Z` | Undo |
| `Ctrl` + `Y`, or `Ctrl` or `Cmd` + `Shift` + `Z` | Redo |

## Run it locally

The app uses JavaScript modules, which browsers block when a page is opened as a file (`file://`). Serve the folder over HTTP instead:

```
python -m http.server 8000
```

Then open http://localhost:8000. The Live Server extension for VS Code also works.

An internet connection is needed, because Bootstrap and its icons load from a CDN.

## Run the tests

The tests need Node.js 20 or newer. There is nothing to install.

```
npm test
```

## Deploy to GitHub Pages

1. Push the project to a GitHub repository named `kanban-board-static`.
2. Open **Settings > Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Select the `main` branch and the `/ (root)` folder, then save.

The site appears at `https://<your-username>.github.io/kanban-board-static/` after a minute or two.

## Where your data is stored

The board is saved in this browser's local storage. It does not sync between devices, and clearing the browser's site data deletes it. Download a backup now and then from the **More actions** menu.

## Backup format

Importing a backup replaces the current board, and you can undo it. Backups from schema version 1, which had no subtasks or WIP limits, are upgraded automatically.

```json
{
  "schemaVersion": 2,
  "sprint": {
    "name": "Sprint 12",
    "goal": "Customers can pay without help",
    "startDate": "2026-12-14",
    "endDate": "2026-12-27"
  },
  "columns": [
    { "id": "todo", "name": "To Do", "wipLimit": null, "isDone": false },
    { "id": "in-progress", "name": "In Progress", "wipLimit": 3, "isDone": false },
    { "id": "done", "name": "Done", "wipLimit": null, "isDone": true }
  ],
  "tasks": [
    {
      "id": "task-1",
      "columnId": "in-progress",
      "title": "Connect the payment sandbox",
      "description": "Run test payments before the demo.",
      "priority": "high",
      "labels": ["Feature"],
      "dueDate": "2026-12-26",
      "blockedReason": null,
      "subtasks": [{ "id": "sub-1", "text": "Request access", "done": true }],
      "enteredColumnAt": "2026-12-21T09:00:00.000Z",
      "createdAt": "2026-12-18T09:00:00.000Z",
      "updatedAt": "2026-12-21T09:00:00.000Z"
    }
  ]
}
```

Priorities are `low`, `medium`, `high` and `urgent`. `dueDate`, `blockedReason`, `wipLimit` and `sprint` can be `null`.

## Project structure

| Path | Purpose |
|---|---|
| `index.html`, `css/styles.css` | Page and styles |
| `css/designs.css` | The designs people can choose from |
| `js/boardState.js`, `insights.js`, `history.js` | Board rules, attention logic, undo and redo |
| `js/validation.js`, `exportCsv.js`, `demoData.js` | Backups, CSV and sample data |
| `js/storage.js`, `dnd.js`, `shortcuts.js`, `ui/` | Browser features and drawing |
| `js/main.js` | Startup and wiring |
| `tests/` | Unit tests for the logic that does not touch the page |

## License

[MIT](./LICENSE)
