import assert from "node:assert/strict";
import { mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { Miniflare } from "miniflare";
import ts from "typescript";

const scoreUrl = "http://leaderboard.local/thumb-drift/api/scores";
const workerSource = new URL("../worker/thumb-drift-scores.ts", import.meta.url);

const replayFixture = `
  export async function verifyReplay(replay) {
    if (!["first", "second", "third"].includes(replay)) return null;
    const index = ["first", "second", "third"].indexOf(replay);
    return {
      id: String(index + 1).repeat(64), car: "Sable 180",
      score: [1000, 1200, 1200][index], distance: [930, 1020, 1090][index],
      scrapes: 3, kisses: 2, nearMisses: 1, driftSeconds: 12.4,
      anglePoints: [0, 18, 47][index],
      wetDriftSeconds: 5.1, freightPasses: 1, patrolClears: 0,
      playedSeconds: 29, reason: "Hard wall impact",
    };
  }
`;

const legacySchemaFixture = `
  export class ThumbDriftScores {
    constructor(state) {
      this.db = state.storage.sql;
    }
    async fetch() {
      this.db.exec(\`CREATE TABLE thumb_drift_scores (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        car TEXT NOT NULL,
        score INTEGER NOT NULL,
        distance REAL NOT NULL,
        scrapes INTEGER NOT NULL,
        kisses INTEGER NOT NULL,
        near_misses INTEGER NOT NULL,
        drift_seconds REAL NOT NULL,
        wet_drift_seconds REAL NOT NULL,
        freight_passes INTEGER NOT NULL,
        patrol_clears INTEGER NOT NULL,
        played_seconds REAL NOT NULL,
        reason TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      ) STRICT\`);
      this.db.exec("INSERT INTO thumb_drift_scores VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        "1".repeat(64), "SABLE", "Sable 180", 1000, 930, 3, 2, 1, 12.4, 5.1, 1, 0, 29,
        "Hard wall impact", "2026-01-02T03:04:05.000Z");
      return new Response(null, { status: 204 });
    }
  }
  export function handleThumbDriftScores(request, namespace) {
    return namespace.get(namespace.idFromName("thumb-drift-scores-v1")).fetch(request.url);
  }
`;

async function makeRuntime(directory, legacy = false) {
  const source = legacy ? legacySchemaFixture : await readFile(workerSource, "utf8");
  const worker = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;

  return new Miniflare({
    compatibilityDate: "2026-01-01",
    modules: [
      { type: "ESModule", path: "index.mjs", contents: `
        import { ThumbDriftScores, handleThumbDriftScores } from "./scores.mjs";
        export { ThumbDriftScores };
        export default { fetch(request, env) {
          return handleThumbDriftScores(request, env.BOARD);
        } };
      ` },
      { type: "ESModule", path: "scores.mjs", contents: worker },
      { type: "ESModule", path: "thumb-drift-replay.mjs", contents: replayFixture },
    ],
    durableObjects: { BOARD: { className: "ThumbDriftScores", useSQLite: true } },
    durableObjectsPersist: directory,
  });
}

function post(runtime, fields, origin = new URL(scoreUrl).origin) {
  return runtime.dispatchFetch(scoreUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify(fields),
  });
}

test("SQLite Durable Object verifies, ranks, deduplicates, and persists scores across starts", async () => {
  const tempRoot = await realpath(tmpdir());
  const directory = await mkdtemp(join(tempRoot, "td-score-sqlite-"));
  let runtime;
  try {
    runtime = await makeRuntime(directory);
    const empty = await runtime.dispatchFetch(scoreUrl);
    assert.equal(empty.headers.get("cache-control"), "no-store");
    assert.deepEqual(await empty.json(), { entries: [], canSubmit: true });

    assert.equal((await post(runtime, { name: "SABLE", replay: "first" }, "https://other.local")).status, 403);
    assert.equal((await post(runtime, { name: "SaBLE", replay: "first" })).status, 400);
    assert.equal((await post(runtime, { name: "SABLE", replay: "invalid" })).status, 422);
    const oversized = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(32_768));
        controller.enqueue(new Uint8Array(32_769));
        controller.close();
      },
    });
    const oversizeResponse = await runtime.dispatchFetch(scoreUrl, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: oversized, duplex: "half",
    });
    assert.equal(oversizeResponse.status, 413);

    const result = await post(runtime, { name: "SABLE", replay: "first", score: 900000 });
    assert.equal(result.status, 200);
    const { entry } = await result.json();
    assert.equal(entry.score, 1000);
    assert.equal(entry.nearMisses, 1);
    assert.equal(entry.scrapes, 3);
    assert.equal(entry.anglePoints, 0);
    assert.ok(Number.isFinite(Date.parse(entry.createdAt)));
    const duplicate = await post(runtime, { name: "OTHER", replay: "first" });
    assert.deepEqual(await duplicate.json(), { entry });
    assert.equal((await post(runtime, { name: "NIGHT", replay: "second" })).status, 200);
    assert.equal((await post(runtime, { name: "DRIFT", replay: "third" })).status, 200);
    await runtime.dispose();
    runtime = undefined;

    runtime = await makeRuntime(directory);
    const reopened = await runtime.dispatchFetch(scoreUrl);
    const { entries } = await reopened.json();
    assert.deepEqual(entries.map(({ name, score, distance, anglePoints }) => [name, score, distance, anglePoints]), [
      ["DRIFT", 1200, 1090, 47],
      ["NIGHT", 1200, 1020, 18],
      ["SABLE", 1000, 930, 0],
    ]);
  } finally {
    await runtime?.dispose();
    if (dirname(directory) === tempRoot && basename(directory).startsWith("td-score-sqlite-")) {
      await rm(directory, { recursive: true, force: true });
    }
  }
});

test("Adds angle points to an existing leaderboard while preserving scores and replay IDs", async () => {
  const tempRoot = await realpath(tmpdir());
  const directory = await mkdtemp(join(tempRoot, "td-score-sqlite-"));
  let runtime;
  try {
    runtime = await makeRuntime(directory, true);
    assert.equal((await runtime.dispatchFetch(scoreUrl)).status, 204);
    await runtime.dispose();
    runtime = undefined;

    runtime = await makeRuntime(directory);
    const response = await runtime.dispatchFetch(scoreUrl);
    assert.equal(response.status, 200);
    const { entries } = await response.json();
    assert.equal(entries.length, 1);
    assert.equal(entries[0].id, "1".repeat(64));
    assert.equal(entries[0].createdAt, "2026-01-02T03:04:05.000Z");
    assert.equal(entries[0].anglePoints, 0);
    assert.equal(entries[0].score, 1000);
    const duplicate = await post(runtime, { name: "OTHER", replay: "first" });
    assert.deepEqual(await duplicate.json(), { entry: entries[0] });
    const posted = await post(runtime, { name: "DRIFT", replay: "third" });
    assert.equal((await posted.json()).entry.anglePoints, 47);
  } finally {
    await runtime?.dispose();
    if (dirname(directory) === tempRoot && basename(directory).startsWith("td-score-sqlite-")) {
      await rm(directory, { recursive: true, force: true });
    }
  }
});
