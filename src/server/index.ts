import { existsSync } from "node:fs";
import path from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { config } from "./config";
import { AppError } from "./errors";
import { playerService } from "./player-service";
import { sessionStore } from "./session-store";
import {
  addWatchlistEntry,
  listWatchlist,
  removeWatchlistEntry,
} from "./watchlist-store";
import type { Context } from "hono";

const app = new Hono();
const SESSION_BODY_LIMIT = 24 * 1024;

function isRefreshRequest(value: string | undefined): boolean {
  return value === "1" || value === "true";
}

function assertLocalOrigin(origin: string | undefined): void {
  if (!origin) {
    return;
  }

  try {
    const parsed = new URL(origin);
    const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (hostname === "127.0.0.1" || hostname === "localhost" || hostname === "::1") {
      return;
    }
  } catch {
    throw new AppError("PERMISSION_DENIED", "会话操作来源无效。");
  }

  throw new AppError(
    "PERMISSION_DENIED",
    "会话 Cookie 仅允许从本机页面提交。",
  );
}

async function readJsonBody(
  context: Context,
): Promise<Record<string, unknown>> {
  const rawBody = await context.req.text();
  if (Buffer.byteLength(rawBody, "utf8") > SESSION_BODY_LIMIT) {
    throw new AppError("INVALID_REQUEST", "请求体过大。");
  }
  try {
    const parsed: unknown = JSON.parse(rawBody);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    throw new AppError("INVALID_REQUEST", "请求体必须是有效的 JSON。");
  }
}

function parseSessionCookiePayload(rawBody: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new AppError("INVALID_REQUEST", "请求体必须是有效的 JSON。");
  }

  const cookie =
    parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>).cookie
      : null;
  if (typeof cookie !== "string" || !cookie.trim()) {
    throw new AppError("INVALID_REQUEST", "请求体缺少有效的 cookie 字段。");
  }
  return cookie;
}

app.use("/api/*", async (context, next) => {
  await next();
  context.header("Cache-Control", "no-store");
});

app.get("/api/health", (context) => context.json(sessionStore.status()));
app.get("/api/session", (context) => context.json(sessionStore.status()));

app.post("/api/session", async (context) => {
  assertLocalOrigin(context.req.header("origin"));

  const declaredLength = Number(context.req.header("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > SESSION_BODY_LIMIT) {
    throw new AppError("INVALID_REQUEST", "会话请求体过大。");
  }

  const rawBody = await context.req.text();
  if (Buffer.byteLength(rawBody, "utf8") > SESSION_BODY_LIMIT) {
    throw new AppError("INVALID_REQUEST", "会话请求体过大。");
  }

  const cookie = parseSessionCookiePayload(rawBody);
  const status = await sessionStore.connect(cookie);
  return context.json(status);
});

app.delete("/api/session", (context) => {
  assertLocalOrigin(context.req.header("origin"));
  return context.json(sessionStore.disconnect());
});

app.get("/api/six-dim/compare", async (context) => {
  const refresh = isRefreshRequest(context.req.query("refresh"));
  const comparison = await playerService.getSixDimComparison(refresh);
  return context.json(comparison);
});

app.get("/api/players", async (context) => {
  const players = await playerService.listPlayers();
  return context.json(players);
});

app.get("/api/watchlist", (context) => {
  return context.json(listWatchlist());
});

app.post("/api/watchlist", async (context) => {
  const body = await readJsonBody(context);
  return context.json(addWatchlistEntry(body.key));
});

app.delete("/api/watchlist", async (context) => {
  const body = await readJsonBody(context);
  return context.json(removeWatchlistEntry(body.key));
});

app.get("/api/group/competitive/report", async (context) => {
  const players = context.req.queries("player") ?? [];
  const from = context.req.query("from");
  const to = context.req.query("to");
  const refresh = isRefreshRequest(context.req.query("refresh"));
  const teamCoderFilter = context.req.query("watchlist") === "1";
  const report = await playerService.getGroupReport({
    players,
    from,
    to,
    refresh,
    teamCoderFilter,
  });
  return context.json(report);
});

app.get("/api/players/:key/competitive/overview", async (context) => {
  const key = context.req.param("key");
  const refresh = isRefreshRequest(context.req.query("refresh"));
  const overview = await playerService.getCompetitiveOverview(key, refresh);
  return context.json(overview);
});

app.get(
  "/api/players/:key/competitive/matches/:battleId",
  async (context) => {
    const key = context.req.param("key");
    const battleId = context.req.param("battleId");
    const refresh = isRefreshRequest(context.req.query("refresh"));
    const detail = await playerService.getMatchDetail(key, battleId, refresh);
    return context.json(detail);
  },
);

app.all("/api/*", () => {
  throw new AppError("NOT_FOUND", "接口不存在。");
});

const distDirectory = path.resolve(process.cwd(), "dist");
const distIndex = path.join(distDirectory, "index.html");

if (existsSync(distDirectory) && existsSync(distIndex)) {
  app.use("/*", serveStatic({ root: "./dist" }));
  app.get("*", serveStatic({ path: "./dist/index.html" }));
} else {
  app.get("/", (context) =>
    context.html(
      "<!doctype html><meta charset=\"utf-8\"><title>ShyVal API</title>" +
        "<body style=\"font-family:sans-serif;padding:32px\">" +
        "<h1>ShyVal API 正在运行</h1>" +
        "<p>开发模式请访问 Vite 页面：<a href=\"http://127.0.0.1:5173\">http://127.0.0.1:5173</a></p>",
    ),
  );
}

app.onError((error, context) => {
  const appError =
    error instanceof AppError
      ? error
      : new AppError(
          "UPSTREAM_ERROR",
          "服务暂时无法完成请求，请稍后重试。",
          500,
        );

  if (!(error instanceof AppError)) {
    console.error(`[ShyVal] 未处理异常：${error.name}`);
  }

  return context.json(
    appError.toPayload(),
    appError.status as ContentfulStatusCode,
  );
});

export { app };

serve({
  port: config.port,
  hostname: config.host,
  fetch: app.fetch,
});
console.log(`ShyVal 已启动：http://${config.host}:${config.port}`);
