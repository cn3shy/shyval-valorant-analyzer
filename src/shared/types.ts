export type MatchOutcome = "win" | "loss" | "draw";
export type SessionSource = "env" | "runtime";

export interface AppStatus {
  ok: boolean;
  cookieConfigured: boolean;
  sessionSource: SessionSource | null;
  canDisconnect: boolean;
  targetsFileConfigured: boolean;
  watchlistFileConfigured: boolean;
  watchlistCount: number;
  version: string;
  matchLimit: number;
  matchRangeMonths: number;
}

export interface PlayerOption {
  key: string;
  displayName: string;
  rank: string | null;
  level: number | null;
  avatarUrl: string | null;
  region: string | null;
  source: "account" | "local" | "watchlist";
  available: boolean;
}

export interface WatchlistStatus {
  fileConfigured: boolean;
  players: string[];
}

export interface WatchlistMutationResult {
  changed: boolean;
  players: string[];
}

export interface PlayerProfile {
  key: string;
  displayName: string;
  accountName: string | null;
  avatarUrl: string | null;
  gameAvatarUrl: string | null;
  level: number | null;
  rank: string | null;
  rankPoints: string | null;
  region: string | null;
}

export interface DistributionItem {
  name: string;
  count: number;
  percent: number;
  icon: string | null;
}

export interface CompetitiveSummary {
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  totalKills: number;
  totalDeaths: number;
  totalAssists: number;
  avgKills: number;
  avgDeaths: number;
  avgAssists: number;
  kda: number;
  avgScore: number;
  avgPerformanceScore: number;
  bestAgent: DistributionItem | null;
  bestMap: DistributionItem | null;
  currentStreak: {
    outcome: MatchOutcome | null;
    count: number;
  };
}

export interface MatchListItem {
  battleId: string;
  matchId: string;
  playedAt: string;
  timestamp: number;
  resultTitle: string;
  outcome: MatchOutcome;
  agentName: string;
  agentNameEn: string;
  agentIcon: string | null;
  mapName: string;
  mapImage: string | null;
  modeName: string;
  kills: number;
  deaths: number;
  assists: number;
  kda: string;
  kdaScore: number;
  score: number;
  roundWon: number;
  roundLost: number;
  performanceScore: number | null;
  performanceRating: string | null;
  rankPointChange: string | null;
  rankChange: number | null;
  rankIcon: string | null;
  hasHighlight: boolean;
  achievements: string[];
  watchlistTeammates: string[];
}

export interface SixDimStats {
  matches: number;
  rounds: number;
  acs: number;
  kpr: number;
  opr: number;
  apr: number;
  aur: number;
  spr: number;
}

export interface SixDimComparisonPlayer {
  key: string;
  displayName: string;
  sixDim: SixDimStats | null;
  teamCoderSixDim: SixDimStats | null;
  teamCoderValidMatches: number | null;
  totalMatches: number | null;
  error: string | null;
}

export interface TeamCoderOverview {
  summary: CompetitiveSummary;
  sixDim: SixDimStats | null;
  agents: DistributionItem[];
  maps: DistributionItem[];
  validMatches: number;
  filteredMatches: number;
}

export interface SixDimComparison {
  players: SixDimComparisonPlayer[];
  fetchedAt: string;
}

export interface CompetitiveOverview {
  player: PlayerProfile;
  summary: CompetitiveSummary;
  sixDim: SixDimStats | null;
  teamCoder: TeamCoderOverview | null;
  matches: MatchListItem[];
  agents: DistributionItem[];
  maps: DistributionItem[];
  fetchedAt: string;
  retentionNotice: string;
  truncated: boolean;
  matchLimit: number;
  matchRangeMonths: number;
  availableMatchCount: number;
}

export interface RoundStats {
  kills: number;
  deaths: number;
  assists: number;
  kda: number;
  damage: number;
  averageDamage: number;
  economyRemaining: number;
  won: number;
  attack: number;
}

export interface RoundItem extends RoundStats {
  roundNumber: number;
  title: string;
  label: string;
}

export interface MatchAchievement {
  title: string;
  description: string;
  icon: string | null;
}

export interface MatchTeammate {
  key: string;
  displayName: string;
  agentName: string;
  agentIcon: string | null;
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  averageDamage: number;
  firstKills: number;
  isWatchlisted: boolean;
}

export interface MatchDetail {
  match: MatchListItem;
  playerName: string;
  agentName: string;
  agentNameEn: string;
  agentIcon: string | null;
  agentBackground: string | null;
  mapName: string;
  mapImage: string | null;
  modeName: string;
  duration: string;
  endedAt: string;
  roundsWon: number;
  roundsLost: number;
  teamKills: number;
  teamDeaths: number;
  team: string;
  rankPlacement: number | null;
  kda: string;
  kdaScore: number;
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  scoreAverage: number;
  performanceScore: number | null;
  performanceRating: string | null;
  adr: number;
  totalDamage: number | null;
  kast: string | null;
  headshotKillRate: string | null;
  economy: number | null;
  plants: number;
  defuses: number;
  firstKills: number;
  clutches: number;
  aces: number;
  teamAces: number;
  thrifties: number;
  flawless: number;
  headShots: number;
  bodyShots: number;
  legShots: number;
  headshotRate: string | null;
  bodyShotRate: string | null;
  legShotRate: string | null;
  rankName: string | null;
  rankIcon: string | null;
  rankPointChange: string | null;
  attack: RoundStats | null;
  defense: RoundStats | null;
  achievements: MatchAchievement[];
  watchlistTeammates: string[];
  teammates: MatchTeammate[];
}

export interface GroupPlayerSummary {
  key: string;
  displayName: string;
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  totalKills: number;
  totalDeaths: number;
  totalAssists: number;
  avgKills: number;
  avgDeaths: number;
  avgAssists: number;
  kda: number;
  killDeathDiff: number;
  avgScore: number;
  avgPerformanceScore: number;
  avgAdr: number;
  totalFirstKills: number;
  avgFirstKills: number;
}

export interface GroupMatchPlayer {
  key: string;
  displayName: string;
  participated: boolean;
  isOpponent: boolean;
  result: MatchOutcome | null;
  agentName: string | null;
  agentIcon: string | null;
  kills: number;
  deaths: number;
  assists: number;
  killDeathDiff: number;
  kdaScore: number;
  score: number;
  performanceScore: number | null;
  performanceRating: string | null;
  adr: number;
  firstKills: number;
}

export interface GroupMatch {
  battleId: string;
  playedAt: string;
  timestamp: number;
  mapName: string;
  mapImage: string | null;
  modeName: string;
  roundsWon: number;
  roundsLost: number;
  participants: number;
  players: GroupMatchPlayer[];
}

export interface GroupReportPlayer {
  key: string;
  displayName: string;
  summary: GroupPlayerSummary;
  error: string | null;
}

export interface GroupCompetitiveReport {
  players: GroupReportPlayer[];
  matches: GroupMatch[];
  from: string;
  to: string;
  totalMatches: number;
  allPlayersMatches: number;
  partialMatches: number;
  soloMatches: number;
  notices: string[];
  fetchedAt: string;
  matchLimit: number;
  matchRangeMonths: number;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
  };
}

export interface ConnectSessionPayload {
  cookie: string;
}
