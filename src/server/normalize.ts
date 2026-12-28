import type {
  CompetitiveOverview,
  CompetitiveSummary,
  DistributionItem,
  MatchAchievement,
  MatchDetail,
  MatchListItem,
  MatchOutcome,
  ParameterItem,
  PlayerProfile,
  RoundItem,
  RoundStats,
  SixDimStats,
} from "../shared/types";
import type { RawRoundData } from "./mval-client";

type Raw = Record<string, unknown>;

function asRecord(value: unknown): Raw {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Raw)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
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

function numberValue(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.replace(/,/g, "").replace(/%$/, ""));
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallback;
}

function nullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const parsed = numberValue(value, Number.NaN);
  return Number.isFinite(parsed) ? parsed : null;
}

function round(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function safeUrl(value: unknown): string | null {
  const raw = optionalText(value);
  if (!raw) {
    return null;
  }
  return raw.replace(/^http:\/\//i, "https://");
}

function outcomeFromTitle(title: string): MatchOutcome {
  if (title.includes("胜")) {
    return "win";
  }
  if (title.includes("负") || title.includes("败")) {
    return "loss";
  }
  return "draw";
}

export function timestampMilliseconds(value: unknown): number {
  const parsed = numberValue(value, 0);
  if (!parsed) {
    return 0;
  }
  return parsed < 1_000_000_000_000 ? parsed * 1000 : parsed;
}

function fallbackTime(timestamp: number): string {
  if (!timestamp) {
    return "";
  }
  const parts = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(timestamp));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.month}-${values.day} ${values.hour}:${values.minute}`;
}

export function normalizeProfile(
  key: string,
  rawProfile: Raw,
  gameInfo: Raw,
): PlayerProfile {
  return {
    key,
    displayName: key,
    accountName: optionalText(rawProfile.nickName),
    avatarUrl: safeUrl(rawProfile.headUrl),
    gameAvatarUrl: safeUrl(gameInfo.gameHeadUrl),
    level: nullableNumber(gameInfo.level),
    rank: optionalText(gameInfo.tier),
    rankPoints: optionalText(gameInfo.league_point),
    region: optionalText(gameInfo.areaName),
  };
}

export function normalizeMatchListItem(rawValue: unknown): MatchListItem {
  const raw = asRecord(rawValue);
  const map = asRecord(raw.used_map);
  const tier = asRecord(raw.competitive_tier);
  const timestamp = timestampMilliseconds(raw.ts);
  const resultTitle = text(raw.result_title, "未知");
  const kills = numberValue(raw.kills);
  const deaths = numberValue(raw.deaths);
  const assists = numberValue(raw.assists);
  const achievements = asArray(raw.achievement)
    .map((item) => optionalText(asRecord(item).desc))
    .filter((item): item is string => Boolean(item));

  return {
    battleId: text(raw.battle_id),
    matchId: text(raw.match_id),
    playedAt: text(raw.time) || fallbackTime(timestamp),
    timestamp,
    resultTitle,
    outcome: outcomeFromTitle(resultTitle),
    agentName: text(raw.hero_name, "未知英雄"),
    agentNameEn: text(raw.agent_name_en),
    agentIcon: safeUrl(raw.image_url),
    mapName: text(map.name, "未知地图"),
    mapImage: safeUrl(map.icon),
    modeName: text(raw.game_mode, "竞技模式"),
    kills,
    deaths,
    assists,
    kda: text(raw.kda, `${kills}/${deaths}/${assists}`),
    kdaScore:
      nullableNumber(raw.kda_score) ??
      round((kills + assists) / Math.max(deaths, 1), 2),
    score: numberValue(raw.score),
    roundWon: numberValue(raw.round_won),
    roundLost: numberValue(raw.round_fail),
    performanceScore: nullableNumber(raw.performance_score),
    performanceRating: optionalText(raw.performance_rating),
    rankPointChange: optionalText(tier.competitive_point_change),
    rankChange: nullableNumber(tier.competitive_tier_change),
    rankIcon: safeUrl(tier.competitive_tier_icon),
    hasHighlight: raw.has_highlight === true,
    achievements,
    watchlistTeammates: [],
  };
}

function buildDistribution(
  matches: MatchListItem[],
  pick: (match: MatchListItem) => { name: string; icon: string | null },
): DistributionItem[] {
  const counts = new Map<string, { count: number; icon: string | null }>();
  for (const match of matches) {
    const item = pick(match);
    const name = item.name.trim() || "未知";
    const existing = counts.get(name);
    if (existing) {
      existing.count += 1;
      existing.icon ??= item.icon;
    } else {
      counts.set(name, { count: 1, icon: item.icon });
    }
  }

  return [...counts.entries()]
    .map(([name, details]) => ({
      name,
      count: details.count,
      percent: matches.length ? round((details.count / matches.length) * 100, 1) : 0,
      icon: details.icon,
    }))
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name));
}

function calculateSummary(
  matches: MatchListItem[],
  agents: DistributionItem[],
  maps: DistributionItem[],
): CompetitiveSummary {
  const wins = matches.filter((match) => match.outcome === "win").length;
  const losses = matches.filter((match) => match.outcome === "loss").length;
  const draws = matches.length - wins - losses;
  const totalKills = matches.reduce((sum, match) => sum + match.kills, 0);
  const totalDeaths = matches.reduce((sum, match) => sum + match.deaths, 0);
  const totalAssists = matches.reduce((sum, match) => sum + match.assists, 0);
  const scores = matches.map((match) => match.score).filter((value) => value > 0);
  const performance = matches
    .map((match) => match.performanceScore)
    .filter((value): value is number => value !== null && value > 0);
  const firstOutcome = matches[0]?.outcome ?? null;
  let streakCount = 0;
  if (firstOutcome) {
    for (const match of matches) {
      if (match.outcome !== firstOutcome) {
        break;
      }
      streakCount += 1;
    }
  }

  return {
    matches: matches.length,
    wins,
    losses,
    draws,
    winRate: matches.length ? round((wins / matches.length) * 100, 1) : 0,
    totalKills,
    totalDeaths,
    totalAssists,
    avgKills: matches.length ? round(totalKills / matches.length, 1) : 0,
    avgDeaths: matches.length ? round(totalDeaths / matches.length, 1) : 0,
    avgAssists: matches.length ? round(totalAssists / matches.length, 1) : 0,
    kda: round((totalKills + totalAssists) / Math.max(totalDeaths, 1), 2),
    avgScore: scores.length
      ? round(scores.reduce((sum, value) => sum + value, 0) / scores.length, 1)
      : 0,
    avgPerformanceScore: performance.length
      ? round(performance.reduce((sum, value) => sum + value, 0) / performance.length, 1)
      : 0,
    bestAgent: agents[0] ?? null,
    bestMap: maps[0] ?? null,
    currentStreak: {
      outcome: firstOutcome,
      count: streakCount,
    },
  };
}

export function calculateMatchAggregates(matches: MatchListItem[]): {
  summary: CompetitiveSummary;
  agents: DistributionItem[];
  maps: DistributionItem[];
} {
  const agents = buildDistribution(matches, (match) => ({
    name: match.agentName,
    icon: match.agentIcon,
  }));
  const maps = buildDistribution(matches, (match) => ({
    name: match.mapName,
    icon: match.mapImage,
  }));
  return {
    summary: calculateSummary(matches, agents, maps),
    agents,
    maps,
  };
}

export function normalizeCompetitiveOverview(
  key: string,
  rawProfile: Raw,
  gameInfo: Raw,
  rawBattles: unknown[],
  details: { retentionNotice: string; truncated: boolean },
): Omit<
  CompetitiveOverview,
  "matchLimit" | "matchRangeMonths" | "availableMatchCount"
> {
  const matches = rawBattles.map(normalizeMatchListItem);
  const aggregates = calculateMatchAggregates(matches);

  return {
    player: normalizeProfile(key, rawProfile, gameInfo),
    summary: aggregates.summary,
    sixDim: null,
    teamCoder: null,
    matches,
    agents: aggregates.agents,
    maps: aggregates.maps,
    fetchedAt: new Date().toISOString(),
    retentionNotice: details.retentionNotice,
    truncated: details.truncated,
  };
}

export interface ScoreboardPlayerExtra {
  firstKills: number;
  adr: number;
  watchlistTeammates: string[];
}

export function calculateSixDimStats(
  matches: MatchListItem[],
  extras: Map<string, ScoreboardPlayerExtra>,
): SixDimStats | null {
  let coveredMatches = 0;
  let rounds = 0;
  let score = 0;
  let kills = 0;
  let deaths = 0;
  let assists = 0;
  let firstKills = 0;
  let weightedAdr = 0;

  for (const match of matches) {
    const matchRounds = match.roundWon + match.roundLost;
    const extra = extras.get(match.battleId);
    if (matchRounds <= 0 || !extra) {
      continue;
    }
    coveredMatches += 1;
    rounds += matchRounds;
    score += match.score;
    kills += match.kills;
    deaths += match.deaths;
    assists += match.assists;
    firstKills += extra.firstKills;
    weightedAdr += extra.adr * matchRounds;
  }

  if (coveredMatches === 0 || rounds <= 0) {
    return null;
  }

  return {
    matches: coveredMatches,
    rounds,
    acs: round(score / rounds, 1),
    kpr: round(kills / rounds, 2),
    opr: round(firstKills / rounds, 2),
    apr: round(assists / rounds, 2),
    aur: round(weightedAdr / rounds, 1),
    spr: round(1 - deaths / rounds, 2),
  };
}

function normalizeRoundStats(rawValue: unknown): RoundStats | null {
  if (!rawValue || typeof rawValue !== "object") {
    return null;
  }
  const raw = asRecord(rawValue);
  return {
    kills: numberValue(raw.kills),
    deaths: numberValue(raw.deaths),
    assists: numberValue(raw.assists),
    kda: numberValue(raw.kda),
    damage: numberValue(raw.damage),
    averageDamage: numberValue(raw.damage_avg),
    economyRemaining: numberValue(raw.economy_remaining),
    won: numberValue(raw.is_win),
    attack: numberValue(raw.is_attack),
  };
}

function normalizeRounds(rawRounds: unknown[]): RoundItem[] {
  const rounds: RoundItem[] = [];
  for (const item of rawRounds) {
    const raw = asRecord(item);
    const roundNumber = numberValue(raw.round_num, -1);
    if (roundNumber < 0) {
      continue;
    }
    const stats = normalizeRoundStats(raw);
    if (!stats) {
      continue;
    }
    rounds.push({
      ...stats,
      roundNumber,
      title: text(raw.title, `第${roundNumber + 1}回合`),
      label: text(raw.round_name, String(roundNumber + 1)),
    });
  }
  return rounds;
}

function findStat(
  roundMatch: Raw,
  description: string,
): { value: string | null; numericValue: number | null } {
  const stats = asArray(roundMatch.stat);
  for (const entry of stats) {
    const raw = asRecord(entry);
    if (text(raw.desc) === description) {
      return {
        value: optionalText(raw.value),
        numericValue: nullableNumber(raw.value),
      };
    }
  }
  return { value: null, numericValue: null };
}

function normalizeAchievements(rawRow: Raw): MatchAchievement[] {
  const achievements: MatchAchievement[] = [];
  for (const item of asArray(rawRow.achievement)) {
    const raw = asRecord(item);
    const title = optionalText(raw.desc) ?? optionalText(raw.aclos_desc) ?? "对局成就";
    const alternate = optionalText(raw.aclos_desc);
    achievements.push({
      title,
      description: alternate && alternate !== title ? alternate : "",
      icon: safeUrl(raw.aclos_icon ?? raw.icon),
    });
  }
  return achievements;
}

function buildParameters(
  match: MatchListItem,
  detail: Raw,
  row: Raw,
  values: {
    adr: number;
    totalDamage: number | null;
    kast: string | null;
    headshotKillRate: string | null;
    roundsAvailable: boolean;
  },
): ParameterItem[] {
  return [
    { key: "battle_id", label: "对局标识", value: match.battleId },
    { key: "match_id", label: "比赛标识", value: match.matchId },
    { key: "ended_at", label: "结束时间", value: text(detail.end_time) || null },
    { key: "duration", label: "对局时长", value: text(detail.duration) || null },
    { key: "mode", label: "游戏模式", value: text(detail.game_mode_name, match.modeName) },
    { key: "map", label: "地图", value: text(asRecord(detail.used_map).name, match.mapName) },
    {
      key: "agent",
      label: "英雄",
      value: text(asRecord(row.used_agent).name ?? asRecord(detail.used_agent).name, match.agentName),
    },
    { key: "result", label: "结果", value: match.resultTitle },
    { key: "kda", label: "KDA", value: match.kda },
    { key: "kda_score", label: "KDA 比率", value: match.kdaScore },
    { key: "kills", label: "击败", value: match.kills },
    { key: "deaths", label: "阵亡", value: match.deaths },
    { key: "assists", label: "助攻", value: match.assists },
    { key: "score", label: "战斗评分", value: match.score },
    { key: "score_avg", label: "场均战斗评分", value: numberValue(row.score_avg) },
    {
      key: "performance_score",
      label: "表现评分",
      value: nullableNumber(row.performance_score ?? detail.performance_score),
    },
    {
      key: "performance_rating",
      label: "表现评级",
      value: optionalText(row.performance_rating ?? detail.performance_rating),
    },
    { key: "adr", label: "回合均伤", value: values.adr },
    { key: "total_damage", label: "总伤害", value: values.totalDamage },
    { key: "kast", label: "KAST", value: values.kast },
    { key: "headshot_kill_rate", label: "精准击败率", value: values.headshotKillRate },
    { key: "economy", label: "经济值", value: nullableNumber(row.economy) },
    { key: "first_kill_count", label: "首杀", value: numberValue(row.first_kill_count) },
    { key: "plant_count", label: "部署", value: numberValue(row.plant_count) },
    { key: "defuse_count", label: "拆除", value: numberValue(row.defuse_count) },
    { key: "clutch", label: "残局取胜", value: numberValue(row.clutch) },
    { key: "ace", label: "王牌精锐", value: numberValue(row.ace) },
    { key: "teamace", label: "王牌小队", value: numberValue(row.teamace) },
    { key: "thrifty", label: "高效火力", value: numberValue(row.thrifty) },
    { key: "flawless", label: "完美团灭", value: numberValue(row.flawless) },
    { key: "total_head_shots", label: "头部命中", value: numberValue(row.total_head_shots) },
    { key: "head_shots_rate", label: "头部命中率", value: optionalText(row.head_shots_rate) },
    { key: "total_body_shots", label: "身体命中", value: numberValue(row.total_body_shots) },
    { key: "body_shots_rate", label: "身体命中率", value: optionalText(row.body_shots_rate) },
    { key: "total_leg_shots", label: "腿部命中", value: numberValue(row.total_leg_shots) },
    { key: "leg_shots_rate", label: "腿部命中率", value: optionalText(row.leg_shots_rate) },
    { key: "rounds_available", label: "逐回合数据", value: values.roundsAvailable },
  ];
}

export function normalizeMatchDetail(
  match: MatchListItem,
  scoreboardData: Raw,
  rowValue: Raw,
  roundsData: RawRoundData | null,
  watchlistTeammates: string[] = [],
): MatchDetail {
  const detail = asRecord(scoreboardData.detail);
  const row = asRecord(rowValue);
  const rowAgent = asRecord(row.used_agent);
  const detailAgent = asRecord(detail.used_agent);
  const map = asRecord(detail.used_map);
  const roundMatch = asRecord(roundsData?.match);
  const rawRounds = asArray(roundsData?.rounds);
  const rounds = normalizeRounds(rawRounds);
  const overallRound = rawRounds
    .map(asRecord)
    .find((entry) => numberValue(entry.round_num, -1) === -1);
  const overallStats = normalizeRoundStats(overallRound);
  const kastStat = findStat(roundMatch, "KAST");
  const adrStat = findStat(roundMatch, "回合均伤");
  const headshotStat = findStat(roundMatch, "精准击败率");
  const kills = numberValue(row.kill ?? row.kills ?? detail.kill, match.kills);
  const deaths = numberValue(row.death ?? row.deaths, match.deaths);
  const assists = numberValue(row.assist ?? row.assists, match.assists);
  const adr = adrStat.numericValue ?? numberValue(row.damage);
  const totalDamage =
    overallStats?.damage ??
    (rounds.length ? rounds.reduce((sum, roundItem) => sum + roundItem.damage, 0) : null);
  const kast = kastStat.value;
  const headshotKillRate = headshotStat.value;
  const roundsAvailable = Boolean(roundsData && rounds.length > 0);
  const achievements = normalizeAchievements(row);
  const kdaScore =
    nullableNumber(row.kda_score) ??
    round((kills + assists) / Math.max(deaths, 1), 2);

  return {
    match,
    playerName: text(row.user_name),
    agentName: text(rowAgent.name ?? detailAgent.name, match.agentName),
    agentNameEn: text(rowAgent.e_name ?? detailAgent.e_name, match.agentNameEn),
    agentIcon: safeUrl(rowAgent.icon ?? detailAgent.icon ?? match.agentIcon),
    agentBackground: safeUrl(rowAgent.bg_url ?? detailAgent.bg_url),
    mapName: text(map.name, match.mapName),
    mapImage: safeUrl(map.icon ?? match.mapImage),
    modeName: text(detail.game_mode_name, match.modeName),
    duration: text(detail.duration),
    endedAt: text(detail.end_time),
    roundsWon: numberValue(detail.winning_games, match.roundWon),
    roundsLost: numberValue(detail.failed_games, match.roundLost),
    teamKills: numberValue(detail.team_kill),
    teamDeaths: numberValue(detail.team_death),
    team: text(row.team ?? detail.my_team),
    rankPlacement: nullableNumber(detail.rank),
    kda: text(row.kda, match.kda),
    kdaScore,
    kills,
    deaths,
    assists,
    score: numberValue(row.score ?? detail.score, match.score),
    scoreAverage: numberValue(row.score_avg),
    performanceScore: nullableNumber(row.performance_score ?? detail.performance_score),
    performanceRating: optionalText(row.performance_rating ?? detail.performance_rating),
    adr,
    totalDamage,
    kast,
    headshotKillRate,
    economy: nullableNumber(row.economy),
    plants: numberValue(row.plant_count),
    defuses: numberValue(row.defuse_count),
    firstKills: numberValue(row.first_kill_count),
    clutches: numberValue(row.clutch),
    aces: numberValue(row.ace),
    teamAces: numberValue(row.teamace),
    thrifties: numberValue(row.thrifty),
    flawless: numberValue(row.flawless),
    headShots: numberValue(row.total_head_shots),
    bodyShots: numberValue(row.total_body_shots),
    legShots: numberValue(row.total_leg_shots),
    headshotRate: optionalText(row.head_shots_rate),
    bodyShotRate: optionalText(row.body_shots_rate),
    legShotRate: optionalText(row.leg_shots_rate),
    rankName: optionalText(row.tier_name),
    rankIcon: safeUrl(row.tier_icon ?? match.rankIcon),
    rankPointChange: match.rankPointChange,
    attack: normalizeRoundStats(roundsData?.attack_round),
    defense: normalizeRoundStats(roundsData?.defense_round),
    rounds,
    roundsAvailable,
    achievements,
    watchlistTeammates,
    parameters: buildParameters(match, detail, row, {
      adr,
      totalDamage,
      kast,
      headshotKillRate,
      roundsAvailable,
    }),
  };
}
