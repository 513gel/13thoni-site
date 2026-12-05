import * as ranked from "./thumb-drift-replay.mjs";
import { BLOCKED_SCORE_TAG_MESSAGE, isBlockedScoreTag, publicScoreTag } from "./thumb-drift-tag-filter.mjs";

const { RANKED_RULES, verifyReplay } = ranked;

type RateLimiter = { limit(options: { key: string }): Promise<{ success: boolean }> };
type VerifiedRun = NonNullable<Awaited<ReturnType<typeof verifyReplay>>>;
type Entry = Omit<VerifiedRun, "name" | "longestDriftTicks"> & {
  name: string; createdAt: string; longestDriftTicks: number | null;
};

function publicScoreEntry<T extends { name: string }>(entry: T): T {
  return { ...entry, name: publicScoreTag(entry.name) };
}

const BODY_LIMIT = 64 * 1024;
const BOARD_SIZE = 50;
const SUMMARY_SIZE = 5;
export const DAILY_DRIFT_PATH = "/thumb-drift/api/daily";
export const EXPRESSWAY_PATH = "/thumb-drift/api/expressway";
const UTC_DAY_MS = 86_400_000;
const DAILY_SEED_SALT = 0x1404da11;
const TAG_CHARACTERS = "A-Z0-9 !?.+_@#&*-";
const INVALID_TAG_CHARACTER = new RegExp(`[^${TAG_CHARACTERS}]`);
const RANK_COLUMNS = {
  distance: "distance",
  score: "score",
  longestDrift: "longest_drift_ticks",
  nearMisses: "near_misses",
  kisses: "kisses",
  wetDrift: "wet_drift_seconds",
  deepDrift: "angle_points",
} as const;
type Board = keyof typeof RANK_COLUMNS;
const BOARDS = Object.keys(RANK_COLUMNS) as Board[];
const LONGEST_DRIFT_COLUMN = "longest_drift_ticks INTEGER CHECK (longest_drift_ticks >= 0)";
const SCORE_STORAGE_COLUMNS = [
  "id", "name", "car", "score", "distance", "scrapes", "kisses", "near_misses", "angle_points",
  "drift_seconds", "longest_drift_ticks", "wet_drift_seconds", "freight_passes", "patrol_clears",
  "played_seconds", "reason", "created_at",
];
const SCORE_COLUMNS = `id, name, CASE car WHEN 'Ridgeback X4' THEN 'Dunham 66' ELSE car END AS car,
  score, distance, scrapes, kisses,
  near_misses AS nearMisses, angle_points AS anglePoints, drift_seconds AS driftSeconds,
  longest_drift_ticks AS longestDriftTicks, wet_drift_seconds AS wetDriftSeconds,
  freight_passes AS freightPasses, patrol_clears AS patrolClears, played_seconds AS playedSeconds,
  reason, created_at AS createdAt`;

const SCORE_TABLE = `
  CREATE TABLE thumb_drift_scores (
    id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 64 AND id NOT GLOB '*[^0-9a-f]*'),
    name TEXT NOT NULL CONSTRAINT allowed_public_tag CHECK (
      length(name) BETWEEN 1 AND 5 AND trim(name) <> '' AND instr(name, char(0)) = 0 AND name NOT GLOB '*[^${TAG_CHARACTERS}]*'
    ),
    car TEXT NOT NULL,
    score INTEGER NOT NULL CHECK (score >= 0),
    distance REAL NOT NULL CHECK (distance >= 0),
    scrapes INTEGER NOT NULL CHECK (scrapes >= 0),
    kisses INTEGER NOT NULL CHECK (kisses >= 0),
    near_misses INTEGER NOT NULL CHECK (near_misses >= 0),
    angle_points INTEGER NOT NULL DEFAULT 0 CHECK (angle_points >= 0),
    drift_seconds REAL NOT NULL CHECK (drift_seconds >= 0),
    ${LONGEST_DRIFT_COLUMN},
    wet_drift_seconds REAL NOT NULL CHECK (wet_drift_seconds >= 0),
    freight_passes INTEGER NOT NULL CHECK (freight_passes >= 0),
    patrol_clears INTEGER NOT NULL CHECK (patrol_clears >= 0),
    played_seconds REAL NOT NULL CHECK (played_seconds >= 0),
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  ) STRICT;`;

const RANKINGS = Object.fromEntries(BOARDS.map(board => {
  const column = RANK_COLUMNS[board];
  const tieBreak = board === "distance" ? "score" : "distance";
  return [board, {
    index: board === "score" ? "thumb_drift_scores_rank" : `thumb_drift_scores_rank_${column}`,
    filter: board === "score" || board === "distance" ? "" : `WHERE ${column} > 0`,
    order: `${column} DESC, ${tieBreak} DESC, created_at ASC, id ASC`,
  }];
}));

type ExpresswayRun = NonNullable<Awaited<ReturnType<typeof ranked.verifyExpresswayReplay>>>;
type ExpresswayEntry = ExpresswayRun & { name: string; createdAt: string };

const EXPRESSWAY_RANKINGS = {
  score: { order: "score DESC, distance DESC, created_at ASC, id ASC", filter: "" },
  distance: { order: "distance DESC, score DESC, created_at ASC, id ASC", filter: "" },
  longestChain: { order: "longest_chain_ticks DESC, score DESC, created_at ASC, id ASC", filter: "WHERE longest_chain_ticks > 0" },
} as const;
type ExpresswayBoard = keyof typeof EXPRESSWAY_RANKINGS;
const EXPRESSWAY_BOARDS = Object.keys(EXPRESSWAY_RANKINGS) as ExpresswayBoard[];
const EXPRESSWAY_COLUMNS = `id, name, car, score, distance, scrapes,
  near_misses AS nearMisses, angle_points AS anglePoints, played_seconds AS playedSeconds,
  longest_chain_ticks AS longestChainTicks, longest_chain_seconds AS longestChainSeconds,
  reason, created_at AS createdAt`;

function openExpresswayStorage(state: DurableObjectState): SqlStorage {
  const db = state.storage.sql;
  state.storage.transactionSync(() => {
    db.exec(`CREATE TABLE IF NOT EXISTS thumb_drift_expressway_scores (
      id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 64 AND id NOT GLOB '*[^0-9a-f]*'),
      name TEXT NOT NULL CHECK (
        length(name) BETWEEN 1 AND 5 AND trim(name) <> '' AND instr(name, char(0)) = 0 AND name NOT GLOB '*[^${TAG_CHARACTERS}]*'
      ),
      car TEXT NOT NULL,
      rules TEXT NOT NULL,
      score INTEGER NOT NULL CHECK (score >= 0),
      distance INTEGER NOT NULL CHECK (distance >= 0),
      scrapes INTEGER NOT NULL CHECK (scrapes >= 0),
      near_misses INTEGER NOT NULL CHECK (near_misses >= 0),
      angle_points INTEGER NOT NULL CHECK (angle_points >= 0),
      played_seconds REAL NOT NULL CHECK (played_seconds >= 0),
      longest_chain_ticks INTEGER NOT NULL CHECK (longest_chain_ticks >= 0),
      longest_chain_seconds REAL NOT NULL CHECK (longest_chain_seconds >= 0),
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    ) STRICT`);
    for (const board of EXPRESSWAY_BOARDS) {
      const { filter, order } = EXPRESSWAY_RANKINGS[board];
      db.exec(`CREATE INDEX IF NOT EXISTS thumb_drift_expressway_rank_${board}
        ON thumb_drift_expressway_scores (${order}) ${filter}`);
    }
  });
  return db;
}

function openScoreStorage(state: DurableObjectState): SqlStorage {
  const db = state.storage.sql;
  const [table] = db.exec<{ sql: string }>(
    "SELECT sql FROM sqlite_schema WHERE type = 'table' AND name = 'thumb_drift_scores'",
  ).toArray();
  const hasShortTags = table?.sql.includes("CONSTRAINT allowed_public_tag");
  const columns = new Set(table
    ? db.exec<{ name: string }>("PRAGMA table_info(thumb_drift_scores)").toArray().map(column => column.name)
    : []);
  if (hasShortTags && columns.has("longest_drift_ticks")) return db;

  state.storage.transactionSync(() => {
    if (!table) {
      db.exec(SCORE_TABLE);
    } else if (hasShortTags) {
      db.exec(`ALTER TABLE thumb_drift_scores ADD COLUMN ${LONGEST_DRIFT_COLUMN}`);
    } else {
      const saveColumns = SCORE_STORAGE_COLUMNS.join(", ");
      const readColumns = SCORE_STORAGE_COLUMNS.map(column => {
        if (column === "angle_points" && !columns.has(column)) return "0";
        if (column === "longest_drift_ticks" && !columns.has(column)) return "NULL";
        return column;
      }).join(", ");
      db.exec("ALTER TABLE thumb_drift_scores RENAME TO thumb_drift_scores_legacy");
      db.exec(SCORE_TABLE);
      db.exec(`INSERT INTO thumb_drift_scores (${saveColumns}) SELECT ${readColumns} FROM thumb_drift_scores_legacy`);
      db.exec("DROP TABLE thumb_drift_scores_legacy");
    }
    for (const { index, order, filter } of Object.values(RANKINGS)) {
      db.exec(`CREATE INDEX IF NOT EXISTS ${index} ON thumb_drift_scores (${order}) ${filter}`);
    }
  });
  return db;
}

function json(value: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(value, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers },
  });
}

function todayUtc(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

function dailyWindow(day: unknown, now: number) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const opensAt = day + "T00:00:00.000Z";
  const opening = Date.parse(opensAt);
  if (!Number.isFinite(opening) || todayUtc(opening) !== day || opening > now) return null;
  const closing = opening + UTC_DAY_MS;
  let seed = Math.floor(opening / UTC_DAY_MS) ^ DAILY_SEED_SALT;
  seed = Math.imul(seed ^ (seed >>> 16), 0x21f0aaad);
  seed = Math.imul(seed ^ (seed >>> 15), 0x735a2d97);
  seed = (seed ^ (seed >>> 15)) >>> 0;
  return { day, seed, opensAt, closesAt: new Date(closing).toISOString(), closing, canSubmit: now < closing };
}

function dailyClosed() {
  return json({ error: "That Daily Drift is closed. Open today’s challenge to post a new run." }, 409);
}

async function readSubmission(request: Request): Promise<unknown> {
  if (Number(request.headers.get("content-length")) > BODY_LIMIT) {
    return json({ error: "This run is too large to post." }, 413);
  }
  if (!request.body) return json({ error: "Enter your name and include a run." }, 400);

  const bytes = new Uint8Array(BODY_LIMIT);
  const reader = request.body.getReader();
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > BODY_LIMIT - length) {
        await reader.cancel().catch(() => {});
        return json({ error: "This run is too large to post." }, 413);
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length))) as unknown;
  } catch {
    return json({ error: "The score submission couldn’t be read." }, 400);
  } finally {
    reader.releaseLock();
  }
}

export class ThumbDriftScores {
  private scoreStorage?: SqlStorage;
  private expresswayStorage?: SqlStorage;
  private pinnedDailyRules?: string;

  constructor(private readonly state: DurableObjectState) {}

  private get db() {
    return this.scoreStorage ??= openScoreStorage(this.state);
  }

  private get expresswayDb() {
    return this.expresswayStorage ??= openExpresswayStorage(this.state);
  }

  private expresswayEntries(board: ExpresswayBoard, limit: number): ExpresswayEntry[] {
    const { filter, order } = EXPRESSWAY_RANKINGS[board];
    return this.expresswayDb.exec<ExpresswayEntry>(`SELECT ${EXPRESSWAY_COLUMNS} FROM thumb_drift_expressway_scores
      ${filter} ORDER BY ${order} LIMIT ?`, limit).toArray().map(publicScoreEntry);
  }

  private async fetchExpressway(request: Request, query: URLSearchParams): Promise<Response> {
    const { EXPRESSWAY_RANKED_RULES: rules, verifyExpresswayReplay } = ranked;
    if (!rules || !verifyExpresswayReplay) return json({ error: "Expressway scores are temporarily unavailable." }, 503);
    const metadata = { rules, canSubmit: true };
    if (request.method === "GET") {
      if (query.get("boards") === "top") {
        const boards = Object.fromEntries(EXPRESSWAY_BOARDS.map(board =>
          [board, this.expresswayEntries(board, SUMMARY_SIZE)],
        ));
        return json({ entries: boards.score, boards, ...metadata });
      }
      const board = query.get("board") ?? "score";
      if (!Object.hasOwn(EXPRESSWAY_RANKINGS, board)) {
        return json({ error: "This leaderboard is unavailable." }, 400);
      }
      return json({ entries: this.expresswayEntries(board as ExpresswayBoard, BOARD_SIZE), ...metadata });
    }
    if (request.method !== "POST") return json({ error: "This method is unavailable." }, 405, { Allow: "GET, POST" });
    const { name, replay } = await request.json() as { name: string; replay: unknown };
    const run = await verifyExpresswayReplay(replay);
    if (!run) return json({ error: "This Expressway run couldn’t be verified." }, 422);

    this.expresswayDb.exec(`INSERT INTO thumb_drift_expressway_scores (
      id, name, car, rules, score, distance, scrapes, near_misses, angle_points,
      played_seconds, longest_chain_ticks, longest_chain_seconds, reason
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`,
    run.id, name, run.car, rules, run.score, run.distance, run.scrapes, run.nearMisses,
    run.anglePoints, run.playedSeconds, run.longestChainTicks, run.longestChainSeconds, run.reason);
    const entry = this.expresswayDb.exec<ExpresswayEntry>(
      `SELECT ${EXPRESSWAY_COLUMNS} FROM thumb_drift_expressway_scores WHERE id = ?`, run.id,
    ).one();
    return json({ entry: publicScoreEntry(entry) });
  }

  private dailyRules(canSubmit: boolean): string | undefined {
    if (this.pinnedDailyRules) return this.pinnedDailyRules;
    const storage = this.state.storage.sql;
    const [table] = storage.exec("SELECT name FROM sqlite_schema WHERE type = 'table' AND name = 'daily_rules'").toArray();
    if (!table) {
      if (!canSubmit) return;
      this.state.storage.transactionSync(() => {
        storage.exec(`CREATE TABLE daily_rules (
          slot INTEGER PRIMARY KEY CHECK (slot = 1), rules TEXT NOT NULL
        ) STRICT`);
        storage.exec("INSERT INTO daily_rules (slot, rules) VALUES (1, ?)", RANKED_RULES);
      });
    }
    return this.pinnedDailyRules = storage.exec<{ rules: string }>("SELECT rules FROM daily_rules WHERE slot = 1").one().rules;
  }

  private entries(board: Board, limit: number): Entry[] {
    const { filter, order } = RANKINGS[board];
    return this.db.exec<Entry>(`SELECT ${SCORE_COLUMNS} FROM thumb_drift_scores
      ${filter} ORDER BY ${order} LIMIT ?`, limit).toArray().map(publicScoreEntry);
  }

  async fetch(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);
      const query = url.searchParams;
      if (url.pathname === EXPRESSWAY_PATH) return await this.fetchExpressway(request, query);
      const now = Date.now();
      const isDaily = url.pathname === DAILY_DRIFT_PATH;
      const daily = isDaily ? dailyWindow(query.get("day"), now) : null;
      if (isDaily && !daily) return json({ error: "Choose a valid Daily Drift date." }, 400);
      if (daily && request.method === "POST" && !daily.canSubmit) return dailyClosed();
      const pinnedRules = daily && this.dailyRules(daily.canSubmit);
      const metadata = daily ? {
        day: daily.day, seed: daily.seed, rules: pinnedRules || RANKED_RULES,
        opensAt: daily.opensAt, closesAt: daily.closesAt,
        serverTime: new Date(now).toISOString(), canSubmit: daily.canSubmit,
      } : { canSubmit: true };
      if (request.method === "GET") {
        const entries = (board: Board, limit: number) => daily && !pinnedRules && !daily.canSubmit
          ? [] : this.entries(board, limit);
        if (query.get("boards") === "top") {
          const boards = Object.fromEntries(BOARDS.map(board => [board, entries(board, SUMMARY_SIZE)]));
          return json({ entries: boards.score, boards, ...metadata });
        }
        const board = query.get("board") ?? "score";
        if (!Object.hasOwn(RANK_COLUMNS, board)) return json({ error: "This leaderboard is unavailable." }, 400);
        return json({ entries: entries(board as Board, BOARD_SIZE), ...metadata });
      }
      if (request.method !== "POST") {
        return json({ error: "This method is unavailable." }, 405, { Allow: "GET, POST" });
      }
      const { name, replay } = await request.json() as { name: string; replay: unknown };
      if (replay && typeof replay === "object" && "mode" in replay && replay.mode === "expressway") {
        return json({ error: "Post this run to the Expressway leaderboard." }, 422);
      }
      if (daily && (!replay || typeof replay !== "object" ||
          !("seed" in replay) || replay.seed !== daily.seed || !("version" in replay) || replay.version !== pinnedRules)) {
        return json({ error: "This replay doesn’t match the route and rules for that Daily Drift." }, 422);
      }
      const run = await verifyReplay(replay);
      if (!run) return json({ error: "This run couldn’t be verified." }, 422);
      const verifiedAt = Date.now();
      if (daily && verifiedAt >= daily.closing) return dailyClosed();
      const postedAt = daily ? new Date(verifiedAt).toISOString() : null;

      this.db.exec(`INSERT INTO thumb_drift_scores (
        id, name, car, score, distance, scrapes, kisses, near_misses, angle_points, drift_seconds,
        longest_drift_ticks, wet_drift_seconds, freight_passes, patrol_clears, played_seconds, reason, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))) ON CONFLICT(id) DO UPDATE
      SET longest_drift_ticks = excluded.longest_drift_ticks
      WHERE thumb_drift_scores.longest_drift_ticks IS NULL AND excluded.longest_drift_ticks IS NOT NULL`,
      run.id, name, run.car, run.score, run.distance, run.scrapes, run.kisses, run.nearMisses,
      run.anglePoints, run.driftSeconds, run.longestDriftTicks ?? null, run.wetDriftSeconds,
      run.freightPasses, run.patrolClears, run.playedSeconds, run.reason, postedAt);
      const entry = this.db.exec<Entry>(
        `SELECT ${SCORE_COLUMNS} FROM thumb_drift_scores WHERE id = ?`, run.id,
      ).one();
      const publicEntry = publicScoreEntry(entry);
      return json(daily ? { entry: publicEntry, ...metadata, serverTime: postedAt } : { entry: publicEntry });
    } catch {
      return json({ error: "High scores are temporarily unavailable. Try again shortly." }, 503);
    }
  }
}

export async function handleThumbDriftScores(
  request: Request, namespace?: DurableObjectNamespace, limiter?: RateLimiter,
): Promise<Response> {
  const method = request.method;
  if (method !== "GET" && method !== "POST") {
    return json({ error: "This method is unavailable." }, 405, { Allow: "GET, POST" });
  }
  if (!namespace) return json({ error: "High scores are temporarily unavailable." }, 503);

  try {
    const url = new URL(request.url);
    const isDaily = url.pathname === DAILY_DRIFT_PATH;
    const isExpressway = url.pathname === EXPRESSWAY_PATH;
    const openBoard = (day?: string) => {
      const board = day ? "thumb-drift-daily-v1:" + day :
        isExpressway ? "thumb-drift-expressway-v1" : "thumb-drift-scores-v1";
      return namespace.get(namespace.idFromName(board));
    };
    if (method === "GET") {
      if (!isDaily) return await openBoard().fetch(url);
      const now = Date.now();
      const daily = dailyWindow(url.searchParams.get("day") ?? todayUtc(now), now);
      if (!daily) return json({ error: "Choose a valid Daily Drift date." }, 400);
      url.searchParams.set("day", daily.day);
      return await openBoard(daily.day).fetch(url);
    }

    const origin = request.headers.get("origin");
    if (origin && origin !== url.origin) {
      return json({ error: "Post your run from Kōwan Drift on 13th Oni." }, 403);
    }
    const type = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
    if (type !== "application/json") return json({ error: "The score submission must be JSON." }, 415);
    const visitor = request.headers.get("CF-Connecting-IP") ?? "unknown";
    const limiterKey = isDaily ? "daily:" + visitor : isExpressway ? "expressway:" + visitor : visitor;
    if (limiter && !(await limiter.limit({ key: limiterKey })).success) {
      return json({ error: "Too many attempts. Try posting again in a minute." }, 429, { "Retry-After": "60" });
    }

    const payload = await readSubmission(request);
    if (payload instanceof Response) return payload;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return json({ error: "Enter your name and include a run." }, 400);
    }
    const { name, replay, day } = payload as { name?: unknown; replay?: unknown; day?: unknown };
    if (typeof name !== "string" || name.length > 5 || !name.trim() || INVALID_TAG_CHARACTER.test(name)) {
      return json({ error: "Enter one to five letters, numbers, spaces, or symbols from the keypad." }, 400);
    }
    if (isBlockedScoreTag(name)) return json({ error: BLOCKED_SCORE_TAG_MESSAGE }, 400);
    const daily = isDaily ? dailyWindow(day, Date.now()) : null;
    if (isDaily && !daily) return json({ error: "Choose a valid Daily Drift date." }, 400);
    if (daily && !daily.canSubmit) return dailyClosed();
    if (daily) url.searchParams.set("day", daily.day);
    return await openBoard(daily?.day).fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, replay }),
    });
  } catch {
    return json({ error: "High scores are temporarily unavailable. Try again shortly." }, 503);
  }
}
