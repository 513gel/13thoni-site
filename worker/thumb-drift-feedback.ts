export const KOWAN_FEEDBACK_PATH = "/thumb-drift/api/feedback";

const BODY_LIMIT = 16_384;
const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
const INBOX_CAPACITY = 5_000;
const INBOX_PAGE_SIZE = 100;
const CONTROL_CHARACTER = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u;

interface FeedbackRateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

type Feedback = { id: string; kind: "feedback" | "bug"; message: string };
type FeedbackRecord = Feedback & { sequence: number; receivedAt: number };

function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers },
  });
}

async function readReport(request: Request): Promise<Feedback | Response> {
  if (Number(request.headers.get("content-length")) > BODY_LIMIT) return json({ error: "Report is too large." }, 413);
  if (!request.body) return json({ error: "Include a report." }, 400);
  const bytes = new Uint8Array(BODY_LIMIT);
  const reader = request.body.getReader();
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > bytes.byteLength - length) {
        await reader.cancel().catch(() => {});
        return json({ error: "Report is too large." }, 413);
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
    const payload: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length)));
    if (!payload || typeof payload !== "object" || Array.isArray(payload) || Object.keys(payload).length !== 3) {
      return json({ error: "Include a report type and message." }, 400);
    }
    const { id, kind, message } = payload as Partial<Feedback>;
    if (typeof id !== "string" || !/^[a-f0-9]{32}$/.test(id) || (kind !== "bug" && kind !== "feedback") || typeof message !== "string") {
      return json({ error: "Include a valid report type and message." }, 400);
    }
    const text = message.trim();
    if (text.length < 12 || text.length > 2400 || CONTROL_CHARACTER.test(text)) {
      return json({ error: "Enter 12 to 2,400 printable characters." }, 400);
    }
    return { id, kind, message: text };
  } catch {
    return json({ error: "The report couldn’t be read." }, 400);
  } finally {
    reader.releaseLock();
  }
}

async function hasInboxAccess(request: Request, token?: string): Promise<boolean> {
  const authorization = request.headers.get("Authorization");
  if (!token || !authorization?.startsWith("Bearer ")) return false;
  const digest = async (value: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  const [expected, supplied] = await Promise.all([digest(token), digest(authorization.slice(7))]);
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= expected[i] ^ supplied[i];
  return difference === 0;
}

function inboxUnavailable(): Response {
  return json({ error: "The report inbox is temporarily unavailable." }, 503);
}

export async function handleKowanFeedback(
  request: Request, namespace?: DurableObjectNamespace, limiter?: FeedbackRateLimiter, inboxToken?: string,
): Promise<Response> {
  const url = new URL(request.url);
  try {
    if (request.method === "GET") {
      if (!await hasInboxAccess(request, inboxToken)) return json({ error: "Not found." }, 404);
      if (!namespace) return inboxUnavailable();
      const inbox = namespace.get(namespace.idFromName("kowan-feedback-v1"));
      return await inbox.fetch("https://feedback.internal/inbox" + url.search);
    }
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, { Allow: "POST" });
    const fetchSite = request.headers.get("Sec-Fetch-Site");
    if (request.headers.get("Origin") !== url.origin || (fetchSite && fetchSite !== "same-origin")) {
      return json({ error: "Submit through the Kōwan Drift main menu." }, 403);
    }
    const contentType = request.headers.get("Content-Type")?.split(";", 1)[0].trim().toLowerCase();
    if (contentType !== "application/json") return json({ error: "The report must be JSON." }, 415);
    if (!namespace || !limiter) return inboxUnavailable();
    const visitor = request.headers.get("CF-Connecting-IP") ?? "unknown";
    if (!(await limiter.limit({ key: visitor })).success) {
      return json({ error: "Too many reports. Try again in a minute." }, 429, { "Retry-After": "60" });
    }
    const report = await readReport(request);
    if (report instanceof Response) return report;
    const inbox = namespace.get(namespace.idFromName("kowan-feedback-v1"));
    return await inbox.fetch("https://feedback.internal/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(report),
    });
  } catch {
    return inboxUnavailable();
  }
}

export class KowanFeedback {
  private readonly sql: SqlStorage;

  constructor(state: DurableObjectState) {
    this.sql = state.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS reports (
      sequence INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL CHECK (kind IN ('feedback', 'bug')),
      message TEXT NOT NULL,
      receivedAt INTEGER NOT NULL
    )`);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const now = Date.now();
    this.sql.exec("DELETE FROM reports WHERE receivedAt <= ?", now - RETENTION_MS);
    if (request.method === "POST" && url.pathname === "/submit") {
      const report = await request.json<Feedback>();
      const duplicate = this.sql.exec<Feedback>("SELECT id, kind, message FROM reports WHERE id = ?", report.id).toArray()[0];
      if (duplicate) {
        return duplicate.kind === report.kind && duplicate.message === report.message
          ? json({ accepted: true, id: report.id })
          : json({ error: "Report ID already used." }, 409);
      }
      if (this.sql.exec<{ total: number }>("SELECT count(*) AS total FROM reports").one().total >= INBOX_CAPACITY) return inboxUnavailable();
      this.sql.exec("INSERT INTO reports (id, kind, message, receivedAt) VALUES (?, ?, ?, ?)",
        report.id, report.kind, report.message, now);
      return json({ accepted: true, id: report.id }, 201);
    }
    if (request.method === "GET" && url.pathname === "/inbox") {
      const before = Number(url.searchParams.get("before") ?? Number.MAX_SAFE_INTEGER);
      if (!Number.isSafeInteger(before) || before < 1) return json({ error: "Invalid cursor." }, 400);
      const records = this.sql.exec<FeedbackRecord>(
        "SELECT sequence, id, kind, message, receivedAt FROM reports WHERE sequence < ? ORDER BY sequence DESC LIMIT ?",
        before, INBOX_PAGE_SIZE + 1,
      ).toArray();
      const next = records.length > INBOX_PAGE_SIZE ? records[INBOX_PAGE_SIZE - 1].sequence : null;
      return json({ reports: records.slice(0, INBOX_PAGE_SIZE), before: next });
    }
    return json({ error: "Not found." }, 404);
  }
}
