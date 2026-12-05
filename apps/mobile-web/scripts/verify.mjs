// Full browser regression: real API commit scenarios plus isolated abnormal-state fixtures.
// Keep every original suite in the chain; report the failing boundary without hiding failures.
import fs from "node:fs/promises";
const scripts = [
  "check-location.mjs",
  "check-discovery.mjs",
  "check-connected.mjs",
  "check-flows.mjs",
  "check-resilience.mjs",
  "check-transitions.mjs",
  "check-ui-remediation.mjs",
  "check-modal-interactions.mjs",
  "check-resume-location.mjs",
  "check-review-regressions.mjs",
  "check-phone-auth.mjs",
  "check-system-settings.mjs",
  "check-resident-admin.mjs",
  "check-feed-updates.mjs",
  "check-discovery-sorting.mjs",
  "check-team-proposals.mjs",
  "check-covers-cycle.mjs",
  "check-publishing-polish.mjs",
  "check-detail-polish.mjs",
  "check-entry-pages.mjs",
  "check-management-compact.mjs",
  "check-form-upcoming.mjs",
  "check-cover-layout.mjs",
 ];
const results = [];
await fs.mkdir("artifacts", { recursive: true });
for (const script of scripts) {
  const started = Date.now();
  console.log(`\nRUN ${script}`);
  try {
    await import(`./${script}`);
    results.push({ script, status: "passed", elapsedMs: Date.now() - started });
  } catch (error) {
    results.push({ script, status: "failed", elapsedMs: Date.now() - started, error: String(error) });
    throw error;
  } finally {
    await fs.writeFile("artifacts/e2e-results.json", JSON.stringify({ completedAt: new Date().toISOString(), total: scripts.length, passed: results.filter(r => r.status === "passed").length, results }, null, 2));
  }
}
console.log(`PASS all ${scripts.length} browser regression suites`);
