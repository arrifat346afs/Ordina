import React from "react";
import ReactDOM from "react-dom/client";
import { ThemeProvider } from "next-themes";
import "./index.css";
import { prepareWorkspace } from "./app/dashboard/stores/workspace-storage";

async function start() {
  await prepareWorkspace();
  // Store modules initialize on import, so load them only after the desktop file is hydrated.
  const { default: App } = await import("./App");
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <ThemeProvider attribute="class" defaultTheme="light" storageKey="ordina.theme" disableTransitionOnChange>
        <App />
      </ThemeProvider>
    </React.StrictMode>,
  );
}

void start();
