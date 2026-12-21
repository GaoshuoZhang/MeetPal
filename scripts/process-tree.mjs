import { spawnSync } from "node:child_process";

// On Windows, killing the pnpm process alone leaves its service processes alive.
export function stopProcessTree(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === "win32" && child.pid) {
    const result = spawnSync("taskkill.exe", ["/pid", String(child.pid), "/t", "/f"], {
      stdio: "ignore", windowsHide: true,
    });
    if (!result.error && result.status === 0) return;
  }
  child.kill();
}
