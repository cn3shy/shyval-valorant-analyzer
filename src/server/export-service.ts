import ExcelJS from "exceljs";
import type { Cell, Row, Worksheet } from "exceljs";
import type {
  CompetitiveOverview,
  CompetitiveSummary,
  MatchDetail,
  MatchListItem,
  RoundStats,
} from "../shared/types";
import { AppError } from "./errors";
import { config, type AppConfig } from "./config";
import { calculateMatchAggregates } from "./normalize";
import {
  playerService,
  type ExportTarget,
  type PlayerService,
} from "./player-service";

export const XLSX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export interface CompetitiveExportOptions {
  all: boolean;
  player: string | null;
  detail: boolean;
  teamCoder: boolean;
}

export interface ExportArtifact {
  filename: string;
  contentDisposition: string;
  buffer: Uint8Array;
}

interface DetailOutcome {
  detail: MatchDetail | null;
  error: string | null;
}

interface PlayerExportData {
  target: ExportTarget;
  overview: CompetitiveOverview | null;
  details: DetailOutcome[];
  matches: MatchListItem[];
  summary: CompetitiveSummary | null;
  watchlistTeammates: Map<string, string[]>;
  teamCoderFiltered: boolean;
  filteredOutCount: number;
  error: string | null;
}

interface StatusRow {
  player: string;
  status: "成功" | "部分成功" | "失败";
  matchCount: number;
  detailSuccess: number;
  detailFailed: number;
  stage: string;
  matchReference: string;
  message: string;
  exportedAt: string;
}

const PALETTE = {
  red: "FFE5484D",
  redDark: "FFC93C43",
  ink: "FF20242D",
  muted: "FF667085",
  border: "FFDCE1E8",
  white: "FFFFFFFF",
  alternate: "FFF7F8FA",
  win: "FF16805D",
  loss: "FFC73E45",
  draw: "FFB7791F",
  warning: "FFB26A00",
  success: "FF16805D",
  failure: "FFC73E45",
} as const;

const HEADER_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: PALETTE.red },
};

const ALTERNATE_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: PALETTE.alternate },
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: PALETTE.border } },
  left: { style: "thin", color: { argb: PALETTE.border } },
  bottom: { style: "thin", color: { argb: PALETTE.border } },
  right: { style: "thin", color: { argb: PALETTE.border } },
};

function safeMessage(error: unknown, fallback: string): string {
  const raw =
    error instanceof AppError
      ? error.message
      : error instanceof Error && error.message
        ? error.message
        : fallback;
  const sanitized = raw
    .replace(/\bJA-[0-9a-f-]{12,}\b/gi, "[已隐藏用户标识]")
    .replace(/\bv3_[A-Za-z0-9_-]+=*\b/g, "[已隐藏场景标识]")
    .replace(
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
      "[已隐藏标识]",
    )
    .replace(/\s+/g, " ")
    .trim();
  return (sanitized || fallback).slice(0, 240);
}

function percentNumber(value: string | null): number | string | null {
  if (!value) {
    return null;
  }
  const parsed = Number.parseFloat(value.replace(/[%％]/g, ""));
  return Number.isFinite(parsed) ? parsed / 100 : value;
}

function formatDate(value: string | number | Date | null | undefined): string {
  if (!value) {
    return "";
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

function fileTimestamp(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}${values.month}${values.day}-${values.hour}${values.minute}${values.second}`;
}

function safeFilenamePart(value: string): string {
  if (
    /^JA-[0-9a-f-]{12,}$/i.test(value) ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  ) {
    return "玩家";
  }
  return (
    value
      .replace(/[\\/:*?"<>|]/g, "_")
      .replace(/\s+/g, "_")
      .slice(0, 48) || "player"
  );
}

function exportPlayerLabel(
  overview: CompetitiveOverview | null,
  target: ExportTarget,
): string {
  const candidate = overview?.player.displayName || target.displayName || target.key;
  if (
    /^JA-[0-9a-f-]{12,}$/i.test(candidate) ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(candidate)
  ) {
    return overview?.player.accountName || "掌瓦玩家";
  }
  return candidate;
}

function encodeRfc5987(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function streakLabel(summary: CompetitiveSummary): string {
  const { outcome, count } = summary.currentStreak;
  if (!outcome || count <= 0) {
    return "无";
  }
  const label = outcome === "win" ? "连胜" : outcome === "loss" ? "连败" : "连续平局";
  return `${label} ${count} 场`;
}

function roundSideLabel(side: RoundStats | null): string {
  return side ? `${side.kills}/${side.deaths}/${side.assists}` : "";
}

function roundSideDamage(side: RoundStats | null): number | null {
  return side ? side.damage : null;
}

function listValue(value: string[]): string {
  return value.length ? value.join("、") : "";
}

function createSheet(
  workbook: ExcelJS.Workbook,
  name: string,
  columns: Array<{ header: string; key: string; width: number }>,
): Worksheet {
  const sheet = workbook.addWorksheet(name, {
    views: [{ state: "frozen", ySplit: 1, activeCell: "A2" }],
    properties: { defaultRowHeight: 21 },
  });
  sheet.columns = columns;
  sheet.getRow(1).height = 28;
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: columns.length },
  };
  return sheet;
}

function styleSheet(
  sheet: Worksheet,
  options: {
    wrapColumns?: number[];
    rowHeight?: number;
  } = {},
): void {
  const wrapColumns = new Set(options.wrapColumns ?? []);
  const header = sheet.getRow(1);
  header.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = {
      name: "Microsoft YaHei",
      size: 11,
      bold: true,
      color: { argb: PALETTE.white },
    };
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = THIN_BORDER;
  });

  for (let rowIndex = 2; rowIndex <= sheet.rowCount; rowIndex += 1) {
    const row = sheet.getRow(rowIndex);
    row.height = options.rowHeight ?? 21;
    row.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
      cell.border = THIN_BORDER;
      if (rowIndex % 2 === 1) {
        cell.fill = ALTERNATE_FILL;
      }
      const existingColor = cell.font?.color?.argb;
      const customColor =
        existingColor &&
        (
          [
            PALETTE.win,
            PALETTE.loss,
            PALETTE.draw,
            PALETTE.warning,
            PALETTE.success,
            PALETTE.failure,
          ] as string[]
        ).includes(existingColor)
          ? cell.font.color
          : undefined;
      cell.font = {
        name: "Microsoft YaHei",
        size: 10,
        bold: Boolean(cell.font?.bold),
        color: customColor ?? { argb: PALETTE.ink },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal: "left",
        wrapText: wrapColumns.has(columnNumber),
      };
    });
  }

  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, sheet.rowCount), column: sheet.columnCount },
  };
  sheet.views = [{ state: "frozen", ySplit: 1, activeCell: "A2" }];
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const runners = Array.from(
    { length: Math.min(Math.max(concurrency, 1), Math.max(items.length, 1)) },
    async () => {
      while (nextIndex < items.length) {
        const currentIndex = nextIndex;
        nextIndex += 1;
        results[currentIndex] = await worker(items[currentIndex], currentIndex);
      }
    },
  );
  await Promise.all(runners);
  return results;
}

export class ExportService {
  private readonly players: PlayerService;
  private readonly cfg: AppConfig;

  constructor(players: PlayerService = playerService, cfg: AppConfig = config) {
    this.players = players;
    this.cfg = cfg;
  }

  private async loadDetails(
    playerKey: string,
    matches: MatchListItem[],
    includeDetails: boolean,
    includeAll: boolean,
  ): Promise<DetailOutcome[]> {
    if (!includeDetails) {
      return matches.map(() => ({ detail: null, error: null }));
    }

    return mapWithConcurrency(matches, 3, async (match) => {
      try {
        return {
          detail: await this.players.getMatchDetail(
            playerKey,
            match.battleId,
            false,
            includeAll,
          ),
          error: null,
        };
      } catch (error) {
        if (
          error instanceof AppError &&
          (error.code === "AUTH_EXPIRED" || error.code === "SESSION_CHANGED")
        ) {
          throw error;
        }
        return {
          detail: null,
          error: safeMessage(error, "单场详情获取失败"),
        };
      }
    });
  }

  private async loadSinglePlayer(
    target: ExportTarget,
    options: CompetitiveExportOptions,
  ): Promise<PlayerExportData> {
    const overview = await this.players.getCompetitiveOverviewForExport(
      target.key,
      false,
    );
    let matches = overview.matches;
    let details: DetailOutcome[] = [];
    const watchlistTeammates = new Map<string, string[]>();

    if (options.detail) {
      details = await this.loadDetails(target.key, overview.matches, true, true);
      overview.matches.forEach((match, index) => {
        const names = details[index]?.detail?.watchlistTeammates ?? [];
        if (names.length) {
          watchlistTeammates.set(match.battleId, names);
        }
      });
    } else if (options.teamCoder) {
      const flags = await this.players.getMatchTeamCoderTeammates(
        target.key,
        overview.matches.map((match) => match.battleId),
        true,
      );
      for (const [battleId, names] of flags) {
        if (names.length) {
          watchlistTeammates.set(battleId, names);
        }
      }
    }

    let filteredOutCount = 0;
    if (options.teamCoder) {
      const keptMatches: MatchListItem[] = [];
      const keptDetails: DetailOutcome[] = [];
      matches.forEach((match, index) => {
        if ((watchlistTeammates.get(match.battleId) ?? []).length > 0) {
          keptMatches.push(match);
          if (options.detail) {
            keptDetails.push(details[index]);
          }
        }
      });
      filteredOutCount = matches.length - keptMatches.length;
      matches = keptMatches;
      details = options.detail
        ? keptDetails
        : matches.map(() => ({ detail: null, error: null }));
    } else if (!options.detail) {
      details = matches.map(() => ({ detail: null, error: null }));
    }

    const summary = options.teamCoder
      ? calculateMatchAggregates(matches).summary
      : overview.summary;

    return {
      target: {
        ...target,
        displayName: overview.player.displayName,
        available: true,
      },
      overview,
      details,
      matches,
      summary,
      watchlistTeammates,
      teamCoderFiltered: options.teamCoder,
      filteredOutCount,
      error: null,
    };
  }

  private async collectExportData(
    options: CompetitiveExportOptions,
  ): Promise<PlayerExportData[]> {
    if (!options.all) {
      if (!options.player) {
        throw new AppError("INVALID_REQUEST", "请指定要导出的玩家。");
      }
      const target: ExportTarget = {
        key: options.player,
        displayName: options.player,
        available: true,
        source: "local",
        reason: null,
      };
      return [await this.loadSinglePlayer(target, options)];
    }

    const targets = await this.players.getExportTargets();
    const results: PlayerExportData[] = [];

    for (const target of targets) {
      if (!target.available) {
        results.push({
          target,
          overview: null,
          details: [],
          matches: [],
          summary: null,
          watchlistTeammates: new Map(),
          teamCoderFiltered: options.teamCoder,
          filteredOutCount: 0,
          error: target.reason ?? "当前无法解析该玩家",
        });
        continue;
      }

      try {
        results.push(await this.loadSinglePlayer(target, options));
      } catch (error) {
        results.push({
          target,
          overview: null,
          details: [],
          matches: [],
          summary: null,
          watchlistTeammates: new Map(),
          teamCoderFiltered: options.teamCoder,
          filteredOutCount: 0,
          error: safeMessage(error, "玩家战绩获取失败"),
        });
      }
    }

    return results;
  }

  private buildStatusRows(
    playerData: PlayerExportData[],
    includeDetails: boolean,
    exportedAt: string,
  ): StatusRow[] {
    const rows: StatusRow[] = [];
    for (const entry of playerData) {
      const playerRows: StatusRow[] = [];
      const playerLabel = exportPlayerLabel(entry.overview, entry.target);
      if (!entry.overview) {
        rows.push({
          player: playerLabel,
          status: "失败",
          matchCount: 0,
          detailSuccess: 0,
          detailFailed: 0,
          stage: "玩家汇总",
          matchReference: "",
          message: entry.error ?? "玩家战绩获取失败",
          exportedAt,
        });
        continue;
      }

      let detailSuccess = 0;
      let detailFailed = 0;
      if (includeDetails) {
        entry.details.forEach((outcome, index) => {
          if (outcome.detail) {
            detailSuccess += 1;
            return;
          }
          detailFailed += 1;
          const failedMatch = entry.matches[index];
          playerRows.push({
            player: playerLabel,
            status: "失败",
            matchCount: entry.matches.length,
            detailSuccess: 0,
            detailFailed: 0,
            stage: "单场详情",
            matchReference: failedMatch
              ? `第 ${index + 1} 场 · ${failedMatch.playedAt} · ${failedMatch.agentName}`
              : `第 ${index + 1} 场`,
            message: outcome.error ?? "单场详情获取失败",
            exportedAt,
          });
        });
      }

      const baseMessage =
        detailFailed > 0
          ? `${detailFailed} 场详情补充失败，基础战绩已保留`
          : includeDetails
            ? "基础战绩及单场详情已完成"
            : "快速导出已完成";
      const filterNote = entry.teamCoderFiltered
        ? `；Team Coder 过滤剔除 ${entry.filteredOutCount} 场`
        : "";

      playerRows.unshift({
        player: playerLabel,
        status: detailFailed > 0 ? "部分成功" : "成功",
        matchCount: entry.matches.length,
        detailSuccess,
        detailFailed,
        stage: "玩家汇总",
        matchReference: "",
        message: `${baseMessage}${filterNote}`,
        exportedAt,
      });
      rows.push(...playerRows);
    }
    return rows;
  }

  private populateSummarySheet(
    sheet: Worksheet,
    playerData: PlayerExportData[],
  ): void {
    for (const entry of playerData) {
      if (!entry.overview) {
        continue;
      }
      const { overview } = entry;
      const summary = entry.summary ?? overview.summary;
      const baseRange = overview.truncated
        ? `达到上游安全上限 ${overview.availableMatchCount} 场（仍有更早记录）`
        : `近${this.cfg.matchRangeMonths}个月全部 ${overview.availableMatchCount} 场竞技记录`;
      const rangeText = entry.teamCoderFiltered
        ? `${baseRange} · Team Coder 过滤后有效 ${summary.matches} 场（剔除 ${entry.filteredOutCount} 场）`
        : baseRange;
      const row = sheet.addRow([
        exportPlayerLabel(overview, entry.target),
        rangeText,
        summary.matches,
        summary.wins,
        summary.losses,
        summary.draws,
        summary.winRate / 100,
        summary.totalKills,
        summary.totalDeaths,
        summary.totalAssists,
        summary.avgKills,
        summary.avgDeaths,
        summary.avgAssists,
        summary.kda,
        summary.avgScore,
        summary.avgPerformanceScore,
        summary.bestAgent
          ? `${summary.bestAgent.name}（${summary.bestAgent.count} 场）`
          : "",
        summary.bestMap
          ? `${summary.bestMap.name}（${summary.bestMap.count} 场）`
          : "",
        streakLabel(summary),
        overview.truncated ? "是（达到安全上限，仍有更早记录）" : "否",
        formatDate(overview.fetchedAt),
      ]);

      row.getCell(7).numFmt = "0.0%";
      row.getCell(11).numFmt = "0.0";
      row.getCell(12).numFmt = "0.0";
      row.getCell(13).numFmt = "0.0";
      row.getCell(14).numFmt = "0.00";
      row.getCell(15).numFmt = "0.0";
      row.getCell(16).numFmt = "0.0";
    }
  }

  private populateDetailSheet(
    sheet: Worksheet,
    playerData: PlayerExportData[],
    includeDetails: boolean,
  ): void {
    for (const entry of playerData) {
      if (!entry.overview) {
        continue;
      }
      entry.matches.forEach((match, index) => {
        const outcome = entry.details[index];
        const detail = outcome?.detail ?? null;
        const detailStatus =
          outcome?.detail != null
            ? "已补充"
            : outcome?.error
              ? `获取失败：${outcome.error}`
              : includeDetails
                ? "未补充"
                : "未请求";
        const row = sheet.addRow([
          exportPlayerLabel(entry.overview, entry.target),
          index + 1,
          match.playedAt,
          match.resultTitle,
          match.mapName,
          match.agentName,
          match.kda,
          match.kills,
          match.deaths,
          match.assists,
          match.kdaScore,
          match.score,
          match.performanceScore,
          match.performanceRating,
          `${match.roundWon}-${match.roundLost}`,
          match.rankPointChange,
          listValue(match.achievements),
          detail?.adr ?? null,
          percentNumber(detail?.kast ?? null),
          percentNumber(detail?.headshotKillRate ?? null),
          detail?.totalDamage ?? null,
          detail?.economy ?? null,
          detail?.firstKills ?? null,
          detail?.plants ?? null,
          detail?.defuses ?? null,
          detail?.clutches ?? null,
          detail?.aces ?? null,
          detail?.teamAces ?? null,
          detail?.flawless ?? null,
          detail?.thrifties ?? null,
          percentNumber(detail?.headshotRate ?? null),
          percentNumber(detail?.bodyShotRate ?? null),
          percentNumber(detail?.legShotRate ?? null),
          roundSideLabel(detail?.attack ?? null),
          roundSideDamage(detail?.attack ?? null),
          roundSideLabel(detail?.defense ?? null),
          roundSideDamage(detail?.defense ?? null),
          detailStatus,
          listValue(entry.watchlistTeammates.get(match.battleId) ?? []),
        ]);

        const resultCell = row.getCell(4);
        resultCell.font = {
          name: "Microsoft YaHei",
          size: 10,
          bold: true,
          color: {
            argb:
              match.outcome === "win"
                ? PALETTE.win
                : match.outcome === "loss"
                  ? PALETTE.loss
                  : PALETTE.draw,
          },
        };
        row.getCell(11).numFmt = "0.00";
        row.getCell(12).numFmt = "0";
        row.getCell(13).numFmt = "0";
        row.getCell(18).numFmt = "0";
        row.getCell(21).numFmt = "#,##0";
        row.getCell(22).numFmt = "0";
        for (const column of [19, 20, 31, 32, 33]) {
          row.getCell(column).numFmt = "0.0%";
        }
        row.getCell(35).numFmt = "#,##0";
        row.getCell(37).numFmt = "#,##0";
      });
    }
  }

  private populateStatusSheet(sheet: Worksheet, rows: StatusRow[]): void {
    for (const statusRow of rows) {
      const row = sheet.addRow([
        statusRow.player,
        statusRow.status,
        statusRow.matchCount,
        statusRow.detailSuccess,
        statusRow.detailFailed,
        statusRow.stage,
        statusRow.matchReference,
        statusRow.message,
        statusRow.exportedAt,
      ]);
      const statusCell = row.getCell(2);
      statusCell.font = {
        name: "Microsoft YaHei",
        size: 10,
        bold: true,
        color: {
          argb:
            statusRow.status === "成功"
              ? PALETTE.success
              : statusRow.status === "部分成功"
                ? PALETTE.warning
                : PALETTE.failure,
        },
      };
    }
  }

  private populateReadmeSheet(sheet: Worksheet): void {
    const notes: Array<[string, string]> = [
      [
        "数据范围",
        `页面展示近${this.cfg.matchRangeMonths}个月内最新 ${this.cfg.matchLimit} 场竞技记录；Excel 默认导出近${this.cfg.matchRangeMonths}个月内全部竞技记录（默认开启 Team Coder 过滤，剔除不含 Watchlist 队友的对局）。若达到上游安全上限，会在竞技汇总和导出状态中明确标记截断。`,
      ],
      [
        "Team Coder 过滤",
        "默认开启（teamCoder=1）。仅保留目标玩家同队队友中至少包含 1 名 watchlist 玩家（不含目标玩家本人）的对局，其余对局不参与汇总与明细；teamCoder=0 时导出全部对局。快速导出（detail=0）开启过滤时会额外查询每场记分板判断队友。",
      ],
      ["快速导出", "detail=0，仅使用战绩列表数据，不额外请求单场详情。"],
      [
        "深度导出",
        "detail=1 为默认模式，以并发 3 补充全部导出对局的个人参数；单场失败会保留基础行并写入导出状态。",
      ],
      ["KDA", "对局明细中的 KDA 为上游展示的 击败/阵亡/助攻；KDA 比率为 (击败 + 助攻) / 阵亡。"],
      ["战斗评分", "对应上游 score 字段，用于表示该场战斗评分；不同模式可能存在口径差异。"],
      ["ADR / 回合均伤", "优先取玩家逐回合统计中的“回合均伤”；总伤害对应逐回合伤害合计。"],
      ["KAST", "回合中取得击杀、助攻、存活或完成补枪的回合占比。"],
      ["精准击败率", "对应上游“精准击败率”字段；命中率则按头部、身体、腿部命中数计算。"],
      ["经济值", "对应上游记分板人均回合经济指标 economy，不等同于团队总经济。"],
      ["颜色", "胜利使用绿色、失败使用红色、平局使用橙色；状态列同样以颜色区分结果。"],
      ["隐私", "导出文件不包含 Cookie、登录令牌、掌瓦 UUID、战绩场景令牌或内部角色 ID。"],
      ["稳定性", "数据来自掌上无畏契约 App 的非公开接口，上游字段、权限或登录时效发生变化时可能影响导出。"],
    ];
    for (const [field, description] of notes) {
      const row = sheet.addRow([field, description]);
      row.getCell(1).font = {
        name: "Microsoft YaHei",
        size: 10,
        bold: true,
        color: { argb: PALETTE.ink },
      };
    }
  }

  private buildFilename(options: CompetitiveExportOptions): {
    filename: string;
    contentDisposition: string;
  } {
    const stamp = fileTimestamp();
    if (options.all) {
      const filename = `ShyVal-竞技战绩-全部-${stamp}.xlsx`;
      const fallback = `ShyVal-competitive-all-${stamp}.xlsx`;
      return {
        filename,
        contentDisposition: `attachment; filename="${fallback}"; filename*=UTF-8''${encodeRfc5987(filename)}`,
      };
    }

    const safePlayer = safeFilenamePart(options.player ?? "player");
    const filename = `ShyVal-${safePlayer}-竞技战绩-${stamp}.xlsx`;
    const fallback = `ShyVal-competitive-${stamp}.xlsx`;
    return {
      filename,
      contentDisposition: `attachment; filename="${fallback}"; filename*=UTF-8''${encodeRfc5987(filename)}`,
    };
  }

  async exportCompetitive(
    options: CompetitiveExportOptions,
  ): Promise<ExportArtifact> {
    const playerData = await this.collectExportData(options);
    const exportedAt = formatDate(new Date());
    const statusRows = this.buildStatusRows(
      playerData,
      options.detail,
      exportedAt,
    );

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "ShyVal";
    workbook.lastModifiedBy = "ShyVal";
    workbook.created = new Date();
    workbook.modified = new Date();
    workbook.title = "无畏契约竞技战绩导出";
    workbook.subject = "掌上无畏契约个人竞技数据";

    const summarySheet = createSheet(workbook, "竞技汇总", [
      { header: "玩家", key: "player", width: 24 },
      { header: "数据范围", key: "range", width: 36 },
      { header: "对局数", key: "matches", width: 10 },
      { header: "胜", key: "wins", width: 8 },
      { header: "负", key: "losses", width: 8 },
      { header: "平", key: "draws", width: 8 },
      { header: "胜率", key: "winRate", width: 11 },
      { header: "总击败", key: "kills", width: 10 },
      { header: "总阵亡", key: "deaths", width: 10 },
      { header: "总助攻", key: "assists", width: 10 },
      { header: "场均击败", key: "avgKills", width: 12 },
      { header: "场均阵亡", key: "avgDeaths", width: 12 },
      { header: "场均助攻", key: "avgAssists", width: 12 },
      { header: "KDA", key: "kda", width: 10 },
      { header: "场均战斗评分", key: "avgScore", width: 14 },
      { header: "场均表现评分", key: "avgPerformance", width: 14 },
      { header: "常用英雄", key: "bestAgent", width: 24 },
      { header: "常用地图", key: "bestMap", width: 24 },
      { header: "当前连胜/连败", key: "streak", width: 18 },
      { header: "是否截取", key: "truncated", width: 24 },
      { header: "数据取得时间", key: "fetchedAt", width: 22 },
    ]);
    this.populateSummarySheet(summarySheet, playerData);
    styleSheet(summarySheet, { wrapColumns: [17, 18], rowHeight: 23 });

    const detailSheet = createSheet(workbook, "对局明细", [
      { header: "玩家", key: "player", width: 22 },
      { header: "序号", key: "index", width: 8 },
      { header: "时间", key: "time", width: 16 },
      { header: "结果", key: "result", width: 10 },
      { header: "地图", key: "map", width: 16 },
      { header: "英雄", key: "agent", width: 12 },
      { header: "KDA", key: "kda", width: 14 },
      { header: "击败", key: "kills", width: 9 },
      { header: "阵亡", key: "deaths", width: 9 },
      { header: "助攻", key: "assists", width: 9 },
      { header: "KDA比率", key: "kdaScore", width: 12 },
      { header: "战斗评分", key: "score", width: 12 },
      { header: "表现评分", key: "performanceScore", width: 12 },
      { header: "表现评级", key: "performanceRating", width: 12 },
      { header: "回合比分", key: "rounds", width: 12 },
      { header: "段位分变化", key: "rankChange", width: 14 },
      { header: "成就", key: "achievements", width: 24 },
      { header: "ADR/回合均伤", key: "adr", width: 15 },
      { header: "KAST", key: "kast", width: 11 },
      { header: "精准击败率", key: "headshotKillRate", width: 14 },
      { header: "总伤害", key: "totalDamage", width: 12 },
      { header: "经济值", key: "economy", width: 10 },
      { header: "首杀", key: "firstKills", width: 9 },
      { header: "下包", key: "plants", width: 9 },
      { header: "拆包", key: "defuses", width: 9 },
      { header: "残局", key: "clutches", width: 9 },
      { header: "Ace", key: "aces", width: 8 },
      { header: "团队Ace", key: "teamAces", width: 10 },
      { header: "完美团灭", key: "flawless", width: 11 },
      { header: "高效火力", key: "thrifties", width: 11 },
      { header: "头部命中率", key: "headshotRate", width: 13 },
      { header: "身体命中率", key: "bodyShotRate", width: 13 },
      { header: "腿部命中率", key: "legShotRate", width: 13 },
      { header: "进攻回合KDA", key: "attackKda", width: 15 },
      { header: "进攻回合伤害", key: "attackDamage", width: 15 },
      { header: "防守回合KDA", key: "defenseKda", width: 15 },
      { header: "防守回合伤害", key: "defenseDamage", width: 15 },
      { header: "详情补充", key: "detailStatus", width: 34 },
      { header: "Watchlist队友", key: "watchlistTeammates", width: 26 },
    ]);
    this.populateDetailSheet(detailSheet, playerData, options.detail);
    styleSheet(detailSheet, {
      wrapColumns: [17, 38, 39],
      rowHeight: 23,
    });

    const statusSheet = createSheet(workbook, "导出状态", [
      { header: "玩家", key: "player", width: 24 },
      { header: "状态", key: "status", width: 12 },
      { header: "对局数", key: "matches", width: 10 },
      { header: "详情成功", key: "detailSuccess", width: 12 },
      { header: "详情失败", key: "detailFailed", width: 12 },
      { header: "阶段", key: "stage", width: 14 },
      { header: "对局定位", key: "matchReference", width: 40 },
      { header: "说明", key: "message", width: 58 },
      { header: "导出时间", key: "exportedAt", width: 22 },
    ]);
    this.populateStatusSheet(statusSheet, statusRows);
    styleSheet(statusSheet, { wrapColumns: [8], rowHeight: 23 });

    const readmeSheet = createSheet(workbook, "字段说明", [
      { header: "字段", key: "field", width: 26 },
      { header: "说明", key: "description", width: 110 },
    ]);
    this.populateReadmeSheet(readmeSheet);
    styleSheet(readmeSheet, { wrapColumns: [2], rowHeight: 30 });

    const output = await workbook.xlsx.writeBuffer();
    const buffer =
      output instanceof Uint8Array
        ? output
        : new Uint8Array(output as ArrayBuffer);
    const { filename, contentDisposition } = this.buildFilename(options);

    return {
      filename,
      contentDisposition,
      buffer,
    };
  }
}

export const exportService = new ExportService();
