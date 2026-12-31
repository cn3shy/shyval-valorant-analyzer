import { writeFileSync } from "node:fs";
import path from "node:path";
import { config } from "./config";
import { AppError } from "./errors";

export interface WatchlistStatus {
  fileConfigured: boolean;
  players: string[];
}

export interface WatchlistMutationResult {
  changed: boolean;
  players: string[];
}

function identityOf(key: string): string {
  return key.trim().toLocaleLowerCase("zh-CN");
}

function persist(): void {
  const file =
    config.watchlistFile ?? path.resolve(process.cwd(), "watchlist.local.json");
  writeFileSync(
    file,
    `${JSON.stringify({ players: config.watchlist }, null, 2)}\n`,
    "utf8",
  );
}

function currentPlayers(): string[] {
  return [...config.watchlist];
}

export function listWatchlist(): WatchlistStatus {
  return {
    fileConfigured: Boolean(config.watchlistFile),
    players: currentPlayers(),
  };
}

export function addWatchlistEntry(rawKey: unknown): WatchlistMutationResult {
  const key = typeof rawKey === "string" ? rawKey.trim() : "";
  if (!key) {
    throw new AppError(
      "INVALID_REQUEST",
      "请输入完整游戏 ID（名称#编号）或 JA- UUID。",
    );
  }
  const identity = identityOf(key);
  if (config.watchlist.some((item) => identityOf(item) === identity)) {
    return { changed: false, players: currentPlayers() };
  }
  config.watchlist.push(key);
  persist();
  return { changed: true, players: currentPlayers() };
}

export function removeWatchlistEntry(rawKey: unknown): WatchlistMutationResult {
  const key = typeof rawKey === "string" ? rawKey.trim() : "";
  if (!key) {
    throw new AppError("INVALID_REQUEST", "请提供要移除的游戏 ID。");
  }
  const identity = identityOf(key);
  const index = config.watchlist.findIndex(
    (item) => identityOf(item) === identity,
  );
  if (index < 0) {
    return { changed: false, players: currentPlayers() };
  }
  config.watchlist.splice(index, 1);
  persist();
  return { changed: true, players: currentPlayers() };
}
