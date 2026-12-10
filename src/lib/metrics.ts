/**
 * Metric names written to the `signal` table. Defined here, not in a table,
 * so connectors and screens agree on spelling.
 */
export const M = {
  // GitHub (MVP)
  commits90d: "github.commits_90d",
  commitsWeek: "github.commits_week",
  lastCommitAt: "github.last_commit_at",
  prsOpen: "github.prs_open",
  contributors90d: "github.contributors_90d",
  branchProtection: "github.branch_protection",
  lastRelease: "github.last_release",
  // Jenkins (MVP)
  lastBuild: "jenkins.last_build",
  successRate30d: "jenkins.success_rate_30d",
  medianDuration: "jenkins.median_duration",
  buildsPerWeek: "jenkins.builds_per_week",
  testsPassed: "tests.passed",
  testsFailed: "tests.failed",
  testsFlaky: "tests.flaky",
  testsSkipped: "tests.skipped",
  coveragePct: "coverage.pct",
  // Veracode / Dependabot (Phase 2)
  veracodePolicy: "veracode.policy_status",
  veracodeFindings: "veracode.findings",
  veracodeLastScan: "veracode.last_scan",
  depsAlerts: "deps.alerts",
  secretsExposed: "secrets.exposed",
  // Delivery (Phase 2)
  deployVersion: "deploy.version",
  // Atlas's own nightly snapshot
  score: "atlas.score",
} as const;

/** Readiness checklist items: manual signals named readiness.<key>. */
export const READINESS = [
  { key: "runbook", label: "Runbook" },
  { key: "data_classification", label: "Data classification" },
  { key: "architecture_diagram", label: "Architecture diagram" },
  { key: "dr_test", label: "Disaster recovery test" },
  { key: "tls_cert", label: "TLS certificate" },
  { key: "accessibility", label: "Accessibility review (WCAG 2.1 AA)" },
  { key: "backups", label: "Backups verified" },
  { key: "vendor_contract", label: "Vendor contract" },
  { key: "cloud_cost", label: "Cloud cost" },
] as const;

export const readinessMetric = (key: string) => `readiness.${key}`;
