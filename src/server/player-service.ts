import type {
  CompetitiveOverview,
  GroupCompetitiveReport,
  GroupMatch,
  GroupReportPlayer,
  MatchDetail,
  MatchListItem,
  MatchTeammate,
  PlayerOption,
  SixDimComparison,
  SixDimComparisonPlayer,
} from "../shared/types";
import { setTimeout as sleep } from "node:timers/promises";
import { config, type AppConfig } from "./config";
import { AppError } from "./errors";
import {
  buildGroupMatch,
  buildGroupSummary,
  findScoreboardRow,
  parseGroupDateRange,
  type GroupParticipantDescriptor,
} from "./group-report";
import {
  type RawProfileResult,
  type RawRecordPage,
  type RawRoundData,
} from "./mval-client";
import {
  calculateMatchAggregates,
  calculateSixDimStats,
  normalizeCompetitiveOverview,
  normalizeMatchDetail,
  normalizeMatchListItem,
  timestampMilliseconds,
  type ScoreboardPlayerExtra,
} from "./normalize";
import {
  sessionStore,
  type ClientSnapshot,
  type SessionStore,
} from "./session-store";

type Raw = Record<string, unknown>;

const MAX_RECORD_PAGES = 60;

interface ResolvedTarget {
  key: string;
  displayName: string;
  uuid: string;
  roleId: string | null;
  self: boolean;
}

interface KnownTarget extends ResolvedTarget {
  rank: string | null;
  level: number | null;
  avatarUrl: string | null;
  region: string | null;
  source: "account" | "local";
}

interface ProfileBundle {
  target: ResolvedTarget;
  profile: RawProfileResult;
  expiresAt: number;
}

interface OverviewBundle {
  target: ResolvedTarget;
  profile: RawProfileResult;
  scene: string;
  rawBattles: unknown[];
  rawBattleMap: Map<string, Raw>;
  targetRoleId: string | null;
  overview: CompetitiveOverview;
  expiresAt: number;
}

interface DetailCacheEntry {
  detail: MatchDetail;
  expiresAt: number;
}

interface CompetitiveRecordsResult {
  battles: Raw[];
  retentionNotice: string;
  truncated: boolean;
}

const ROLE_TTL = 5 * 60_000;
const PROFILE_TTL = 5 * 60_000;
const OVERVIEW_TTL = 90_000;
const DETAIL_TTL = 5 * 60_000;
const COMPARISON_TTL = 5 * 60_000;
const COMPARISON_PLAYER_CONCURRENCY = 2;
const SCOREBOARD_TTL = 5 * 60_000;
const GROUP_RECORDS_TTL = 60_000;
const MAX_GROUP_PLAYERS = 10;
const GROUP_PLAYER_CONCURRENCY = 2;
const GROUP_SCOREBOARD_CONCURRENCY = 8;
const SEARCH_TTL = 5 * 60_000;
const SEARCH_CACHE_LIMIT = 200;
const PAGE_SIZE = 10;

function rangeCutoffMs(months: number, now = Date.now()): number {
  const current = new Date(now);
  const day = current.getDate();
  current.setDate(1);
  current.setMonth(current.getMonth() - months);
  const lastDay = new Date(
    current.getFullYear(),
    current.getMonth() + 1,
    0,
  ).getDate();
  current.setDate(Math.min(day, lastDay));
  return current.getTime();
}

function asRecord(value: unknown): Raw {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Raw)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string"
    ? value
    : typeof value === "number" || typeof value === "boolean"
      ? String(value)
      : fallback;
}

function optionalText(value: unknown): string | null {
  const result = text(value).trim();
  return result || null;
}

function nullableNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function safeUrl(value: unknown): string | null {
  const raw = optionalText(value);
  return raw ? raw.replace(/^http:\/\//i, "https://") : null;
}

function decodeIdentifier(value: string): string {
  try {
    return decodeURIComponent(value).trim();
  } catch {
    return value.trim();
  }
}

function comparable(value: string): string {
  return value.toLocaleLowerCase("zh-CN");
}

function mergeAccountAndLocalTargets(
  accountTargets: KnownTarget[],
  localTargets: KnownTarget[],
): KnownTarget[] {
  const merged = new Map<string, KnownTarget>();

  for (const target of localTargets) {
    merged.set(comparable(target.key), target);
  }

  for (const accountTarget of accountTargets) {
    const key = comparable(accountTarget.key);
    const local = merged.get(key);
    merged.set(key, {
      ...accountTarget,
      roleId: accountTarget.roleId ?? local?.roleId ?? null,
      self: accountTarget.self || Boolean(local?.self),
      source: "account",
    });
  }

  return [...merged.values()];
}

function findTargetRoleId(rawBattle: Raw): string | null {
  return optionalText(rawBattle.role_id);
}

export class PlayerService {
  private readonly cfg: AppConfig;
  private readonly sessions: SessionStore;
  private readonly profileCache = new Map<string, ProfileBundle>();
  private readonly overviewCache = new Map<string, OverviewBundle>();
  private readonly overviewInFlight = new Map<string, Promise<OverviewBundle>>();
  private sixDimComparisonCache:
    | { value: SixDimComparison; expiresAt: number }
    | null = null;
  private sixDimComparisonInFlight: Promise<SixDimComparison> | null = null;
  private readonly detailCache = new Map<string, DetailCacheEntry>();
  private readonly detailInFlight = new Map<string, Promise<MatchDetail>>();
  private readonly scoreboardCache = new Map<
    string,
    { value: Record<string, unknown>; expiresAt: number }
  >();
  private readonly scoreboardInFlight = new Map<
    string,
    Promise<Record<string, unknown>>
  >();
  private readonly groupRecordsCache = new Map<
    string,
    CompetitiveRecordsResult & { expiresAt: number }
  >();
  private readonly groupRecordsInFlight = new Map<
    string,
    Promise<CompetitiveRecordsResult>
  >();
  private readonly searchCache = new Map<
    string,
    { value: ResolvedTarget[]; expiresAt: number }
  >();
  private readonly searchInFlight = new Map<
    string,
    Promise<ResolvedTarget[]>
  >();
  private accountTargetsCache:
    | { value: KnownTarget[]; expiresAt: number }
    | null = null;
  private accountTargetsInFlight: Promise<KnownTarget[]> | null = null;
  private selfUuidCache: string | null = null;
  private selfUuidInFlight: Promise<string> | null = null;
  private knownGeneration: number;

  constructor(cfg: AppConfig = config, sessions: SessionStore = sessionStore) {
    this.cfg = cfg;
    this.sessions = sessions;
    this.knownGeneration = sessions.getGeneration();
    sessions.onGenerationChange((generation) => {
      this.knownGeneration = generation;
      this.clearAllCaches();
    });
  }

  private clearAllCaches(): void {
    this.accountTargetsCache = null;
    this.accountTargetsInFlight = null;
    this.profileCache.clear();
    this.overviewCache.clear();
    this.overviewInFlight.clear();
    this.sixDimComparisonCache = null;
    this.sixDimComparisonInFlight = null;
    this.detailCache.clear();
    this.detailInFlight.clear();
    this.scoreboardCache.clear();
    this.scoreboardInFlight.clear();
    this.groupRecordsCache.clear();
    this.groupRecordsInFlight.clear();
    this.searchCache.clear();
    this.searchInFlight.clear();
    this.selfUuidCache = null;
    this.selfUuidInFlight = null;
  }

  private syncGeneration(): number {
    const generation = this.sessions.getGeneration();
    if (generation !== this.knownGeneration) {
      this.knownGeneration = generation;
      this.clearAllCaches();
    }
    return generation;
  }

  private assertGeneration(generation: number): void {
    if (this.sessions.getGeneration() !== generation) {
      throw new AppError(
        "SESSION_CHANGED",
        "登录会话已更新，请重新执行当前操作。",
      );
    }
  }

  private requireClient(generation: number): ClientSnapshot {
    const snapshot = this.sessions.getClient();
    if (snapshot.generation !== generation) {
      throw new AppError(
        "SESSION_CHANGED",
        "登录会话已更新，请重新执行当前操作。",
      );
    }
    return snapshot;
  }

  private localTargets(): KnownTarget[] {
    return this.cfg.targets.map((target) => ({
      ...target,
      rank: null,
      level: null,
      avatarUrl: null,
      region: null,
      source: "local",
    }));
  }

  private async getAccountTargets(generation: number): Promise<KnownTarget[]> {
    if (
      this.accountTargetsCache &&
      this.accountTargetsCache.expiresAt > Date.now()
    ) {
      return this.accountTargetsCache.value;
    }
    if (this.accountTargetsInFlight) {
      return this.accountTargetsInFlight;
    }

    const request = this.fetchAccountTargets(generation);
    this.accountTargetsInFlight = request;
    try {
      const targets = await request;
      this.assertGeneration(generation);
      this.accountTargetsCache = {
        value: targets,
        expiresAt: Date.now() + ROLE_TTL,
      };
      return targets;
    } finally {
      if (this.accountTargetsInFlight === request) {
        this.accountTargetsInFlight = null;
      }
    }
  }

  private async fetchAccountTargets(generation: number): Promise<KnownTarget[]> {
    const { client } = this.requireClient(generation);
    const data = await client.getGameRoles();
    this.assertGeneration(generation);
    const targets: KnownTarget[] = [];
    const seen = new Set<string>();

    const pushTarget = (accountUuid: string, role: Raw) => {
      const key = optionalText(role.roleName) ?? optionalText(role.roleId);
      const uuid = optionalText(role.uuid) ?? optionalText(accountUuid);
      if (!key || !uuid) {
        return;
      }
      const identity = `${comparable(key)}:${uuid}`;
      if (seen.has(identity)) {
        return;
      }
      seen.add(identity);
      targets.push({
        key,
        displayName: key,
        uuid,
        roleId: optionalText(role.game_role_id),
        self: false,
        rank: optionalText(role.fullTierText) ?? optionalText(role.roleText),
        level: nullableNumber(role.level),
        avatarUrl: safeUrl(role.icon),
        region: optionalText(role.areaName),
        source: "account",
      });
    };

    for (const accountValue of asArray(data.accGameRoles)) {
      const account = asRecord(accountValue);
      const accountUuid = optionalText(account.uuid) ?? "";
      for (const gameValue of asArray(account.gameInfos)) {
        const game = asRecord(gameValue);
        if (game.gameId !== "agame") {
          continue;
        }
        for (const roleValue of asArray(game.roleInfo)) {
          pushTarget(accountUuid, asRecord(roleValue));
        }
      }
    }

    for (const roleValue of asArray(data.mainRoleList)) {
      const role = asRecord(roleValue);
      if (role.gameId === "agame") {
        pushTarget(optionalText(role.uuid) ?? "", role);
      }
    }

    return targets;
  }

  private async getKnownTargets(generation: number): Promise<KnownTarget[]> {
    const local = this.localTargets();
    try {
      const account = await this.getAccountTargets(generation);
      this.assertGeneration(generation);
      return mergeAccountAndLocalTargets(account, local);
    } catch (error) {
      if (error instanceof AppError && error.code === "SESSION_CHANGED") {
        throw error;
      }
      return local;
    }
  }

  private async getPlayerOptions(generation: number): Promise<PlayerOption[]> {
    const resolved = await this.getKnownTargets(generation);
    const options: PlayerOption[] = resolved.map((target) => ({
      key: target.key,
      displayName: target.displayName,
      rank: target.rank,
      level: target.level,
      avatarUrl: target.avatarUrl,
      region: target.region,
      source: target.source,
      available: true,
    }));
    const resolvedKeys = new Set(resolved.map((target) => comparable(target.key)));

    for (const watchKey of this.cfg.watchlist) {
      const normalizedKey = comparable(watchKey);
      if (resolvedKeys.has(normalizedKey)) {
        continue;
      }
      resolvedKeys.add(normalizedKey);
      options.push({
        key: watchKey,
        displayName: watchKey,
        rank: null,
        level: null,
        avatarUrl: null,
        region: null,
        source: "watchlist",
        available: true,
      });
    }

    return options;
  }

  async listPlayers(): Promise<PlayerOption[]> {
    const generation = this.syncGeneration();
    return this.getPlayerOptions(generation);
  }

  private async searchTargets(
    identifier: string,
    generation: number,
  ): Promise<ResolvedTarget[]> {
    const cacheKey = comparable(identifier);
    const cached = this.searchCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }
    const pending = this.searchInFlight.get(cacheKey);
    if (pending) {
      return pending;
    }

    const request = (async () => {
      const users = await this.requireClient(generation).client.searchUsers(
        identifier,
      );
      this.assertGeneration(generation);

      const targets = new Map<string, ResolvedTarget>();
      for (const user of users) {
        const displayName = optionalText(user.userName);
        const uuid = optionalText(user.userId);
        if (
          !displayName ||
          !uuid ||
          comparable(displayName) !== cacheKey
        ) {
          continue;
        }
        targets.set(uuid, {
          key: displayName,
          displayName,
          uuid,
          roleId: null,
          self:
            this.cfg.selfUuid === uuid || this.selfUuidCache === uuid,
        });
      }

      const value = [...targets.values()];
      if (value.length > 0) {
        if (this.searchCache.size >= SEARCH_CACHE_LIMIT) {
          const now = Date.now();
          for (const [cachedKey, cachedValue] of this.searchCache) {
            if (cachedValue.expiresAt <= now) {
              this.searchCache.delete(cachedKey);
            }
          }
        }
        if (this.searchCache.size >= SEARCH_CACHE_LIMIT) {
          const oldestKey = this.searchCache.keys().next().value;
          if (oldestKey) {
            this.searchCache.delete(oldestKey);
          }
        }
        this.searchCache.set(cacheKey, {
          value,
          expiresAt: Date.now() + SEARCH_TTL,
        });
      }
      return value;
    })();

    this.searchInFlight.set(cacheKey, request);
    try {
      return await request;
    } finally {
      if (this.searchInFlight.get(cacheKey) === request) {
        this.searchInFlight.delete(cacheKey);
      }
    }
  }

  private async resolveTarget(
    identifierValue: string,
    generation: number,
  ): Promise<ResolvedTarget> {
    const identifier = decodeIdentifier(identifierValue);
    if (!identifier) {
      throw new AppError("INVALID_REQUEST", "请输入玩家名称或掌瓦 UUID。");
    }

    const targets = await this.getKnownTargets(generation);
    const lowered = comparable(identifier);
    const exact = targets.find(
      (target) =>
        comparable(target.key) === lowered ||
        comparable(target.displayName) === lowered,
    );
    if (exact) {
      return exact;
    }

    const byUuid = targets.find(
      (target) => comparable(target.uuid) === lowered,
    );
    if (byUuid) {
      return byUuid;
    }

    const byBaseName = targets.filter(
      (target) => comparable(target.key.split("#")[0] ?? "") === lowered,
    );
    if (byBaseName.length === 1) {
      return byBaseName[0];
    }
    if (byBaseName.length > 1) {
      throw new AppError("INVALID_REQUEST", "存在多个同名角色，请同时输入 #编号。");
    }

    if (/^JA-[0-9a-f-]{20,}$/i.test(identifier)) {
      return {
        key: identifier,
        displayName: identifier,
        uuid: identifier,
        roleId: null,
        self: this.cfg.selfUuid === identifier,
      };
    }

    if (!identifier.includes("#")) {
      throw new AppError(
        "INVALID_REQUEST",
        "请输入完整游戏 ID（名称#编号）。",
      );
    }

    const searchResults = await this.searchTargets(identifier, generation);
    if (searchResults.length === 1) {
      return searchResults[0];
    }
    if (searchResults.length > 1) {
      throw new AppError(
        "INVALID_REQUEST",
        "搜索到多个同名玩家，请检查 #编号后重试。",
      );
    }

    throw new AppError(
      "TARGET_NOT_FOUND",
      "未找到该完整游戏 ID 对应的掌瓦玩家，请检查名称和 #编号。",
    );
  }

  private async resolveSelfUuid(
    target: ResolvedTarget,
    generation: number,
  ): Promise<string> {
    if (this.cfg.selfUuid) {
      return this.cfg.selfUuid;
    }
    if (this.selfUuidCache) {
      return this.selfUuidCache;
    }
    if (this.selfUuidInFlight) {
      return this.selfUuidInFlight;
    }

    const request = (async () => {
      try {
        const userId = await this.requireClient(generation).client.getCurrentUserId();
        this.assertGeneration(generation);
        this.selfUuidCache = userId;
        return userId;
      } catch (error) {
        if (error instanceof AppError && error.code === "SESSION_CHANGED") {
          throw error;
        }
        if (target.self) {
          this.selfUuidCache = target.uuid;
          return target.uuid;
        }
        throw error;
      }
    })();
    this.selfUuidInFlight = request;
    try {
      return await request;
    } finally {
      if (this.selfUuidInFlight === request) {
        this.selfUuidInFlight = null;
      }
    }
  }

  private async getProfileBundle(
    target: ResolvedTarget,
    refresh: boolean,
    generation: number,
  ): Promise<ProfileBundle> {
    const cacheKey = comparable(target.key);
    const cached = this.profileCache.get(cacheKey);
    if (!refresh && cached && cached.expiresAt > Date.now()) {
      return cached;
    }

    const selfUuid = await this.resolveSelfUuid(target, generation);
    const profile = await this.requireClient(generation).client.getProfile(
      selfUuid,
      target.uuid,
    );
    this.assertGeneration(generation);
    const bundle = {
      target,
      profile,
      expiresAt: Date.now() + PROFILE_TTL,
    };
    this.profileCache.set(cacheKey, bundle);
    return bundle;
  }

  private async fetchCompetitiveBattles(
    scene: string,
    generation: number,
    limit: number,
  ): Promise<CompetitiveRecordsResult> {
    const { client } = this.requireClient(generation);
    const battles: Raw[] = [];
    const seenBattles = new Set<string>();
    const seenBatons = new Set<string>();
    let baton = "";
    let pageCount = 0;
    let retentionNotice = "";
    let truncated = false;
    const cutoff = rangeCutoffMs(this.cfg.matchRangeMonths);
    const maxPages = Math.max(1, Math.ceil(limit / PAGE_SIZE));

    while (pageCount < maxPages && battles.length < limit) {
      pageCount += 1;
      const page: RawRecordPage = await client.getCompetitiveRecords(scene, baton);
      this.assertGeneration(generation);
      if (!retentionNotice && page.msg) {
        retentionNotice = page.msg;
      }

      let reachedRangeEnd = false;
      for (const battleValue of page.battle_list ?? []) {
        if (limit !== null && battles.length >= limit) {
          truncated = true;
          break;
        }
        const battle = asRecord(battleValue);
        const gameEnum = text(battle.game_enum).toLowerCase();
        if (gameEnum && gameEnum !== "competitive") {
          continue;
        }
        const battleTime = timestampMilliseconds(battle.ts);
        if (battleTime > 0 && battleTime < cutoff) {
          reachedRangeEnd = true;
          break;
        }
        const battleId = optionalText(battle.battle_id);
        if (battleId && seenBattles.has(battleId)) {
          continue;
        }
        if (battleId) {
          seenBattles.add(battleId);
        }
        battles.push(battle);
      }

      if (reachedRangeEnd) {
        break;
      }

      const nextBaton = optionalText(page.next_baton);
      if (limit !== null && battles.length >= limit) {
        truncated = truncated || Boolean(nextBaton);
        break;
      }
      if (!nextBaton || seenBatons.has(nextBaton)) {
        break;
      }
      seenBatons.add(nextBaton);
      baton = nextBaton;

      if (pageCount >= maxPages) {
        truncated = true;
        break;
      }
      await sleep(35);
    }

    return {
      battles,
      retentionNotice:
        retentionNotice ||
        `仅记录近${this.cfg.matchRangeMonths}个月内的战绩`,
      truncated,
    };
  }

  private clearTargetCaches(target: ResolvedTarget): void {
    const targetKey = comparable(target.key);
    this.profileCache.delete(targetKey);
    this.overviewCache.delete(targetKey);
    this.overviewInFlight.delete(targetKey);
    const detailPrefix = `${targetKey}:`;
    for (const detailKey of [...this.detailCache.keys()]) {
      if (detailKey.startsWith(detailPrefix)) {
        this.detailCache.delete(detailKey);
      }
    }
    for (const detailKey of [...this.detailInFlight.keys()]) {
      if (detailKey.startsWith(detailPrefix)) {
        this.detailInFlight.delete(detailKey);
      }
    }
  }

  private async getOverviewBundle(
    target: ResolvedTarget,
    refresh: boolean,
    generation: number,
  ): Promise<OverviewBundle> {
    const cacheKey = comparable(target.key);
    if (refresh) {
      this.clearTargetCaches(target);
    }
    const cached = this.overviewCache.get(cacheKey);
    if (!refresh && cached && cached.expiresAt > Date.now()) {
      return cached;
    }
    if (!refresh) {
      const pending = this.overviewInFlight.get(cacheKey);
      if (pending) {
        return pending;
      }
    }

    const request = (async () => {
      const profile = await this.getProfileBundle(target, refresh, generation);
      const records = await this.fetchCompetitiveBattles(
        profile.profile.scene,
        generation,
        this.cfg.matchLimit,
      );
      this.assertGeneration(generation);
      const rawBattleMap = new Map<string, Raw>();
      for (const battle of records.battles) {
        const battleId = optionalText(battle.battle_id);
        if (battleId) {
          rawBattleMap.set(battleId, battle);
        }
      }
      const firstBattle = records.battles[0]
        ? asRecord(records.battles[0])
        : null;
      const targetRoleId =
        (firstBattle ? findTargetRoleId(firstBattle) : null) ?? target.roleId;
      const normalized = normalizeCompetitiveOverview(
        target.key,
        profile.profile.profile,
        profile.profile.gameInfo,
        records.battles,
        {
          retentionNotice: records.retentionNotice,
          truncated: records.truncated,
        },
      );
      const extras = await this.loadScoreboardExtras(
        target,
        targetRoleId,
        profile.profile.scene,
        normalized.matches,
        refresh,
        generation,
      );
      const matches = extras
        ? normalized.matches.map((match) => ({
            ...match,
            watchlistTeammates:
              extras.get(match.battleId)?.watchlistTeammates ?? [],
          }))
        : normalized.matches;
      const sixDim = extras ? calculateSixDimStats(matches, extras) : null;
      let teamCoder: CompetitiveOverview["teamCoder"] = null;
      if (extras) {
        const validMatches = matches.filter(
          (match) => match.watchlistTeammates.length > 0,
        );
        const filteredAggregates = calculateMatchAggregates(validMatches);
        teamCoder = {
          summary: filteredAggregates.summary,
          agents: filteredAggregates.agents,
          maps: filteredAggregates.maps,
          sixDim: calculateSixDimStats(validMatches, extras),
          validMatches: validMatches.length,
          filteredMatches: matches.length - validMatches.length,
        };
      }
      const overview: CompetitiveOverview = {
        ...normalized,
        matches,
        sixDim,
        teamCoder,
        matchLimit: this.cfg.matchLimit,
        matchRangeMonths: this.cfg.matchRangeMonths,
        availableMatchCount: records.battles.length,
      };

      const bundle: OverviewBundle = {
        target,
        profile: profile.profile,
        scene: profile.profile.scene,
        rawBattles: records.battles,
        rawBattleMap,
        targetRoleId,
        overview,
        expiresAt: Date.now() + OVERVIEW_TTL,
      };
      this.assertGeneration(generation);
      this.overviewCache.set(cacheKey, bundle);
      return bundle;
    })();

    this.overviewInFlight.set(cacheKey, request);
    try {
      return await request;
    } finally {
      if (this.overviewInFlight.get(cacheKey) === request) {
        this.overviewInFlight.delete(cacheKey);
      }
    }
  }

  async getCompetitiveOverview(
    identifier: string,
    refresh = false,
  ): Promise<CompetitiveOverview> {
    const generation = this.syncGeneration();
    const target = await this.resolveTarget(identifier, generation);
    const bundle = await this.getOverviewBundle(
      target,
      refresh,
      generation,
    );
    return bundle.overview;
  }

  async getSixDimComparison(refresh = false): Promise<SixDimComparison> {
    const generation = this.syncGeneration();
    if (
      !refresh &&
      this.sixDimComparisonCache &&
      this.sixDimComparisonCache.expiresAt > Date.now()
    ) {
      return this.sixDimComparisonCache.value;
    }
    if (!refresh && this.sixDimComparisonInFlight) {
      return this.sixDimComparisonInFlight;
    }

    const request = (async () => {
      const options = await this.getPlayerOptions(generation);
      this.assertGeneration(generation);
      const players: SixDimComparisonPlayer[] = new Array(options.length);
      const concurrency = Math.min(COMPARISON_PLAYER_CONCURRENCY, options.length);
      let cursor = 0;

      const worker = async () => {
        while (cursor < options.length) {
          const index = cursor;
          const option = options[index];
          cursor += 1;
          try {
            const overview = await this.getCompetitiveOverview(option.key, refresh);
            this.assertGeneration(generation);
            players[index] = {
              key: option.key,
              displayName: option.displayName,
              sixDim: overview.sixDim,
              teamCoderSixDim: overview.teamCoder?.sixDim ?? null,
              teamCoderValidMatches: overview.teamCoder?.validMatches ?? null,
              totalMatches: overview.matches.length,
              error: overview.sixDim ? null : "暂无足够对局数据",
            };
          } catch (error) {
            if (
              error instanceof AppError &&
              (error.code === "AUTH_EXPIRED" ||
                error.code === "SESSION_CHANGED")
            ) {
              throw error;
            }
            players[index] = {
              key: option.key,
              displayName: option.displayName,
              sixDim: null,
              teamCoderSixDim: null,
              teamCoderValidMatches: null,
              totalMatches: null,
              error:
                error instanceof AppError ? error.message : "雷达数据获取失败",
            };
          }
        }
      };

      if (concurrency > 0) {
        await Promise.all(
          Array.from({ length: concurrency }, () => worker()),
        );
      }
      this.assertGeneration(generation);
      const comparison: SixDimComparison = {
        players: players.filter(Boolean),
        fetchedAt: new Date().toISOString(),
      };
      this.sixDimComparisonCache = {
        value: comparison,
        expiresAt: Date.now() + COMPARISON_TTL,
      };
      return comparison;
    })();

    this.sixDimComparisonInFlight = request;
    try {
      return await request;
    } finally {
      if (this.sixDimComparisonInFlight === request) {
        this.sixDimComparisonInFlight = null;
      }
    }
  }

  private findTargetRow(
    rows: Raw[],
    target: ResolvedTarget,
    roleId: string | null,
  ): Raw | null {
    if (roleId) {
      const byRoleId = rows.find(
        (row) => comparable(text(row.role_id)) === comparable(roleId),
      );
      if (byRoleId) {
        return byRoleId;
      }
    }

    if (target.roleId) {
      const byTargetRoleId = rows.find(
        (row) =>
          comparable(text(row.role_id)) === comparable(target.roleId ?? ""),
      );
      if (byTargetRoleId) {
        return byTargetRoleId;
      }
    }

    const byMasterFlag = rows.find((row) => nullableNumber(row.is_me) === 1);
    if (byMasterFlag) {
      return byMasterFlag;
    }

    const targetName = comparable(target.key);
    const targetBase = comparable(target.key.split("#")[0] ?? "");
    return (
      rows.find(
        (row) =>
          comparable(text(row.user_name)) === targetName ||
          comparable(text(row.user_name).split("#")[0] ?? "") === targetBase,
      ) ?? null
    );
  }

  private findWatchlistTeammates(
    rows: Raw[],
    targetRow: Raw,
    targetKey: string,
  ): string[] {
    return this.buildMatchTeammates(rows, targetRow, targetKey)
      .filter((teammate) => teammate.isWatchlisted)
      .map((teammate) => teammate.displayName);
  }

  private buildMatchTeammates(
    rows: Raw[],
    targetRow: Raw,
    targetKey: string,
  ): MatchTeammate[] {
    const targetTeam = comparable(text(targetRow.team).trim());
    if (!targetTeam) {
      return [];
    }
    const targetIdentity = comparable(targetKey.trim());
    const watchlist = new Map<string, string>();
    for (const entry of this.cfg.watchlist) {
      const name = entry.trim();
      const norm = comparable(name);
      if (!name || !norm || norm === targetIdentity || watchlist.has(norm)) {
        continue;
      }
      watchlist.set(norm, name);
    }
    if (!watchlist.size) {
      return [];
    }

    const teammates: MatchTeammate[] = [];
    const seen = new Set<string>();
    for (const row of rows) {
      if (row === targetRow) {
        continue;
      }
      if (comparable(text(row.team).trim()) !== targetTeam) {
        continue;
      }
      const name = optionalText(row.user_name);
      if (!name) {
        continue;
      }
      const norm = comparable(name);
      if (seen.has(norm)) {
        continue;
      }
      seen.add(norm);
      const agent = asRecord(row.used_agent);
      teammates.push({
        key: name,
        displayName: name,
        agentName: text(agent.name, "未知英雄"),
        agentIcon: safeUrl(agent.icon),
        kills: nullableNumber(row.kill ?? row.kills) ?? 0,
        deaths: nullableNumber(row.death ?? row.deaths) ?? 0,
        assists: nullableNumber(row.assist ?? row.assists) ?? 0,
        score: nullableNumber(row.score) ?? 0,
        averageDamage: nullableNumber(row.damage) ?? 0,
        firstKills: nullableNumber(row.first_kill_count) ?? 0,
        isWatchlisted: watchlist.has(norm),
      });
    }
    return teammates;
  }

  private async getScoreboardCached(
    scene: string,
    battleId: string,
    refresh: boolean,
    generation: number,
  ): Promise<Record<string, unknown>> {
    const cacheKey = `${scene}:${battleId}`;
    const cached = this.scoreboardCache.get(cacheKey);
    if (!refresh && cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }
    if (!refresh) {
      const pending = this.scoreboardInFlight.get(cacheKey);
      if (pending) {
        return pending;
      }
    }

    const request = (async () => {
      const { client } = this.requireClient(generation);
      const scoreboard = await client.getScoreboard(scene, battleId);
      this.assertGeneration(generation);
      this.scoreboardCache.set(cacheKey, {
        value: scoreboard,
        expiresAt: Date.now() + SCOREBOARD_TTL,
      });
      return scoreboard;
    })();

    this.scoreboardInFlight.set(cacheKey, request);
    try {
      return await request;
    } finally {
      if (this.scoreboardInFlight.get(cacheKey) === request) {
        this.scoreboardInFlight.delete(cacheKey);
      }
    }
  }

  private async loadScoreboardExtras(
    target: ResolvedTarget,
    targetRoleId: string | null,
    scene: string,
    matches: MatchListItem[],
    refresh: boolean,
    generation: number,
  ): Promise<Map<string, ScoreboardPlayerExtra>> {
    const extras = new Map<string, ScoreboardPlayerExtra>();
    const pending = matches.filter(
      (match) => match.battleId && match.roundWon + match.roundLost > 0,
    );
    if (!pending.length) {
      return extras;
    }

    const concurrency = Math.min(8, pending.length);
    let cursor = 0;

    const worker = async () => {
      while (cursor < pending.length) {
        const match = pending[cursor];
        cursor += 1;
        try {
          const scoreboard = await this.getScoreboardCached(
            scene,
            match.battleId,
            refresh,
            generation,
          );
          const rows = asArray(scoreboard.scoreboard).map(asRecord);
          const row = this.findTargetRow(rows, target, targetRoleId);
          if (!row) {
            continue;
          }
          extras.set(match.battleId, {
            firstKills: nullableNumber(row.first_kill_count) ?? 0,
            adr: nullableNumber(row.damage) ?? 0,
            watchlistTeammates: this.findWatchlistTeammates(
              rows,
              row,
              target.key,
            ),
          });
        } catch (error) {
          if (
            error instanceof AppError &&
            (error.code === "AUTH_EXPIRED" ||
              error.code === "SESSION_CHANGED")
          ) {
            throw error;
          }
        }
      }
    };

    await Promise.all(Array.from({ length: concurrency }, () => worker()));
    return extras;
  }

  private async getGroupRecords(
    cacheKeyValue: string,
    scene: string,
    refresh: boolean,
    generation: number,
  ): Promise<CompetitiveRecordsResult> {
    const cacheKey = comparable(cacheKeyValue);
    const cached = this.groupRecordsCache.get(cacheKey);
    if (!refresh && cached && cached.expiresAt > Date.now()) {
      return cached;
    }
    if (!refresh) {
      const pending = this.groupRecordsInFlight.get(cacheKey);
      if (pending) {
        return pending;
      }
    }

    const request = (async () => {
      const records = await this.fetchCompetitiveBattles(
        scene,
        generation,
        this.cfg.matchLimit,
      );
      this.assertGeneration(generation);
      const value: CompetitiveRecordsResult = {
        battles: records.battles,
        retentionNotice: records.retentionNotice,
        truncated: records.truncated,
      };
      this.groupRecordsCache.set(cacheKey, {
        ...value,
        expiresAt: Date.now() + GROUP_RECORDS_TTL,
      });
      return value;
    })();

    this.groupRecordsInFlight.set(cacheKey, request);
    try {
      return await request;
    } finally {
      if (this.groupRecordsInFlight.get(cacheKey) === request) {
        this.groupRecordsInFlight.delete(cacheKey);
      }
    }
  }

  async getGroupReport(input: {
    players: string[];
    from?: string | null;
    to?: string | null;
    refresh?: boolean;
    teamCoderFilter?: boolean;
  }): Promise<GroupCompetitiveReport> {
    const generation = this.syncGeneration();
    const refresh = input.refresh === true;
    const teamCoderFilter = input.teamCoderFilter === true;

    const rawKeys: string[] = [];
    const seenKeys = new Set<string>();
    for (const value of input.players) {
      const key = decodeIdentifier(value);
      if (!key) {
        continue;
      }
      const lowered = comparable(key);
      if (seenKeys.has(lowered)) {
        continue;
      }
      seenKeys.add(lowered);
      rawKeys.push(key);
    }
    if (!rawKeys.length) {
      throw new AppError("INVALID_REQUEST", "请至少选择一名玩家。");
    }
    if (rawKeys.length > MAX_GROUP_PLAYERS) {
      throw new AppError(
        "INVALID_REQUEST",
        `最多同时统计 ${MAX_GROUP_PLAYERS} 名玩家。`,
      );
    }
    const range = parseGroupDateRange(input.from, input.to);

    interface GroupPlayerSlot {
      key: string;
      displayName: string;
      target: ResolvedTarget | null;
      error: string | null;
    }

    const slots: GroupPlayerSlot[] = new Array(rawKeys.length);
    let resolveCursor = 0;
    const resolveWorker = async () => {
      while (resolveCursor < rawKeys.length) {
        const index = resolveCursor;
        resolveCursor += 1;
        const rawKey = rawKeys[index];
        try {
          const target = await this.resolveTarget(rawKey, generation);
          slots[index] = {
            key: target.key,
            displayName: target.displayName,
            target,
            error: null,
          };
        } catch (error) {
          if (
            error instanceof AppError &&
            (error.code === "AUTH_EXPIRED" ||
              error.code === "SESSION_CHANGED")
          ) {
            throw error;
          }
          slots[index] = {
            key: rawKey,
            displayName: rawKey,
            target: null,
            error: error instanceof AppError ? error.message : "玩家解析失败。",
          };
        }
      }
    };
    await Promise.all(
      Array.from(
        { length: Math.min(GROUP_PLAYER_CONCURRENCY, rawKeys.length) },
        () => resolveWorker(),
      ),
    );
    this.assertGeneration(generation);

    interface LoadedRecords {
      battles: Raw[];
      truncated: boolean;
      scene: string;
    }

    const recordsBySlot = new Map<number, LoadedRecords>();
    const loadableIndices = slots
      .map((slot, index) => (slot.target ? index : -1))
      .filter((index) => index >= 0);

    let loadCursor = 0;
    const loadWorker = async () => {
      while (loadCursor < loadableIndices.length) {
        const slotIndex = loadableIndices[loadCursor];
        loadCursor += 1;
        const slot = slots[slotIndex];
        const target = slot.target;
        if (!target) {
          continue;
        }
        try {
          const profile = await this.getProfileBundle(target, refresh, generation);
          const scene = profile.profile.scene;
          const records = await this.getGroupRecords(
            comparable(target.key),
            scene,
            refresh,
            generation,
          );
          recordsBySlot.set(slotIndex, {
            battles: records.battles,
            truncated: records.truncated,
            scene,
          });
        } catch (error) {
          if (
            error instanceof AppError &&
            (error.code === "AUTH_EXPIRED" ||
              error.code === "SESSION_CHANGED")
          ) {
            throw error;
          }
          slot.error =
            error instanceof AppError ? error.message : "战绩列表获取失败。";
        }
      }
    };
    if (loadableIndices.length) {
      await Promise.all(
        Array.from(
          {
            length: Math.min(
              GROUP_PLAYER_CONCURRENCY,
              loadableIndices.length,
            ),
          },
          () => loadWorker(),
        ),
      );
    }
    this.assertGeneration(generation);

    interface UnionBattle {
      ownerIndex: number;
      rawBattle: Raw;
      listItem: MatchListItem;
      scene: string;
    }

    const battleMap = new Map<string, UnionBattle>();
    const collectUnion = () => {
      battleMap.clear();
      for (let index = 0; index < slots.length; index += 1) {
        const loaded = recordsBySlot.get(index);
        if (!loaded) {
          continue;
        }
        for (const rawBattle of loaded.battles) {
          const battleId = optionalText(rawBattle.battle_id);
          if (!battleId || battleMap.has(battleId)) {
            continue;
          }
          const listItem = normalizeMatchListItem(rawBattle);
          if (
            !listItem.timestamp ||
            listItem.timestamp < range.fromTs ||
            listItem.timestamp >= range.toTs
          ) {
            continue;
          }
          battleMap.set(battleId, {
            ownerIndex: index,
            rawBattle,
            listItem,
            scene: loaded.scene,
          });
        }
      }
    };

    const scoreboards = new Map<string, Raw[]>();
    const attemptedBattleIds = new Set<string>();
    let scoreboardFailures = 0;
    const fetchScoreboards = async () => {
      const pendingBattles = [...battleMap.entries()].filter(
        ([battleId]) => !attemptedBattleIds.has(battleId),
      );
      let scoreboardCursor = 0;
      const scoreboardWorker = async () => {
        while (scoreboardCursor < pendingBattles.length) {
          const [battleId, battle] = pendingBattles[scoreboardCursor];
          scoreboardCursor += 1;
          attemptedBattleIds.add(battleId);
          try {
            const scoreboard = await this.getScoreboardCached(
              battle.scene,
              battleId,
              refresh,
              generation,
            );
            scoreboards.set(
              battleId,
              asArray(scoreboard.scoreboard).map(asRecord),
            );
          } catch (error) {
            if (
              error instanceof AppError &&
              (error.code === "AUTH_EXPIRED" ||
                error.code === "SESSION_CHANGED")
            ) {
              throw error;
            }
            scoreboardFailures += 1;
          }
        }
      };
      if (pendingBattles.length) {
        await Promise.all(
          Array.from(
            {
              length: Math.min(
                GROUP_SCOREBOARD_CONCURRENCY,
                pendingBattles.length,
              ),
            },
            () => scoreboardWorker(),
          ),
        );
      }
    };

    collectUnion();
    await fetchScoreboards();
    this.assertGeneration(generation);

    const roleIdBySlot = new Map<number, string>();
    let recordsExpanded = false;
    for (let index = 0; index < slots.length; index += 1) {
      if (recordsBySlot.has(index)) {
        continue;
      }
      const slot = slots[index];
      const slotDescriptor: GroupParticipantDescriptor = {
        key: slot.key,
        displayName: slot.displayName,
        roleId: slot.target?.roleId ?? null,
      };
      let matchedRow: Raw | null = null;
      let matchedScene = "";
      for (const rows of scoreboards.values()) {
        const row = findScoreboardRow(rows, slotDescriptor, null);
        if (!row) {
          continue;
        }
        const scene = optionalText(row.scene);
        if (scene) {
          matchedRow = row;
          matchedScene = scene;
          break;
        }
      }
      if (!matchedRow || !matchedScene) {
        continue;
      }
      try {
        const records = await this.getGroupRecords(
          slot.key,
          matchedScene,
          refresh,
          generation,
        );
        recordsBySlot.set(index, {
          battles: records.battles,
          truncated: records.truncated,
          scene: matchedScene,
        });
        recordsExpanded = true;
        const roleId = optionalText(matchedRow.role_id);
        if (roleId) {
          roleIdBySlot.set(index, roleId);
        }
        slot.error = null;
      } catch (error) {
        if (
          error instanceof AppError &&
          (error.code === "AUTH_EXPIRED" ||
            error.code === "SESSION_CHANGED")
        ) {
          throw error;
        }
        slot.error =
          error instanceof AppError ? error.message : "战绩列表获取失败。";
      }
    }

    if (recordsExpanded) {
      collectUnion();
      await fetchScoreboards();
      this.assertGeneration(generation);
    }

    const descriptors: GroupParticipantDescriptor[] = slots.map(
      (slot, index) => ({
        key: slot.key,
        displayName: slot.displayName,
        roleId: slot.target?.roleId ?? roleIdBySlot.get(index) ?? null,
      }),
    );

    const matches: GroupMatch[] = [];
    let teamCoderKept = 0;
    let teamCoderFiltered = 0;
    for (const [battleId, battle] of battleMap) {
      const rows = scoreboards.get(battleId);
      if (!rows) {
        continue;
      }
      const ownerSlot = slots[battle.ownerIndex];
      const ownerRoleId =
        optionalText(battle.rawBattle.role_id) ??
        descriptors[battle.ownerIndex]?.roleId ??
        ownerSlot.target?.roleId ??
        null;
      if (teamCoderFilter) {
        const hasWatchlistTeammate = descriptors.some((descriptor) => {
          const row = findScoreboardRow(
            rows,
            descriptor,
            descriptor.key === ownerSlot.key ? ownerRoleId : null,
          );
          return row
            ? this.findWatchlistTeammates(rows, row, descriptor.key).length > 0
            : false;
        });
        if (!hasWatchlistTeammate) {
          teamCoderFiltered += 1;
          continue;
        }
        teamCoderKept += 1;
      }
      matches.push(
        buildGroupMatch(
          {
            battleId,
            ownerKey: ownerSlot.key,
            ownerRoleId,
            listItem: battle.listItem,
          },
          descriptors,
          rows,
        ),
      );
    }
    matches.sort((left, right) => right.timestamp - left.timestamp);

    const players: GroupReportPlayer[] = slots.map((slot) => ({
      key: slot.key,
      displayName: slot.displayName,
      summary: buildGroupSummary(
        { key: slot.key, displayName: slot.displayName },
        matches,
      ),
      error: slot.error,
    }));

    const notices: string[] = [];
    if (teamCoderFilter) {
      notices.push(
        `已按 Team Coder 过滤：仅统计同队包含至少 1 名 Watchlist 玩家的对局（有效 ${teamCoderKept} 局 / 过滤 ${teamCoderFiltered} 局）。`,
      );
    }
    for (let index = 0; index < slots.length; index += 1) {
      const slot = slots[index];
      if (!slot.error || recordsBySlot.has(index)) {
        continue;
      }
      notices.push(
        `未读取到 ${slot.displayName} 的完整战绩列表（${slot.error}）；仅统计其出现在其他人对局中的场次。`,
      );
    }
    const truncatedPlayers = [...recordsBySlot.entries()]
      .filter(([, loaded]) => {
        if (!loaded.truncated) {
          return false;
        }
        let earliest = Number.POSITIVE_INFINITY;
        for (const battle of loaded.battles) {
          const battleTime = timestampMilliseconds(asRecord(battle).ts);
          if (battleTime > 0 && battleTime < earliest) {
            earliest = battleTime;
          }
        }
        return !Number.isFinite(earliest) || range.fromTs <= earliest;
      })
      .map(([index]) => slots[index].displayName);
    if (truncatedPlayers.length) {
      notices.push(
        `${truncatedPlayers.join("、")} 的战绩达到 ${this.cfg.matchLimit} 场上限，范围内更早的对局可能未包含。`,
      );
    }
    if (scoreboardFailures > 0) {
      notices.push(`有 ${scoreboardFailures} 局记分板获取失败，已跳过。`);
    }

    const participantCount = slots.length;
    const report: GroupCompetitiveReport = {
      players,
      matches,
      from: range.from,
      to: range.to,
      totalMatches: matches.length,
      allPlayersMatches: matches.filter(
        (match) => match.participants === participantCount,
      ).length,
      partialMatches: matches.filter(
        (match) =>
          match.participants >= 2 && match.participants < participantCount,
      ).length,
      soloMatches: matches.filter((match) => match.participants === 1).length,
      notices,
      fetchedAt: new Date().toISOString(),
      matchLimit: this.cfg.matchLimit,
      matchRangeMonths: this.cfg.matchRangeMonths,
    };
    this.assertGeneration(generation);
    return report;
  }

  async getMatchDetail(
    identifier: string,
    battleIdValue: string,
    refresh = false,
  ): Promise<MatchDetail> {
    const generation = this.syncGeneration();
    const target = await this.resolveTarget(identifier, generation);
    const battleId = decodeIdentifier(battleIdValue);
    if (!battleId) {
      throw new AppError("INVALID_REQUEST", "缺少对局标识。");
    }

    const cacheKey = `${comparable(target.key)}:${battleId}`;
    const cached = this.detailCache.get(cacheKey);
    if (!refresh && cached && cached.expiresAt > Date.now()) {
      return cached.detail;
    }
    if (!refresh) {
      const pending = this.detailInFlight.get(cacheKey);
      if (pending) {
        return pending;
      }
    }

    const request = (async () => {
      const bundle = await this.getOverviewBundle(
        target,
        refresh,
        generation,
      );
      const rawBattle = bundle.rawBattleMap.get(battleId);
      if (!rawBattle) {
        throw new AppError(
          "MATCH_NOT_FOUND",
          `未在当前用户近${this.cfg.matchRangeMonths}个月最近 ${this.cfg.matchLimit} 场竞技战绩中找到该场比赛。`,
        );
      }

      const { client } = this.requireClient(generation);
      const scoreboard = await this.getScoreboardCached(
        bundle.scene,
        battleId,
        refresh,
        generation,
      );
      this.assertGeneration(generation);
      const rows = asArray(scoreboard.scoreboard).map(asRecord);
      const targetRow = this.findTargetRow(
        rows,
        target,
        bundle.targetRoleId,
      );
      if (!targetRow) {
        throw new AppError(
          "UPSTREAM_ERROR",
          "未能定位目标玩家在该场比赛中的个人数据。",
        );
      }

      let roundsData: RawRoundData | null = null;
      const matchScene = optionalText(targetRow.scene);
      if (matchScene) {
        try {
          roundsData = await client.getPlayerRounds(matchScene, battleId);
          this.assertGeneration(generation);
        } catch (error) {
          if (
            error instanceof AppError &&
            (error.code === "AUTH_EXPIRED" || error.code === "SESSION_CHANGED")
          ) {
            throw error;
          }
          roundsData = null;
        }
      }

      const match = normalizeMatchListItem(rawBattle);
      const teammates = this.buildMatchTeammates(
        rows,
        targetRow,
        target.key,
      );
      const watchlistTeammates = teammates
        .filter((teammate) => teammate.isWatchlisted)
        .map((teammate) => teammate.displayName);
      const detail = normalizeMatchDetail(
        match,
        scoreboard,
        targetRow,
        roundsData,
        watchlistTeammates,
        teammates,
      );
      this.assertGeneration(generation);
      this.detailCache.set(cacheKey, {
        detail,
        expiresAt: Date.now() + DETAIL_TTL,
      });
      return detail;
    })();

    this.detailInFlight.set(cacheKey, request);
    try {
      return await request;
    } finally {
      if (this.detailInFlight.get(cacheKey) === request) {
        this.detailInFlight.delete(cacheKey);
      }
    }
  }
}

export const playerService = new PlayerService();
