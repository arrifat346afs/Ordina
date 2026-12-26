# Ordina agent guidance

## State management

- Use purpose-specific Zustand stores for shared workspace state: task records and mutations, task browsing (view, filters, and search), navigation (page, selection, and overlays), and persisted preferences. Add a store for a new independent domain rather than growing a single catch-all store.
- Subscribe to the state a consumer needs. Keep derived values out of stores and keep component-only state, such as an unsaved form draft, in React.
- Do not add React Context for shared application state. Keep context required by UI primitives and theme providers. Persistent task data and preferences use the workspace storage adapter; do not persist transient browsing or navigation state.

## Theming

- Use the shadcn/ui theming system across the whole app, including Tasks, the dashboard, the sidebar, and overlays. `src/index.css` is the single source of theme values. Its `:root` and `.dark` blocks are the two modes of one theme, not separate themes per page or component.
- Reuse shared shadcn/ui components and their styles. In custom markup or CSS, use semantic tokens and their foreground pairs, such as `bg-background text-foreground`, `bg-card text-card-foreground`, and `bg-accent text-accent-foreground`. Use the shared `border`, `ring`, `sidebar`, and `chart` tokens for their intended roles.
- Do not hard-code component colors, redefine theme variables in a component or page, or introduce extra palettes, named themes, or a second theme stylesheet. On the task board, all lanes use the same `muted` surface and task cards use the shared `Card` surface. Do not introduce lane-specific colors or colored project dots.
- Use `rounded-lg` (the theme's `--radius`) for cards, panels, form controls, buttons, menus, and dialogs. Use the smaller theme radius for compact details such as checkboxes and chips. Keep intentionally circular elements circular; avoid fixed pixel radii and oversized multipliers on standard surfaces.
- To apply a new style, replace the existing theme values in `src/index.css` with a shadcn/TweakCN-compatible export. Update the `@theme inline` token mappings only if needed by the export; preserve the app's layout and behavior rules. A palette swap should not require edits to component code.
- Keep the sun/moon toggle in the shared page header, not in a Settings dropdown. Preserve the circular reveal and the instant fallback for reduced motion or unsupported browsers.
