import type {
  GroupMatch,
  GroupMatchPlayer,
  GroupPlayerSummary,
  MatchListItem,
  MatchOutcome,
} from "../shared/types";
import { AppError } from "./errors";

type Raw = Record<string, unknown>;

export interface GroupParticipantDescriptor {
  key: string;
  displayName: string;
  roleId: string | null;
}

export interface GroupDateRange {
  from: string;
  to: string;
  fromTs: number;
  toTs: number;
}

export interface GroupBattleInput {
  battleId: string;
  ownerKey: string;
  ownerRoleId: string | null;
  listItem: MatchListItem;
}

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const CHINA_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function asRecord(value: unknown): Raw {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Raw)
    : {};
}

function text(value: unknown, fallback = ""): string {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return fallback;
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
    const parsed = Number(value.replace(/,/g, "").replace(/%$/, ""));
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

function safeUrl(value: unknown): string | null {
  const raw = optionalText(value);
  return raw ? raw.replace(/^http:\/\//i, "https://") : null;
}

function comparable(value: string): string {
  return value.toLocaleLowerCase("zh-CN");
}

function round(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function chinaDateString(timestamp: number): string {
  return new Date(timestamp + CHINA_OFFSET_MS).toISOString().slice(0, 10);
}

function parseDateStart(value: string, label: string): number {
  const match = DATE_PATTERN.exec(value);
  if (!match) {
    throw new AppError("INVALID_REQUEST", `${label}格式应为 YYYY-MM-DD。`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new AppError("INVALID_REQUEST", `${label}不是有效日期。`);
  }
  return utc - CHINA_OFFSET_MS;
}

export function parseGroupDateRange(
  fromValue?: string | null,
  toValue?: string | null,
  now = Date.now(),
): GroupDateRange {
  const today = chinaDateString(now);
  const from = (fromValue ?? "").trim() || today;
  const to = (toValue ?? "").trim() || today;
  const fromTs = parseDateStart(from, "开始日期");
  const toStart = parseDateStart(to, "结束日期");
  if (fromTs > toStart) {
    throw new AppError("INVALID_REQUEST", "开始日期不能晚于结束日期。");
  }
  return { from, to, fromTs, toTs: toStart + DAY_MS };
}

export function findScoreboardRow(
  rows: Raw[],
  descriptor: GroupParticipantDescriptor,
  ownerRoleId: string | null,
): Raw | null {
  const roleIds = [descriptor.roleId, ownerRoleId].filter(
    (value): value is string => Boolean(value && value.trim()),
  );
  for (const roleId of roleIds) {
    const lowered = comparable(roleId);
    const row = rows.find(
      (item) => comparable(text(item.role_id)) === lowered,
    );
    if (row) {
      return row;
    }
  }

  const targetName = comparable(descriptor.key);
  const byName = rows.find(
    (item) => comparable(text(item.user_name)) === targetName,
  );
  if (byName) {
    return byName;
  }

  const base = comparable(descriptor.key.split("#")[0] ?? "");
  if (base) {
    const byBase = rows.filter(
      (item) => comparable(text(item.user_name).split("#")[0] ?? "") === base,
    );
    if (byBase.length === 1) {
      return byBase[0];
    }
  }
  return null;
}

function absentPlayer(
  descriptor: GroupParticipantDescriptor,
): GroupMatchPlayer {
  return {
    key: descriptor.key,
    displayName: descriptor.displayName,
    participated: false,
    isOpponent: false,
    result: null,
    agentName: null,
    agentIcon: null,
    kills: 0,
    deaths: 0,
    assists: 0,
    killDeathDiff: 0,
    kdaScore: 0,
    score: 0,
    performanceScore: null,
    performanceRating: null,
    adr: 0,
    firstKills: 0,
  };
}

export function buildGroupMatch(
  battle: GroupBattleInput,
  descriptors: GroupParticipantDescriptor[],
  rows: Raw[],
): GroupMatch {
  const { listItem } = battle;
  const located = descriptors.map((descriptor) => ({
    descriptor,
    row: findScoreboardRow(
      rows,
      descriptor,
      descriptor.key === battle.ownerKey ? battle.ownerRoleId : null,
    ),
  }));
  const teams = located.map(({ row }) =>
    row ? comparable(text(row.team).trim()) : "",
  );

  let referenceTeam = "";
  for (const team of teams) {
    if (team) {
      referenceTeam = team;
      break;
    }
  }

  const ownerIndex = located.findIndex(
    ({ descriptor }) => descriptor.key === battle.ownerKey,
  );
  const ownerTeam = ownerIndex >= 0 ? teams[ownerIndex] : "";

  let winnerTeam = "";
  if (listItem.outcome === "win") {
    winnerTeam = ownerTeam;
  } else if (listItem.outcome === "loss" && ownerTeam) {
    winnerTeam = teams.find((team) => team && team !== ownerTeam) ?? "";
    if (!winnerTeam) {
      winnerTeam =
        rows
          .map((row) => comparable(text(row.team).trim()))
          .find((team) => team && team !== ownerTeam) ?? "";
    }
  }

  const players: GroupMatchPlayer[] = located.map(({ descriptor, row }, index) => {
    const team = teams[index];
    if (!row) {
      if (descriptor.key === battle.ownerKey) {
        const kills = listItem.kills;
        const deaths = listItem.deaths;
        const assists = listItem.assists;
        return {
          key: descriptor.key,
          displayName: descriptor.displayName,
          participated: true,
          isOpponent: Boolean(team && referenceTeam && team !== referenceTeam),
          result: listItem.outcome,
          agentName: listItem.agentName || null,
          agentIcon: listItem.agentIcon,
          kills,
          deaths,
          assists,
          killDeathDiff: kills - deaths,
          kdaScore: listItem.kdaScore,
          score: listItem.score,
          performanceScore: listItem.performanceScore,
          performanceRating: listItem.performanceRating,
          adr: 0,
          firstKills: 0,
        };
      }
      return absentPlayer(descriptor);
    }

    const kills = nullableNumber(row.kill ?? row.kills) ?? 0;
    const deaths = nullableNumber(row.death ?? row.deaths) ?? 0;
    const assists = nullableNumber(row.assist ?? row.assists) ?? 0;
    const agent = asRecord(row.used_agent);
    let result: MatchOutcome | null = null;
    if (listItem.outcome === "draw") {
      result = "draw";
    } else if (winnerTeam && team) {
      result = team === winnerTeam ? "win" : "loss";
    }

    return {
      key: descriptor.key,
      displayName: descriptor.displayName,
      participated: true,
      isOpponent: Boolean(team && referenceTeam && team !== referenceTeam),
      result,
      agentName: optionalText(agent.name),
      agentIcon: safeUrl(agent.icon),
      kills,
      deaths,
      assists,
      killDeathDiff: kills - deaths,
      kdaScore:
        nullableNumber(row.kda_score) ??
        round((kills + assists) / Math.max(deaths, 1), 2),
      score: nullableNumber(row.score) ?? 0,
      performanceScore: nullableNumber(row.performance_score),
      performanceRating: optionalText(row.performance_rating),
      adr: nullableNumber(row.damage) ?? 0,
      firstKills: nullableNumber(row.first_kill_count) ?? 0,
    };
  });

  const participants = players.filter((player) => player.participated).length;

  return {
    battleId: battle.battleId,
    playedAt: listItem.playedAt,
    timestamp: listItem.timestamp,
    mapName: listItem.mapName,
    mapImage: listItem.mapImage,
    modeName: listItem.modeName,
    roundsWon: listItem.roundWon,
    roundsLost: listItem.roundLost,
    participants,
    players,
  };
}

export function buildGroupSummary(
  descriptor: Pick<GroupParticipantDescriptor, "key" | "displayName">,
  matches: GroupMatch[],
): GroupPlayerSummary {
  let matchesCount = 0;
  let wins = 0;
  let losses = 0;
  let draws = 0;
  let totalKills = 0;
  let totalDeaths = 0;
  let totalAssists = 0;
  let totalFirstKills = 0;
  let scoreSum = 0;
  let scoreCount = 0;
  let performanceSum = 0;
  let performanceCount = 0;
  let weightedAdr = 0;
  let totalRounds = 0;
  let adrSum = 0;
  let adrCount = 0;

  for (const match of matches) {
    const player = match.players.find((item) => item.key === descriptor.key);
    if (!player || !player.participated) {
      continue;
    }
    matchesCount += 1;
    if (player.result === "win") {
      wins += 1;
    } else if (player.result === "loss") {
      losses += 1;
    } else if (player.result === "draw") {
      draws += 1;
    }
    totalKills += player.kills;
    totalDeaths += player.deaths;
    totalAssists += player.assists;
    totalFirstKills += player.firstKills;
    if (player.score > 0) {
      scoreSum += player.score;
      scoreCount += 1;
    }
    if (player.performanceScore !== null && player.performanceScore > 0) {
      performanceSum += player.performanceScore;
      performanceCount += 1;
    }
    const rounds = match.roundsWon + match.roundsLost;
    if (rounds > 0) {
      weightedAdr += player.adr * rounds;
      totalRounds += rounds;
    } else {
      adrSum += player.adr;
      adrCount += 1;
    }
  }

  const avgAdr =
    totalRounds > 0
      ? round(weightedAdr / totalRounds, 1)
      : adrCount
        ? round(adrSum / adrCount, 1)
        : 0;

  return {
    key: descriptor.key,
    displayName: descriptor.displayName,
    matches: matchesCount,
    wins,
    losses,
    draws,
    winRate: matchesCount ? round((wins / matchesCount) * 100, 1) : 0,
    totalKills,
    totalDeaths,
    totalAssists,
    avgKills: matchesCount ? round(totalKills / matchesCount, 1) : 0,
    avgDeaths: matchesCount ? round(totalDeaths / matchesCount, 1) : 0,
    avgAssists: matchesCount ? round(totalAssists / matchesCount, 1) : 0,
    kda: round((totalKills + totalAssists) / Math.max(totalDeaths, 1), 2),
    killDeathDiff: totalKills - totalDeaths,
    avgScore: scoreCount ? round(scoreSum / scoreCount, 1) : 0,
    avgPerformanceScore: performanceCount
      ? round(performanceSum / performanceCount, 1)
      : 0,
    avgAdr,
    totalFirstKills,
    avgFirstKills: matchesCount ? round(totalFirstKills / matchesCount, 1) : 0,
  };
}
