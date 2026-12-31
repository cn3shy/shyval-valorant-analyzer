import type {
  GroupCompetitiveReport,
  GroupMatch,
  GroupMatchPlayer,
  GroupPlayerSummary,
  GroupReportPlayer,
  MatchOutcome,
} from "../../shared/types";

export const outcomeText: Record<MatchOutcome, string> = {
  win: "胜",
  loss: "负",
  draw: "平",
};

const TOTAL_HEADERS = [
  "玩家",
  "场次",
  "胜-负",
  "胜率",
  "正负值",
  "总 K/D/A",
  "KDA",
];

const AVG_HEADERS = [
  "玩家",
  "场均正负值",
  "场均 K/D/A",
  "场均战斗评分",
  "场均表现评分",
  "回合均伤",
  "场均首杀",
];

function sortedByAvgDiff(report: GroupCompetitiveReport): GroupReportPlayer[] {
  return [...report.players].sort((left, right) => {
    const leftDiff = avgKillDeathDiff(left.summary);
    const rightDiff = avgKillDeathDiff(right.summary);
    return (
      (rightDiff ?? Number.NEGATIVE_INFINITY) -
      (leftDiff ?? Number.NEGATIVE_INFINITY)
    );
  });
}

function totalSummaryRows(report: GroupCompetitiveReport): string[][] {
  return sortedByAvgDiff(report).map((player) => {
    const summary = player.summary;
    return [
      player.displayName,
      String(summary.matches),
      summary.draws
        ? `${summary.wins}-${summary.losses}-${summary.draws}`
        : `${summary.wins}-${summary.losses}`,
      `${formatMetric(summary.winRate, 1)}%`,
      formatSigned(summary.killDeathDiff),
      `${summary.totalKills}/${summary.totalDeaths}/${summary.totalAssists}`,
      summary.kda.toFixed(2),
    ];
  });
}

function avgSummaryRows(report: GroupCompetitiveReport): string[][] {
  return sortedByAvgDiff(report).map((player) => {
    const summary = player.summary;
    return [
      player.displayName,
      formatAvgDiff(avgKillDeathDiff(summary)),
      `${formatMetric(summary.avgKills, 1)}/${formatMetric(summary.avgDeaths, 1)}/${formatMetric(summary.avgAssists, 1)}`,
      formatMetric(summary.avgScore, 1),
      formatMetric(summary.avgPerformanceScore, 1),
      formatMetric(summary.avgAdr, 1),
      formatMetric(summary.avgFirstKills, 1),
    ];
  });
}

const DETAIL_HEADERS = [
  "时间",
  "地图",
  "比分",
  "玩家",
  "状态",
  "英雄",
  "结果",
  "K/D/A",
  "正负值",
  "KDA",
  "战斗评分",
  "表现评分",
  "表现评级",
  "回合均伤",
  "首杀",
];

export function formatMetric(value: number, digits = 0): string {
  return new Intl.NumberFormat("zh-CN", {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  }).format(value);
}

export function formatSigned(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

export function avgKillDeathDiff(summary: GroupPlayerSummary): number | null {
  return summary.matches > 0 ? summary.killDeathDiff / summary.matches : null;
}

export function formatAvgDiff(value: number | null): string {
  if (value === null) return "—";
  const rounded = Number(value.toFixed(1));
  return rounded > 0 ? `+${formatMetric(rounded, 1)}` : formatMetric(rounded, 1);
}

function detailRow(match: GroupMatch, player: GroupMatchPlayer): string[] {
  const status = player.participated
    ? player.isOpponent
      ? "对手"
      : "参加"
    : "未参加";
  const dash = "—";
  return [
    match.playedAt,
    match.mapName,
    `${match.roundsWon}:${match.roundsLost}`,
    player.displayName,
    status,
    player.participated ? (player.agentName ?? "未知英雄") : dash,
    player.participated
      ? player.result
        ? outcomeText[player.result]
        : dash
      : dash,
    player.participated
      ? `${player.kills}/${player.deaths}/${player.assists}`
      : dash,
    player.participated ? formatSigned(player.killDeathDiff) : dash,
    player.participated ? player.kdaScore.toFixed(2) : dash,
    player.participated ? formatMetric(player.score) : dash,
    player.participated && player.performanceScore !== null
      ? formatMetric(player.performanceScore, 1)
      : dash,
    player.participated ? (player.performanceRating ?? dash) : dash,
    player.participated ? formatMetric(player.adr, 1) : dash,
    player.participated ? formatMetric(player.firstKills) : dash,
  ];
}

function detailRows(report: GroupCompetitiveReport): string[][] {
  const rows: string[][] = [];
  for (const match of report.matches) {
    for (const player of match.players) {
      rows.push(detailRow(match, player));
    }
  }
  return rows;
}

function reportSubtitle(report: GroupCompetitiveReport): string {
  const range =
    report.from === report.to
      ? report.from
      : `${report.from} ~ ${report.to}`;
  return `ShyVal 多人统计 · ${range} · 北京时间`;
}

function reportCounts(report: GroupCompetitiveReport): string[] {
  if (report.players.length <= 1) {
    return [`共 ${report.totalMatches} 局`];
  }
  return [
    `共 ${report.totalMatches} 局`,
    `全员同场 ${report.allPlayersMatches}`,
    `部分同场 ${report.partialMatches}`,
    `单人 ${report.soloMatches}`,
  ];
}

export function buildReportText(report: GroupCompetitiveReport): string {
  const lines: string[] = [];
  lines.push(reportSubtitle(report));
  lines.push(reportCounts(report).join(" · "));
  if (report.notices.length) {
    lines.push("");
    for (const notice of report.notices) {
      lines.push(`提示：${notice}`);
    }
  }

  lines.push("", "【汇总·场均】");
  lines.push(AVG_HEADERS.join(" | "));
  for (const row of avgSummaryRows(report)) {
    lines.push(row.join(" | "));
  }

  lines.push("", "【汇总·总体】");
  lines.push(TOTAL_HEADERS.join(" | "));
  for (const row of totalSummaryRows(report)) {
    lines.push(row.join(" | "));
  }

  lines.push("", "【每局明细】");
  lines.push(DETAIL_HEADERS.join(" | "));
  for (const row of detailRows(report)) {
    lines.push(row.join(" | "));
  }
  if (!report.matches.length) {
    lines.push("（这段时间没有符合条件的对局）");
  }
  return lines.join("\n");
}

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function csvLine(cells: string[]): string {
  return cells.map(csvCell).join(",");
}

export function buildReportCsv(report: GroupCompetitiveReport): string {
  const lines: string[] = [];
  lines.push(csvLine([reportSubtitle(report)]));
  lines.push(csvLine(reportCounts(report)));
  for (const notice of report.notices) {
    lines.push(csvLine([`提示：${notice}`]));
  }
  lines.push("");
  lines.push(csvLine(["汇总·场均"]));
  lines.push(csvLine(AVG_HEADERS));
  for (const row of avgSummaryRows(report)) {
    lines.push(csvLine(row));
  }
  lines.push("");
  lines.push(csvLine(["汇总·总体"]));
  lines.push(csvLine(TOTAL_HEADERS));
  for (const row of totalSummaryRows(report)) {
    lines.push(csvLine(row));
  }
  lines.push("");
  lines.push(csvLine(["每局明细"]));
  lines.push(csvLine(DETAIL_HEADERS));
  for (const row of detailRows(report)) {
    lines.push(csvLine(row));
  }
  return lines.join("\r\n");
}

export async function copyReportText(
  report: GroupCompetitiveReport,
): Promise<boolean> {
  const text = buildReportText(report);
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy copy path.
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  } catch {
    return false;
  }
}

export function downloadReportCsv(report: GroupCompetitiveReport): string {
  const filename = `shyval-group-${report.from}-${report.to}.csv`;
  const blob = new Blob([buildReportCsv(report)], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
  return filename;
}
