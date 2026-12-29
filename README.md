<div align="center">
  <img src="docs/ordina-icon-shadow.png" width="96" height="96" alt="Ordina app icon with a soft drop shadow">
  <h1>Ordina</h1>
  <p>A local-first desktop workspace for tasks, notes, events, and bookmarks.</p>
  <p><a href="#features">Features</a> · <a href="#getting-started">Getting started</a> · <a href="#project-structure">Project structure</a></p>
</div>

[![Ordina task board and sidebar in Signature Light](docs/ordina-workspace-shadow.png)](docs/ordina-workspace.png)

## Features

- Organize tasks into Inbox, Planned, In progress, and Done. Search tasks and filter by project, priority, or status.
- Set due dates with the calendar picker, add checklists, and bookmark tasks for quick access.
- Browse project folders, search notes, and keep documents open in tabs. Format standalone and linked notes, and turn unchecked note items into Inbox tasks.
- Use **Today** to browse days, see due tasks and recent notes, check project progress, and schedule time blocks. **Task Assistant** lists open tasks that are due today, overdue, or high priority.
- Save and organize links in **Bookmarks**, and plan all-day or timed events in **Calendar**. Enable calendar reminders in **Settings → General**. Closing the desktop window keeps reminders running in the system tray. Use **Show Ordina** to reopen the window or **Quit Ordina** to stop the app and its reminders.
- Toggle **AI chat** from any page with **Ctrl+Alt+A** (**⌘+Option+A** on macOS). Use a local Ollama or LM Studio model, or select **ChatGPT plan** under **Settings → AI assistant** to sign in and use an eligible plan. Chat can add tasks, notes, events, and bookmarks.
- Personalize your workspace in **Settings**, or switch between light and dark mode from the page header.

The desktop app saves the workspace to a local file. Browser development uses separate browser storage. No account or cloud sync is required.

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

Add palettes in [`src/index.css`](src/index.css) using `[data-theme="name"]` and `[data-theme="name"].dark` with the shared shadcn/ui tokens. See [`AGENTS.md`](AGENTS.md) for state and theming conventions.
