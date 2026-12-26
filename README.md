# Ordina

Ordina is a local-first task workspace for organizing work in a board, list, or calendar. It runs as a Tauri desktop app and can also be used in the browser during development.

## Features

- Organize tasks into Inbox, Planned, In progress, and Done. Search tasks and filter by project, priority, or status.
- Set due dates with the calendar picker, add checklists, and bookmark tasks for quick access.
- Browse project folders, search notes, and keep documents open in tabs. Format standalone and linked notes, and turn unchecked note items into Inbox tasks.
- Use **Today** to browse days, see due tasks and recent notes, check project progress, and schedule time blocks. **Task Assistant** lists open tasks that are due today, overdue, or high priority.
- Set a default task view in **Settings** and switch between light and dark mode from the page header.

Tasks and preferences are saved in local storage. There is no account or cloud sync, and the desktop app and browser preview do not share a workspace.

## Getting started

Install [Bun](https://bun.sh/docs/installation), then clone the repository and install dependencies:

```sh
git clone https://github.com/arrifat346afs/Ordina.git
cd Ordina
bun install
```

### Browser development

```sh
bun run dev
```

Open [localhost:1420](http://localhost:1420). For a production frontend build, run `bun run build`; use `bun run preview` to serve the result locally.

### Desktop development

Install Rust and the [Tauri v2 prerequisites](https://v2.tauri.app/start/prerequisites/) for your operating system. Run one of the following from the project root:

```sh
bun run tauri dev    # Launch the desktop app with hot reload
bun run tauri build     # Build and bundle the desktop app
bun run build:appimage  # Build the Linux AppImage with launcher and icon metadata
```

`tauri dev` starts Vite automatically. Stop any standalone Vite server first so port 1420 is available.

## Project structure

- [`src/app/dashboard/`](src/app/dashboard/) — workspace pages, task views, and task editing.
- [`src/app/dashboard/stores/`](src/app/dashboard/stores/) — separate Zustand stores for tasks, browsing, navigation, and preferences.
- [`src/components/ui/`](src/components/ui/) — shared shadcn/ui components.
- [`src-tauri/`](src-tauri/) — Rust desktop host and Tauri configuration.

To restyle Ordina, replace the `:root` and `.dark` theme values in [`src/index.css`](src/index.css) with a shadcn-compatible palette. Components use the shared tokens, so a palette swap does not require component edits. See [`AGENTS.md`](AGENTS.md) for state and theming conventions.
