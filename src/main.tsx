import "./index.css";
import React from "react";
import { flushSync } from "react-dom";
import ReactDOM from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { isDesktop, prepareWorkspace } from "./app/dashboard/stores/workspace-storage";

async function start() {
  const container = document.getElementById("root")!;
  try {
    // Store modules initialize on import, so load them only after the desktop file is hydrated.
    if (isDesktop) await prepareWorkspace();
    const [{ default: App }] = await Promise.all([
      import("./App"),
      import("./app/dashboard/settings/settings-runtime").then(({ startWorkspaceAppearance }) => startWorkspaceAppearance()),
    ]);
    const root = ReactDOM.createRoot(container);
    const render = () => root.render(<React.StrictMode><App /></React.StrictMode>);
    if (isDesktop) flushSync(render);
    else render();
  } catch (error) {
    console.error("Ordina could not start", error);
    const alert = document.createElement("p");
    alert.setAttribute("role", "alert");
    alert.textContent = "Ordina could not start. Restart the application to try again.";
    container.replaceChildren(alert);
  } finally {
    if (isDesktop) {
      try {
        await getCurrentWindow().show();
      } catch (error) {
        console.error("Unable to show the workspace window", error);
      }
    }
  }
}

void start();
