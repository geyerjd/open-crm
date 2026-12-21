import { beforeEach } from "vitest";
// oxlint-disable-next-line import/no-unassigned-import -- browser visual setup must load the app's global styles
import "./src/client/styles/app.css";

beforeEach(() => {
  document.documentElement.dataset.theme = "openseo";
  document.body.className = "min-h-screen bg-background p-8 text-foreground";
});
