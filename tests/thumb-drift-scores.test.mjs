import assert from "node:assert/strict";
import { mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { Miniflare } from "miniflare";
import ts from "typescript";
import { BLOCKED_SCORE_TAG_MESSAGE, isBlockedScoreTag, publicScoreTag } from "../worker/thumb-drift-tag-filter.mjs";

const scoreUrl = "http://leaderboard.local/thumb-drift/api/scores";
const dailyUrl = "http://leaderboard.local/thumb-drift/api/daily";
const expresswayUrl = "http://leaderboard.local/thumb-drift/api/expressway";
const workerSource = new URL("../worker/thumb-drift-scores.ts", import.meta.url);
const tagFilterSource = new URL("../worker/thumb-drift-tag-filter.mjs", import.meta.url);

const replayFixture = `
  export const RANKED_RULES = "fixture-rules-v1";
  export const EXPRESSWAY_RANKED_RULES = "fixture-expressway-v1";
  export async function verifyExpresswayReplay(replay) {
    if (replay?.mode !== "expressway" || replay.version !== EXPRESSWAY_RANKED_RULES) return null;
    const index = ["chains", "far", "points", "zero"].indexOf(replay.sample);
    if (index < 0) return null;
    return {
      id: (index+100).toString(16).padStart(64, "0"), car: "Sable 180",
      score: [1000,900,1200,700][index], distance: [930,2000,1090,800][index],
      scrapes: 3, nearMisses: 5, anglePoints: 80, playedSeconds: 31,
      longestChainTicks: [1200,400,720,0][index], longestChainSeconds: [10,10/3,6,0][index],
      reason: "Hard wall impact",
    };
  }
  export async function verifyReplay(replay) {
    if (replay && typeof replay === "object") {
      if (replay.crossMidnight) globalThis.testClockAdvance = 10;
      replay = replay.sample;
    }
    const runs = ["first", "second", "third", "far"];
    const index = runs.indexOf(replay === "first-again" ? "first" : replay);
    const filler = typeof replay === "string" && /^lap-[0-9]{2}$/.test(replay) ? Number(replay.slice(4)) : null;
    if (index<0 && filler===null) return null;
    if (filler!==null) {
      return {
        id: (filler + 16).toString(16).padStart(64, "0"), car: "Sable 180",
        score: filler, distance: filler, scrapes: 0, kisses: 0, nearMisses: 0, driftSeconds: 0,
        longestDriftTicks: 0, anglePoints: 0, wetDriftSeconds: 0, freightPasses: 0, patrolClears: 0,
        playedSeconds: 1, reason: "Hard wall impact",
      };
    }
    return {
      id: String(index + 1).repeat(64), car: index===2 ? "Ridgeback X4" : "Sable 180",
      score: replay === "first-again" ? 999999 : [1000, 1200, 1200, 900][index],
      distance: [930, 1020, 1090, 2000][index],
      scrapes: 3, kisses: [2,4,4,0][index], nearMisses: [1,5,3,0][index], driftSeconds: 12.4,
      longestDriftTicks: replay === "first-again" ? 1200 : [960,0,400,200][index],
      anglePoints: [0,18,47,16][index],
      wetDriftSeconds: [5.1,0,4.1,1][index], freightPasses: 1, patrolClears: 0,
      playedSeconds: 29, reason: "Hard wall impact",
    };
  }
`;

const legacySchemaFixture = legacy => {
  const hasAngle = legacy !== "before-angle";
  const beforeModeration = legacy === "before-moderation";
  const tagRule = legacy === "short-tags" || beforeModeration
    ? "CONSTRAINT allowed_public_tag CHECK (length(name) BETWEEN 1 AND 5)"
    : "CHECK (length(name) = 5 AND name NOT GLOB '*[^A-Z]*')";
  const originalTag = beforeModeration ? "NIGGR" : legacy === "short-tags" ? "A! 7" : "SABLE";
  return `
  export class ThumbDriftScores {
    constructor(state) {
      this.db = state.storage.sql;
    }
    async fetch(request) {
      const url = new URL(request.url);
      if (url.searchParams.has("raw")) {
        return Response.json(this.db.exec("SELECT id, name, score, created_at FROM thumb_drift_scores ORDER BY score DESC").toArray());
      }
      this.db.exec(\`CREATE TABLE thumb_drift_scores (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL ${tagRule},
        car TEXT NOT NULL,
        score INTEGER NOT NULL,
        distance REAL NOT NULL,
        scrapes INTEGER NOT NULL,
        kisses INTEGER NOT NULL,
        near_misses INTEGER NOT NULL,
        ${hasAngle ? "angle_points INTEGER NOT NULL DEFAULT 0 CHECK (angle_points >= 0)," : ""}
        drift_seconds REAL NOT NULL,
        wet_drift_seconds REAL NOT NULL,
        freight_passes INTEGER NOT NULL,
        patrol_clears INTEGER NOT NULL,
        played_seconds REAL NOT NULL,
        reason TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      ) STRICT\`);
      this.db.exec("CREATE INDEX thumb_drift_scores_rank ON thumb_drift_scores (score DESC, distance DESC, created_at ASC, id ASC)");
      this.db.exec("INSERT INTO thumb_drift_scores VALUES (?, ?, ?, ?, ?, ?, ?, ?, ${hasAngle ? "?, " : ""}?, ?, ?, ?, ?, ?, ?)",
        "1".repeat(64), "${originalTag}", "Sable 180", 1000, 930, 3, 2, 1, ${hasAngle ? "24, " : ""}12.4, 5.1, 1, 0, 29,
        "Hard wall impact", "2026-01-02T03:04:05.000Z");
      ${beforeModeration ? `
        this.db.exec(\`INSERT INTO thumb_drift_scores
          SELECT ?, 'BOOBZ', car, 1200, distance + 100, scrapes, kisses, near_misses, angle_points,
          drift_seconds, wet_drift_seconds, freight_passes, patrol_clears, played_seconds, reason, created_at
          FROM thumb_drift_scores WHERE id = ?\`, "2".repeat(64), "1".repeat(64));
        if (url.pathname === "/thumb-drift/api/daily") {
          this.db.exec("CREATE TABLE daily_rules (slot INTEGER PRIMARY KEY, rules TEXT NOT NULL) STRICT");
          this.db.exec("INSERT INTO daily_rules VALUES (1, ?)", "fixture-rules-v1");
        }
      ` : ""}
      return new Response(null, { status: 204 });
    }
  }
  export function handleThumbDriftScores(request, namespace) {
    const url = new URL(request.url);
    const name = url.pathname === "/thumb-drift/api/daily"
      ? "thumb-drift-daily-v1:" + url.searchParams.get("day") : "thumb-drift-scores-v1";
    return namespace.get(namespace.idFromName(name)).fetch(request.url);
  }
`;
};

async function makeRuntime(directory, legacy, clock) {
  let source = legacy ? legacySchemaFixture(legacy) : await readFile(workerSource, "utf8");
  if (clock) {
    source = `const fixtureClock = () => ${Date.parse(clock.now)} + (globalThis.testClockAdvance ?? 0);\n` +
      source.replaceAll("Date.now()", "fixtureClock()");
  }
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
      { type: "ESModule", path: "thumb-drift-tag-filter.mjs", contents: await readFile(tagFilterSource, "utf8") },
      { type: "ESModule", path: "thumb-drift-replay.mjs", contents: clock?.replaySource ??
        (clock?.rules ? replayFixture.replace("fixture-rules-v1", clock.rules) : replayFixture) },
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

function postDaily(runtime, fields) {
  return runtime.dispatchFetch(dailyUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: new URL(dailyUrl).origin },
    body: JSON.stringify(fields),
  });
}

test("Expressway has separate score, distance, and chain standings and rejects submissions across modes", async () => {
  const tempRoot = await realpath(tmpdir());
  const directory = await mkdtemp(join(tempRoot, "td-expressway-"));
  const clock = { now: "2026-01-05T13:30:00.000Z" };
  let runtime = await makeRuntime(directory, null, clock);
  const send = fields => runtime.dispatchFetch(expresswayUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: new URL(expresswayUrl).origin },
    body: JSON.stringify(fields),
  });
  try {
    const empty = await (await runtime.dispatchFetch(expresswayUrl + "?boards=top")).json();
    assert.deepEqual(empty, {
      entries: [], boards: { score: [], distance: [], longestChain: [] },
      rules: "fixture-expressway-v1", canSubmit: true,
    });
    const makeReplay = sample => ({ mode: "expressway", version: empty.rules, sample });
    const regular = await post(runtime, { name: "BASE", replay: "first" });
    assert.equal(regular.status, 200);
    const { day, seed, rules } = await (await runtime.dispatchFetch(dailyUrl)).json();
    assert.equal((await postDaily(runtime, { day, name: "DAILY", replay: { seed, version: rules, sample: "first" } })).status, 200);

    assert.equal((await send({ name: "FIRST", replay: "first" })).status, 422);
    assert.equal((await send({ name: "FIRST", replay: { ...makeReplay("chains"), version: rules } })).status, 422);
    assert.equal((await post(runtime, { name: "CHAIN", replay: makeReplay("chains") })).status, 422);
    assert.equal((await postDaily(runtime, { day, name: "CHAIN",
      replay: { ...makeReplay("chains"), seed, version: rules } })).status, 422);
    assert.equal((await runtime.dispatchFetch(expresswayUrl + "?board=nearMisses")).status, 400);
    assert.equal((await send({ name: "P3N15", replay: makeReplay("chains") })).status, 400);

    for (const [name, sample] of [["CHAIN", "chains"], ["MILES", "far"], ["WELL", "points"], ["ZERO", "zero"]]) {
      const response = await send({ name, replay: makeReplay(sample) });
      assert.equal(response.status, 200);
      assert.equal((await response.json()).entry.name, name);
    }
    const duplicate = await send({ name: "OTHER", replay: makeReplay("chains") });
    const { entry: saved } = await duplicate.json();
    assert.equal(saved.name, "CHAIN");
    assert.equal(saved.longestChainSeconds, 10);
    assert.equal(saved.longestChainTicks, 1200);

    await runtime.dispose();
    runtime = await makeRuntime(directory, null, clock);
    const summary = await (await runtime.dispatchFetch(expresswayUrl + "?boards=top")).json();
    assert.deepEqual(summary.boards.score.map(entry => entry.name), ["WELL", "CHAIN", "MILES", "ZERO"]);
    assert.deepEqual(summary.boards.distance.map(entry => entry.name), ["MILES", "WELL", "CHAIN", "ZERO"]);
    assert.deepEqual(summary.boards.longestChain.map(entry => entry.name), ["CHAIN", "WELL", "MILES"]);
    const full = await (await runtime.dispatchFetch(expresswayUrl + "?board=longestChain")).json();
    assert.deepEqual(full.entries, summary.boards.longestChain);
    assert.deepEqual((await (await runtime.dispatchFetch(scoreUrl)).json()).entries.map(entry => entry.name), ["BASE"]);
    assert.deepEqual((await (await runtime.dispatchFetch(dailyUrl)).json()).entries.map(entry => entry.name), ["DAILY"]);
  } finally {
    await runtime.dispose();
    assert.equal(dirname(directory).toLowerCase(), tempRoot.toLowerCase());
    assert.ok(basename(directory).startsWith("td-expressway-"));
    await rm(directory, { recursive: true, force: true });
  }
});

const blockedTags = [
  "NIGGA", "NIGGR", "FAGGT", "PENIS", "N1GGR", "N*GGA", "F4GGT", "F A G",
  "P*NIS", "P3N15", "F*CK", "SH!T", "NAZI", "NAZ1", "K K K", "HITLR", "CUM", "JIZZ", "R4PE",
];
const allowedTags = ["BOOBZ", "GAY", "QUEER", "NIGER", "N1GER", "HOMIE", "FANG", "F-G", "FCK", "PNIS", " A!7 "];

test("Score tag filter catches common disguises and preserves neutral tags and player spelling", () => {
  for (const tag of blockedTags) {
    assert.equal(isBlockedScoreTag(tag), true, tag);
    assert.equal(publicScoreTag(tag), "ANON");
  }
  for (const tag of allowedTags) {
    assert.equal(isBlockedScoreTag(tag), false, tag);
    assert.equal(publicScoreTag(tag), tag);
  }
});

test("The regular and current Daily APIs reject new blocked tags and accept BOOBZ", async () => {
  const runtime = await makeRuntime(undefined, null, { now: "2026-01-05T13:30:00.000Z" });
  try {
    const { day, seed, rules } = await (await runtime.dispatchFetch(dailyUrl)).json();
    for (const name of blockedTags) {
      const regular = await post(runtime, { name, replay: "first" });
      const daily = await postDaily(runtime, { day, name, replay: { seed, version: rules, sample: "first" } });
      for (const response of [regular, daily]) {
        assert.equal(response.status, 400, name);
        assert.deepEqual(await response.json(), { error: BLOCKED_SCORE_TAG_MESSAGE });
      }
    }
    assert.deepEqual((await (await runtime.dispatchFetch(scoreUrl)).json()).entries, []);
    assert.deepEqual((await (await runtime.dispatchFetch(dailyUrl)).json()).entries, []);
    const regular = await post(runtime, { name: "BOOBZ", replay: "first" });
    const daily = await postDaily(runtime, { day, name: "BOOBZ", replay: { seed, version: rules, sample: "first" } });
    for (const response of [regular, daily]) {
      assert.equal(response.status, 200);
      assert.equal((await response.json()).entry.name, "BOOBZ");
    }
  } finally {
    await runtime.dispose();
  }
});

test("Earlier tags are anonymous on regular boards, Daily archives and duplicate save receipts without rewriting rows", async () => {
  const tempRoot = await realpath(tmpdir());
  const directory = await mkdtemp(join(tempRoot, "td-tag-redaction-"));
  const archiveUrl = dailyUrl + "?day=2026-01-02";
  const clock = { now: "2026-01-05T13:30:00.000Z" };
  let runtime;
  try {
    runtime = await makeRuntime(directory, "before-moderation");
    assert.equal((await runtime.dispatchFetch(scoreUrl)).status, 204);
    assert.equal((await runtime.dispatchFetch(archiveUrl)).status, 204);
    const rawScores = await (await runtime.dispatchFetch(scoreUrl + "?raw=1")).json();
    const rawArchive = await (await runtime.dispatchFetch(archiveUrl + "&raw=1")).json();
    assert.deepEqual(rawScores.map(row => row.name), ["BOOBZ", "NIGGR"]);
    assert.deepEqual(rawArchive, rawScores);
    await runtime.dispose();

    runtime = await makeRuntime(directory, null, clock);
    for (const url of [scoreUrl, archiveUrl]) {
      const joiner = url.includes("?") ? "&" : "?";
      const full = await (await runtime.dispatchFetch(url + joiner + "board=distance")).json();
      const summary = await (await runtime.dispatchFetch(url + joiner + "boards=top")).json();
      if (url === archiveUrl) assert.equal(full.canSubmit, false);
      for (const entries of [full.entries, summary.entries, summary.boards.nearMisses]) {
        assert.deepEqual(entries.map(entry => entry.name).sort(), ["ANON", "BOOBZ"]);
      }
      assert.deepEqual(full.entries.map(({ id, score }) => [id, score]), rawScores.map(({ id, score }) => [id, score]));
    }
    const duplicate = await post(runtime, { name: "FRESH", replay: "first-again" });
    const { entry } = await duplicate.json();
    assert.equal(entry.name, "ANON");
    assert.equal(entry.id, "1".repeat(64));
    assert.equal(entry.score, 1000);
    await runtime.dispose();

    runtime = await makeRuntime(directory, "before-moderation");
    assert.deepEqual(await (await runtime.dispatchFetch(scoreUrl + "?raw=1")).json(), rawScores);
    assert.deepEqual(await (await runtime.dispatchFetch(archiveUrl + "&raw=1")).json(), rawArchive);
  } finally {
    await runtime?.dispose();
    if (dirname(directory) === tempRoot && basename(directory).startsWith("td-tag-redaction-")) {
      await rm(directory, { recursive: true, force: true });
    }
  }
});

test("Daily Drift uses one UTC route and keeps archived positions independent of regular scores", async () => {
  const tempRoot = await realpath(tmpdir());
  const directory = await mkdtemp(join(tempRoot, "td-daily-sqlite-"));
  const day = "2026-01-05";
  const beforeClose = day + "T23:59:59.995Z";
  const rollover = "2026-01-06T00:00:00.000Z";
  let runtime;
  try {
    runtime = await makeRuntime(directory, null, { now: beforeClose });
    const openingResponse = await runtime.dispatchFetch(dailyUrl);
    assert.equal(openingResponse.headers.get("cache-control"), "no-store");
    const opening = await openingResponse.json();
    assert.deepEqual(opening, {
      entries: [], day, seed: 1513914194, rules: "fixture-rules-v1",
      opensAt: day + "T00:00:00.000Z", closesAt: rollover, serverTime: beforeClose, canSubmit: true,
    });
    const { seed, rules } = opening;
    const first = { day, name: "ONE", replay: { seed, version: rules, sample: "first" } };
    const second = { day, name: "TWO", replay: { seed, version: rules, sample: "second" } };
    const unusedLater = { day, name: "THREE", replay: { seed, version: rules, sample: "third" } };
    assert.deepEqual(await (await runtime.dispatchFetch(dailyUrl + "?day=" + day)).json(), opening);
    for (const badDay of ["2026-02-29", "2026-1-5", "2026-01-06", "2026-01-05T01:00:00Z"]) {
      assert.equal((await runtime.dispatchFetch(dailyUrl + "?day=" + badDay)).status, 400, badDay);
    }
    assert.equal((await postDaily(runtime, { ...first, replay: { ...first.replay, seed: seed + 1 } })).status, 422);
    assert.equal((await postDaily(runtime, { ...first, replay: { ...first.replay, version: "old" } })).status, 422);
    assert.equal((await postDaily(runtime, { ...first, replay: { ...first.replay, sample: "invalid" } })).status, 422);
    const posted = await (await postDaily(runtime, { ...first, score: 2_000_000 })).json();
    assert.equal(posted.entry.score, 1000);
    assert.equal(posted.entry.createdAt, beforeClose);
    assert.equal(posted.serverTime, beforeClose);
    const duplicate = await postDaily(runtime, { ...first, name: "ALIAS", replay: { ...first.replay, sample: "first-again" } });
    assert.deepEqual((await duplicate.json()).entry, posted.entry);
    assert.equal((await postDaily(runtime, second)).status, 200);
    const summary = await (await runtime.dispatchFetch(dailyUrl + "?boards=top")).json();
    assert.deepEqual(summary.entries.map(entry => entry.name), ["TWO", "ONE"]);
    assert.deepEqual(summary.boards.longestDrift.map(entry => entry.name), ["ONE"]);
    const regular = await (await runtime.dispatchFetch(scoreUrl)).json();
    assert.deepEqual(regular.entries, []);
    await runtime.dispose();

    runtime = await makeRuntime(directory, null, { now: beforeClose, rules: "fixture-rules-v2" });
    const sameDay = await (await runtime.dispatchFetch(dailyUrl)).json();
    assert.equal(sameDay.rules, rules, "A build update must not change today’s replay rules");
    assert.equal((await postDaily(runtime, { ...unusedLater, replay: { ...unusedLater.replay, version: "fixture-rules-v2" } })).status, 422);
    await runtime.dispose();

    runtime = await makeRuntime(directory, null, { now: rollover, rules: "fixture-rules-v2" });
    const archive = await (await runtime.dispatchFetch(dailyUrl + "?day=" + day + "&board=distance")).json();
    assert.equal(archive.canSubmit, false);
    assert.equal(archive.rules, rules);
    assert.equal(archive.serverTime, rollover);
    assert.deepEqual(archive.entries.map(entry => entry.name), ["TWO", "ONE"]);
    assert.equal((await postDaily(runtime, unusedLater)).status, 409);
    assert.deepEqual(await (await runtime.dispatchFetch(dailyUrl + "?day=" + day + "&board=distance")).json(), archive);
    const fresh = await (await runtime.dispatchFetch(dailyUrl)).json();
    assert.equal(fresh.day, "2026-01-06");
    assert.equal(fresh.opensAt, rollover);
    assert.equal(fresh.closesAt, "2026-01-07T00:00:00.000Z");
    assert.equal(fresh.canSubmit, true);
    assert.equal(fresh.rules, "fixture-rules-v2");
    assert.notEqual(fresh.seed, seed);
    assert.deepEqual(fresh.entries, []);
  } finally {
    await runtime?.dispose();
    if (dirname(directory) === tempRoot && basename(directory).startsWith("td-daily-sqlite-")) {
      await rm(directory, { recursive: true, force: true });
    }
  }
});

test("Daily Drift rejects a replay if verification runs past midnight", async () => {
  const runtime = await makeRuntime(undefined, null, { now: "2026-01-05T23:59:59.995Z" });
  try {
    const { day, seed, rules } = await (await runtime.dispatchFetch(dailyUrl)).json();
    const response = await postDaily(runtime, { day, name: "LATE", replay: { seed, version: rules, sample: "first", crossMidnight: true } });
    assert.equal(response.status, 409);
    const { entries } = await (await runtime.dispatchFetch(dailyUrl + "?day=" + day)).json();
    assert.deepEqual(entries, []);
  } finally {
    await runtime.dispose();
  }
});

test("Daily Drift accepts an actual fixed-step game replay and grades it with the published worker source", async () => {
  const replaySource = await readFile(new URL("../worker/thumb-drift-replay.mjs", import.meta.url), "utf8");
  const simulationCode = replaySource + "\nexport { newRun, stepRun, FIXED_STEP };\n";
  const sim = await import("data:text/javascript;base64," + Buffer.from(simulationCode).toString("base64"));
  const runtime = await makeRuntime(undefined, null, { now: "2026-01-05T13:30:00.000Z", replaySource });
  try {
    const { day, seed, rules } = await (await runtime.dispatchFetch(dailyUrl)).json();
    assert.equal(rules, sim.RANKED_RULES);
    const run = sim.newRun(0, { seed });
    let ticks = 0;
    for (; !run.wreck && ticks < 12_000; ticks++) sim.stepRun(run, 1, sim.FIXED_STEP);
    assert.ok(run.wreck);
    const replay = { version: rules, seed, car: 0, inputs: [1, ticks] };
    const expected = await sim.verifyReplay(replay);
    assert.ok(expected);
    const saved = await postDaily(runtime, { day, name: "DRIFT", replay });
    assert.equal(saved.status, 200);
    const { entry } = await saved.json();
    assert.equal(entry.id, expected.id);
    assert.equal(entry.score, expected.score);
    assert.equal(entry.distance, expected.distance);
    const result = await (await runtime.dispatchFetch(dailyUrl + "?board=distance")).json();
    assert.deepEqual(result.entries, [entry]);
  } finally {
    await runtime.dispose();
  }
});

test("An actual fixed-step Expressway replay verifies and cannot be modified or posted to Endless", async () => {
  const replaySource = await readFile(new URL("../worker/thumb-drift-replay.mjs", import.meta.url), "utf8");
  const simulationCode = replaySource + "\nexport { expresswayNewRun, stepExpresswayRun, FIXED_STEP };\n";
  const sim = await import("data:text/javascript;base64," + Buffer.from(simulationCode).toString("base64"));
  const runtime = await makeRuntime(undefined, null, { now: "2026-01-05T13:30:00.000Z", replaySource });
  try {
    const { rules } = await (await runtime.dispatchFetch(expresswayUrl)).json();
    assert.equal(rules, sim.EXPRESSWAY_RANKED_RULES);
    assert.notEqual(rules, sim.RANKED_RULES);
    const seed = 26;
    const run = sim.expresswayNewRun(0, { seed });
    let ticks = 0;
    for (; !run.wreck && ticks < 12_000; ticks++) sim.stepExpresswayRun(run, -2, sim.FIXED_STEP);
    assert.ok(run.wreck);
    const replay = { mode: "expressway", version: rules, seed, car: 0, inputs: [-2, ticks] };
    const expected = await sim.verifyExpresswayReplay(replay);
    assert.ok(expected);
    assert.equal(expected.score, Math.floor(run.expressway.score));
    assert.equal(expected.distance, Math.floor(run.wreck.distance));
    assert.equal(expected.longestChainTicks, Math.round(run.expressway.bestChain / sim.FIXED_STEP));
    assert.equal(await sim.verifyReplay(replay), null);
    assert.equal(await sim.verifyExpresswayReplay({ ...replay, inputs: [-2, ticks + 1] }), null);
    assert.equal(await sim.verifyExpresswayReplay({ ...replay, inputs: [-2, ticks - 1] }), null);
    assert.equal(await sim.verifyExpresswayReplay({ ...replay, inputs: [-2, 10, -2, ticks - 10] }), null);

    const response = await runtime.dispatchFetch(expresswayUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: new URL(expresswayUrl).origin },
      body: JSON.stringify({ name: "WAY", replay: { ...replay, score: 999999 } }),
    });
    assert.equal(response.status, 200);
    const { entry } = await response.json();
    for (const [key, value] of Object.entries(expected)) assert.equal(entry[key], value);
    const standing = await (await runtime.dispatchFetch(expresswayUrl + "?board=score")).json();
    assert.deepEqual(standing.entries, [entry]);
    assert.deepEqual((await (await runtime.dispatchFetch(scoreUrl)).json()).entries, []);
  } finally {
    await runtime.dispose();
  }
});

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
    for (const name of ["SaBLE", "", "   ", "ABCDEF", "A\n", "A\tB", "A\u0000B", "Ａ"]) {
      assert.equal((await post(runtime, { name, replay: "first" })).status, 400, JSON.stringify(name));
    }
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

    const result = await post(runtime, { name: "SABLE", replay: "first", score: 900000, longestDriftTicks: 900000 });
    assert.equal(result.status, 200);
    const { entry } = await result.json();
    assert.equal(entry.score, 1000);
    assert.equal(entry.nearMisses, 1);
    assert.equal(entry.scrapes, 3);
    assert.equal(entry.anglePoints, 0);
    assert.equal(entry.longestDriftTicks, 960);
    assert.ok(Number.isFinite(Date.parse(entry.createdAt)));
    const duplicate = await post(runtime, { name: "OTHER", replay: "first-again" });
    assert.deepEqual(await duplicate.json(), { entry });
    assert.equal((await post(runtime, { name: "7", replay: "second" })).status, 200);
    const offroader = await post(runtime, { name: "D R!-", replay: "third" });
    assert.equal(offroader.status, 200);
    assert.equal((await offroader.json()).entry.car,"Dunham 66");
    await runtime.dispose();
    runtime = undefined;

    runtime = await makeRuntime(directory);
    const reopened = await runtime.dispatchFetch(scoreUrl);
    const { entries } = await reopened.json();
    assert.equal(entries[0].car,"Dunham 66");
    assert.deepEqual(entries.map(({ name, score, distance, anglePoints }) => [name, score, distance, anglePoints]), [
      ["D R!-", 1200, 1090, 47],
      ["7", 1200, 1020, 18],
      ["SABLE", 1000, 930, 0],
    ]);
  } finally {
    await runtime?.dispose();
    if (dirname(directory) === tempRoot && basename(directory).startsWith("td-score-sqlite-")) {
      await rm(directory, { recursive: true, force: true });
    }
  }
});

for (const legacy of ["before-angle","with-angle","short-tags"]) test(`Preserves posted scores from the ${legacy} schema and backfills a replay on resubmission`, async () => {
  const tempRoot = await realpath(tmpdir());
  const directory = await mkdtemp(join(tempRoot, "td-score-sqlite-"));
  let runtime;
  try {
    runtime = await makeRuntime(directory, legacy);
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
    assert.equal(entries[0].anglePoints, legacy === "before-angle" ? 0 : 24);
    assert.equal(entries[0].score, 1000);
    assert.equal(entries[0].name, legacy === "short-tags" ? "A! 7" : "SABLE");
    assert.equal(entries[0].longestDriftTicks, null);
    const opening = await runtime.dispatchFetch(scoreUrl + "?board=longestDrift");
    assert.deepEqual((await opening.json()).entries, []);
    const duplicate = await post(runtime, { name: "OTHER", replay: "first" });
    const backfilled = { ...entries[0], longestDriftTicks: 960 };
    assert.deepEqual(await duplicate.json(), { entry: backfilled });
    const driftBoard = await runtime.dispatchFetch(scoreUrl + "?board=longestDrift");
    assert.deepEqual((await driftBoard.json()).entries, [backfilled]);
    const symbolOnly = await post(runtime, { name: "!", replay: "second" });
    assert.equal(symbolOnly.status, 200);
    assert.equal((await symbolOnly.json()).entry.name, "!");
    const posted = await post(runtime, { name: " Z ? ", replay: "third" });
    assert.equal(posted.status, 200);
    const latest = await runtime.dispatchFetch(scoreUrl);
    const board = await latest.json();
    assert.deepEqual(board.entries.map(entry=>entry.name), [" Z ? ", "!", entries[0].name]);
    assert.equal(board.entries[0].anglePoints, 47);
  } finally {
    await runtime?.dispose();
    if (dirname(directory) === tempRoot && basename(directory).startsWith("td-score-sqlite-")) {
      await rm(directory, { recursive: true, force: true });
    }
  }
});

test("Summary and full boards grade all saved replays by their selected metric", async () => {
  const runtime = await makeRuntime();
  try {
    const names = entries => entries.map(entry => entry.name);
    for (const [name, replay] of [["ONE","first"],["TWO","second"],["THREE","third"],["FAR","far"]]) {
      assert.equal((await post(runtime, { name, replay })).status, 200);
    }
    for (let i = 0; i < 50; i++) {
      const result = await post(runtime, { name: "LAP", replay: `lap-${String(i).padStart(2,"0")}` });
      assert.equal(result.status, 200);
    }
    const summary = await runtime.dispatchFetch(scoreUrl + "?boards=top");
    assert.equal(summary.status, 200);
    const { entries, boards, canSubmit } = await summary.json();
    assert.equal(canSubmit, true);
    assert.deepEqual(entries, boards.score);
    const expected = {
      distance: ["FAR","THREE","TWO","ONE","LAP"],
      score: ["THREE","TWO","ONE","FAR","LAP"],
      longestDrift: ["ONE","THREE","FAR"],
      nearMisses: ["TWO","THREE","ONE"],
      kisses: ["THREE","TWO","ONE"],
      wetDrift: ["ONE","THREE","FAR"],
      deepDrift: ["THREE","TWO","FAR"],
    };
    assert.deepEqual(Object.fromEntries(Object.entries(boards).map(([board, rows]) => [board, names(rows)])), expected);
    for (const [board, top] of Object.entries(boards)) {
      const full = await runtime.dispatchFetch(scoreUrl + "?board=" + board);
      assert.equal(full.status, 200);
      const { entries } = await full.json();
      assert.deepEqual(entries.slice(0, 5), top);
      assert.equal(entries.length, board === "score" || board === "distance" ? 50 : top.length);
    }
    assert.equal((await runtime.dispatchFetch(scoreUrl + "?board=__proto__")).status, 400);
  } finally {
    await runtime.dispose();
  }
});
