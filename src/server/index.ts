import { existsSync } from "node:fs";
import path from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { config } from "./config";
import { AppError } from "./errors";
import {
  exportService,
  XLSX_MIME_TYPE,
} from "./export-service";
import { playerService } from "./player-service";
import { sessionStore } from "./session-store";

const app = new Hono();
const SESSION_BODY_LIMIT = 24 * 1024;

function isRefreshRequest(value: string | undefined): boolean {
  return value === "1" || value === "true";
}

function parseOptionalFlag(
  value: string | undefined,
  name: string,
): boolean | null {
  if (value === undefined || value.trim() === "") {
    return null;
  }
  if (value === "1" || value === "true") {
    return true;
  }
  if (value === "0" || value === "false") {
    return false;
  }
  throw new AppError(
    "INVALID_REQUEST",
    `${name} 参数只支持 0 或 1。`,
  );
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

app.get("/api/export/competitive.xlsx", async (context) => {
  const allExplicit = parseOptionalFlag(context.req.query("all"), "all");
  const detailExplicit = parseOptionalFlag(context.req.query("detail"), "detail");
  const teamCoderExplicit = parseOptionalFlag(
    context.req.query("teamCoder"),
    "teamCoder",
  );
  const player = context.req.query("player")?.trim() || null;
  if (allExplicit === true && player) {
    throw new AppError("INVALID_REQUEST", "player 与 all=1 不能同时使用。");
  }
  if (allExplicit === false && !player) {
    throw new AppError("INVALID_REQUEST", "all=0 时必须指定 player。");
  }

  const all = allExplicit ?? !player;
  const detail = detailExplicit ?? true;
  const teamCoder = teamCoderExplicit ?? true;
  const artifact = await exportService.exportCompetitive({
    all,
    player,
    detail,
    teamCoder,
  });
  const body = new Uint8Array(artifact.buffer);

  return context.body(body, 200, {
    "Content-Type": XLSX_MIME_TYPE,
    "Content-Disposition": artifact.contentDisposition,
    "Content-Length": String(body.byteLength),
    "Cache-Control": "no-store",
  });
});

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
