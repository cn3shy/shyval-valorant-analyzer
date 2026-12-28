import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export interface LocalTarget {
  key: string;
  displayName: string;
  uuid: string;
  roleId: string | null;
  self: boolean;
}

export interface AppConfig {
  host: string;
  port: number;
  cookie: string | null;
  targetsFile: string | null;
  targetsFileConfigured: boolean;
  targets: LocalTarget[];
  watchlistFile: string | null;
  watchlistFileConfigured: boolean;
  watchlist: string[];
  selfUuid: string | null;
  matchLimit: number;
  matchRangeMonths: number;
}

function cleanEnv(value: string | undefined): string | null {
  if (!value) {
    return null;
  }

  const trimmed = value.trim().replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1");
  return trimmed || null;
}

function normalizeCookie(value: string | null): string | null {
  if (!value) {
    return null;
  }

  return value.replace(/^cookie:\s*/i, "").trim() || null;
}

function positiveIntegerEnv(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = cleanEnv(value);
  if (!raw || !/^\d+$/.test(raw)) {
    return fallback;
  }
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    return fallback;
  }
  return parsed;
}

function resolvePath(value: string | null): string | null {
  if (!value) {
    return null;
  }
  return path.isAbsolute(value) ? value : path.resolve(process.cwd(), value);
}

function loadTargets(filePath: string | null): LocalTarget[] {
  if (!filePath || !existsSync(filePath)) {
    return [];
  }

  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8").replace(/^\uFEFF/, "")) as
      | { targets?: unknown[] }
      | unknown[];
    const candidates = Array.isArray(parsed) ? parsed : parsed.targets ?? [];
    const targets: LocalTarget[] = [];
    const seen = new Set<string>();

    for (const candidate of candidates) {
      if (!candidate || typeof candidate !== "object") {
        continue;
      }

      const raw = candidate as Record<string, unknown>;
      const key = typeof raw.key === "string" ? raw.key.trim() : "";
      const uuid = typeof raw.uuid === "string" ? raw.uuid.trim() : "";
      if (!key || !uuid) {
        continue;
      }

      const identity = `${key.toLocaleLowerCase("zh-CN")}:${uuid}`;
      if (seen.has(identity)) {
        continue;
      }
      seen.add(identity);
      targets.push({
        key,
        displayName:
          typeof raw.displayName === "string" && raw.displayName.trim()
            ? raw.displayName.trim()
            : key,
        uuid,
        roleId: typeof raw.roleId === "string" && raw.roleId.trim() ? raw.roleId.trim() : null,
        self: raw.self === true,
      });
    }

    return targets;
  } catch {
    return [];
  }
}

function loadWatchlist(filePath: string | null): string[] {
  if (!filePath || !existsSync(filePath)) {
    return [];
  }

  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8").replace(/^\uFEFF/, "")) as {
      players?: unknown;
    };
    const players = Array.isArray(parsed.players) ? parsed.players : [];
    const result: string[] = [];
    const seen = new Set<string>();

    for (const player of players) {
      if (typeof player !== "string") {
        continue;
      }
      const key = player.trim();
      const identity = key.toLocaleLowerCase("zh-CN");
      if (!key || seen.has(identity)) {
        continue;
      }
      seen.add(identity);
      result.push(key);
    }

    return result;
  } catch {
    return [];
  }
}

function loadConfig(): AppConfig {
  const host = cleanEnv(process.env.HOST) ?? "127.0.0.1";
  const port = Number(process.env.PORT ?? 8787);
  const targetsFile =
    resolvePath(cleanEnv(process.env.MVAL_TARGETS_FILE)) ??
    resolvePath(
      existsSync(path.resolve(process.cwd(), "targets.local.json"))
        ? "targets.local.json"
        : null,
    );
  const watchlistFile =
    resolvePath(cleanEnv(process.env.MVAL_WATCHLIST_FILE)) ??
    resolvePath(
      existsSync(path.resolve(process.cwd(), "watchlist.local.json"))
        ? "watchlist.local.json"
        : null,
    );

  return {
    host,
    port:
      Number.isFinite(port) && port >= 1 && port <= 65_535 ? Math.floor(port) : 8787,
    cookie: normalizeCookie(cleanEnv(process.env.MVAL_COOKIE)),
    targetsFile,
    targetsFileConfigured: Boolean(targetsFile && existsSync(targetsFile)),
    targets: loadTargets(targetsFile),
    watchlistFile,
    watchlistFileConfigured: Boolean(watchlistFile && existsSync(watchlistFile)),
    watchlist: loadWatchlist(watchlistFile),
    selfUuid: cleanEnv(process.env.MVAL_SELF_UUID),
    matchLimit: positiveIntegerEnv(process.env.MVAL_MATCH_LIMIT, 100, 1, 600),
    matchRangeMonths: positiveIntegerEnv(
      process.env.MVAL_MATCH_RANGE_MONTHS,
      2,
      1,
      24,
    ),
  };
}

function loadEnvironmentFiles(): void {
  for (const filename of [".env.local", ".env"]) {
    const filePath = path.resolve(process.cwd(), filename);
    if (existsSync(filePath)) {
      process.loadEnvFile(filePath);
    }
  }
}

loadEnvironmentFiles();

export const config = loadConfig();
