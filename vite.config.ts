import vinext from "vinext";
import { defineConfig } from "vite";
import hostingConfig from "./.openai/hosting.json";
import { sites } from "./build/sites-vite-plugin";

const SITE_CREATOR_PLACEHOLDER_DATABASE_ID =
  "00000000-0000-4000-8000-000000000000";

const { d1, r2 } = hostingConfig;

// macOS Seatbelt blocks FSEvents, so Codex previews need polling for HMR.
const isCodexSeatbeltSandbox = process.env.CODEX_SANDBOX === "seatbelt";

const localBindingConfig = {
  main: "./worker/index.ts",
  // Authorization and retired routes must run before matching public assets.
  assets: { binding: "ASSETS", run_worker_first: true },
  // A verifier for a 256-bit random owner key, kept outside this checkout.
  vars: { KOWAN_RUN_REPORT_KEY_HASH: "fd84a13a5bf122677d362085390186988b94374501551c27fb27fdd79a8ea97e" },
  ratelimits: [
    { name: "REVIEW_RATE_LIMITER", namespace_id: "1001", simple: { limit: 5, period: 60 as const } },
    { name: "THUMB_DRIFT_SCORE_LIMITER", namespace_id: "1002", simple: { limit: 8, period: 60 as const } },
    { name: "KOWAN_FEEDBACK_LIMITER", namespace_id: "1003", simple: { limit: 4, period: 60 as const } },
    { name: "KOWAN_RUN_LIMITER", namespace_id: "1004", simple: { limit: 90, period: 60 as const } },
  ],
  durable_objects: { bindings: [
    { name: "THUMB_DRIFT_SCORES", class_name: "ThumbDriftScores" },
    { name: "KOWAN_FEEDBACK", class_name: "KowanFeedback" },
    { name: "KOWAN_RUN_ACTIVITY", class_name: "KowanRunActivity" },
  ] },
  migrations: [
    { tag: "thumb-drift-scores-v1", new_sqlite_classes: ["ThumbDriftScores"] },
    { tag: "kowan-feedback-v1", new_sqlite_classes: ["KowanFeedback"] },
    { tag: "kowan-run-activity-v1", new_sqlite_classes: ["KowanRunActivity"] },
  ],
  compatibility_flags: ["nodejs_compat"],
  d1_databases: d1
    ? [
        {
          binding: d1,
          database_name: "site-creator-d1",
          database_id: SITE_CREATOR_PLACEHOLDER_DATABASE_ID,
        },
      ]
    : [],
  r2_buckets: r2
    ? [
        {
          binding: r2,
          bucket_name: "site-creator-r2",
        },
      ]
    : [],
};

export default defineConfig(async () => {
  // Keep Wrangler and Miniflare state project-local. These are non-secret tool
  // settings; application environment belongs in ignored `.env*` files.
  process.env.WRANGLER_WRITE_LOGS ??= "false";
  process.env.WRANGLER_LOG_PATH ??= ".wrangler/logs";
  process.env.MINIFLARE_REGISTRY_PATH ??= ".wrangler/registry";

  // Wrangler snapshots its log path while the Cloudflare plugin is imported.
  const { cloudflare } = await import("@cloudflare/vite-plugin");

  return {
    server: isCodexSeatbeltSandbox
      ? { watch: { useFsEvents: false, usePolling: true } }
      : undefined,
    plugins: [
      vinext(),
      sites(),
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        config: localBindingConfig,
      }),
    ],
  };
});
