// Browser regression against the real API and seeded database.
await import("./check-location.mjs");
await import("./check-discovery.mjs");
await import("./check-connected.mjs");
await import("./check-flows.mjs");
await import("./check-resilience.mjs");
await import("./check-transitions.mjs");
await import("./check-ui-remediation.mjs");
await import("./check-modal-interactions.mjs");
await import("./check-resume-location.mjs");
await import("./check-review-regressions.mjs");
await import("./check-phone-auth.mjs");
await import("./check-system-settings.mjs");
await import("./check-resident-admin.mjs");
await import("./check-feed-updates.mjs");
await import("./check-discovery-sorting.mjs");
await import("./check-team-proposals.mjs");

await import("./check-covers-cycle.mjs");

await import("./check-publishing-polish.mjs");
await import("./check-detail-polish.mjs");
await import("./check-entry-pages.mjs");
