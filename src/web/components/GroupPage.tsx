import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ClipboardCopy,
  Download,
  Loader2,
  RefreshCw,
  UsersRound,
  X,
} from "lucide-react";
import type {
  GroupCompetitiveReport,
  PlayerOption,
} from "../../shared/types";
import { ApiRequestError, getGroupCompetitiveReport } from "../api";
import { GroupSummaryTable } from "./GroupSummaryTable";
import { copyReportText, downloadReportCsv } from "./group-export";
import { ErrorState } from "./States";

interface GroupPageProps {
  players: PlayerOption[];
  refreshTick: number;
  teamCoderFilter: boolean;
  onNotify: (message: string) => void;
  onOpenConnection: (reason?: string | null) => void;
}

type RangePreset = "today" | "yesterday" | "last7" | "custom";

const CHINA_TIME_ZONE = "Asia/Shanghai";
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const rangePresetLabels: Record<RangePreset, string> = {
  today: "今天",
  yesterday: "昨天",
  last7: "近 7 天",
  custom: "自定义",
};

const sourceLabels: Record<PlayerOption["source"], string> = {
  account: "账号角色",
  local: "本地",
  watchlist: "Watchlist",
};

function sameKey(left: string, right: string) {
  return left.trim().toLocaleLowerCase("zh-CN") ===
    right.trim().toLocaleLowerCase("zh-CN");
}

function chinaDate(offsetDays = 0): string {
  const date = new Date(Date.now() + offsetDays * DAY_MS);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: CHINA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function rangeForPreset(
  preset: Exclude<RangePreset, "custom">,
): { from: string; to: string } {
  const today = chinaDate(0);
  if (preset === "today") {
    return { from: today, to: today };
  }
  if (preset === "yesterday") {
    const yesterday = chinaDate(-1);
    return { from: yesterday, to: yesterday };
  }
  return { from: chinaDate(-6), to: today };
}

function readInitialState(): {
  players: string[];
  preset: RangePreset;
  from: string;
  to: string;
} {
  const params = new URLSearchParams(window.location.search);
  const playersParam = params.get("players") ?? "";
  const seen = new Set<string>();
  const players: string[] = [];
  for (const item of playersParam.split(",")) {
    const value = item.trim();
    if (!value || seen.has(value.toLocaleLowerCase("zh-CN"))) {
      continue;
    }
    seen.add(value.toLocaleLowerCase("zh-CN"));
    players.push(value);
  }

  const today = rangeForPreset("today");
  const fromParam = params.get("from")?.trim() ?? "";
  const toParam = params.get("to")?.trim() ?? "";
  if (DATE_PATTERN.test(fromParam) && DATE_PATTERN.test(toParam)) {
    const yesterday = rangeForPreset("yesterday");
    const last7 = rangeForPreset("last7");
    if (fromParam === today.from && toParam === today.to) {
      return { players, preset: "today", from: fromParam, to: toParam };
    }
    if (fromParam === yesterday.from && toParam === yesterday.to) {
      return { players, preset: "yesterday", from: fromParam, to: toParam };
    }
    if (fromParam === last7.from && toParam === last7.to) {
      return { players, preset: "last7", from: fromParam, to: toParam };
    }
    return { players, preset: "custom", from: fromParam, to: toParam };
  }
  return { players, preset: "today", from: today.from, to: today.to };
}

function errorMessage(error: unknown) {
  if (error instanceof ApiRequestError) return error.message;
  if (error instanceof Error) return error.message;
  return "发生了未知错误，请稍后重试。";
}

function errorCode(error: unknown) {
  return error instanceof ApiRequestError ? error.code : "UNKNOWN";
}

function isAuthError(error: unknown) {
  const code = errorCode(error);
  return code === "AUTH_REQUIRED" || code === "AUTH_EXPIRED";
}

function errorTitle(error: unknown) {
  const code = errorCode(error);
  if (code === "AUTH_REQUIRED") return "需要连接掌瓦";
  if (code === "AUTH_EXPIRED") return "掌瓦登录态已过期";
  if (code === "PERMISSION_DENIED") return "无法查看玩家战绩";
  if (code === "INVALID_REQUEST") return "查询条件无效";
  return "多人统计加载失败";
}

function connectionReason(error: unknown) {
  if (errorCode(error) === "AUTH_EXPIRED") {
    return "当前掌瓦登录态已过期，请粘贴新的完整 Cookie 后重新连接。";
  }
  if (errorCode(error) === "AUTH_REQUIRED") {
    return "当前查询需要有效的掌瓦连接，请粘贴完整 Cookie 后再试。";
  }
  return errorMessage(error);
}

export function GroupPage({
  players,
  refreshTick,
  teamCoderFilter,
  onNotify,
  onOpenConnection,
}: GroupPageProps) {
  const initial = useMemo(readInitialState, []);
  const [selectedPlayers, setSelectedPlayers] = useState<string[]>(
    initial.players,
  );
  const [preset, setPreset] = useState<RangePreset>(initial.preset);
  const [customFrom, setCustomFrom] = useState(initial.from);
  const [customTo, setCustomTo] = useState(initial.to);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [addInput, setAddInput] = useState("");

  const [report, setReport] = useState<GroupCompetitiveReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [localRefreshKey, setLocalRefreshKey] = useState(0);
  const [appliedPlayers, setAppliedPlayers] = useState<string[]>(
    initial.players,
  );
  const [appliedRange, setAppliedRange] = useState({
    from: initial.from,
    to: initial.to,
  });
  const [appliedFilter, setAppliedFilter] = useState(teamCoderFilter);
  const refreshRequested = useRef(false);
  const lastRefreshTick = useRef(refreshTick);

  const range = useMemo(() => {
    if (preset === "custom") {
      return { from: customFrom.trim(), to: customTo.trim() };
    }
    return rangeForPreset(preset);
  }, [preset, customFrom, customTo]);
  const rangeFrom = range.from;
  const rangeTo = range.to;

  useEffect(() => {
    const params = new URLSearchParams();
    if (selectedPlayers.length) {
      params.set("players", selectedPlayers.join(","));
    }
    if (rangeFrom) {
      params.set("from", rangeFrom);
    }
    if (rangeTo) {
      params.set("to", rangeTo);
    }
    const query = params.toString();
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}`;
    window.history.replaceState(null, "", nextUrl);
  }, [selectedPlayers, rangeFrom, rangeTo]);

  useEffect(() => {
    const refresh =
      refreshRequested.current || refreshTick !== lastRefreshTick.current;
    refreshRequested.current = false;
    lastRefreshTick.current = refreshTick;

    if (
      !appliedPlayers.length ||
      !appliedRange.from ||
      !appliedRange.to
    ) {
      setReport(null);
      setError(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setReport(null);
    getGroupCompetitiveReport(
      appliedPlayers,
      appliedRange.from,
      appliedRange.to,
      refresh,
      appliedFilter,
      controller.signal,
    )
      .then((response) => setReport(response))
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [appliedPlayers, appliedRange, appliedFilter, refreshTick, localRefreshKey]);

  function togglePlayer(key: string) {
    setSelectedPlayers((current) =>
      current.some((item) => sameKey(item, key))
        ? current.filter((item) => !sameKey(item, key))
        : [...current, key],
    );
  }

  function removePlayer(key: string) {
    setSelectedPlayers((current) =>
      current.filter((item) => !sameKey(item, key)),
    );
  }

  function addCustomPlayer() {
    const value = addInput.trim();
    if (!value) return;
    setSelectedPlayers((current) =>
      current.some((item) => sameKey(item, value))
        ? current
        : [...current, value],
    );
    setAddInput("");
    setPickerOpen(false);
  }

  function selectPreset(next: RangePreset) {
    if (next === "custom" && preset !== "custom") {
      setCustomFrom(rangeFrom);
      setCustomTo(rangeTo);
    }
    setPreset(next);
  }

  function requestRefresh() {
    refreshRequested.current = true;
    setLocalRefreshKey((value) => value + 1);
  }

  function samePlayers(left: string[], right: string[]) {
    return (
      left.length === right.length &&
      left.every((item) => right.some((key) => sameKey(item, key)))
    );
  }

  function applyQuery() {
    if (!selectedPlayers.length || !rangeFrom || !rangeTo) return;
    if (
      samePlayers(selectedPlayers, appliedPlayers) &&
      rangeFrom === appliedRange.from &&
      rangeTo === appliedRange.to &&
      teamCoderFilter === appliedFilter
    ) {
      return;
    }
    setAppliedPlayers(selectedPlayers);
    setAppliedRange({ from: rangeFrom, to: rangeTo });
    setAppliedFilter(teamCoderFilter);
  }

  async function handleCopy() {
    if (!report) return;
    const copied = await copyReportText(report);
    onNotify(
      copied
        ? "已复制统计文本，可直接发给别人。"
        : "复制失败，请检查浏览器剪贴板权限。",
    );
  }

  function handleDownload() {
    if (!report) return;
    const filename = downloadReportCsv(report);
    onNotify(`已导出 ${filename}`);
  }

  const isSelected = (key: string) =>
    selectedPlayers.some((item) => sameKey(item, key));

  return (
    <div className="group-page">
      <section className="group-hero">
        <p className="landing-kicker">
          <span />
          GROUP COMPETITIVE REPORT
        </p>
        <h1>多人统计</h1>
        <p className="group-hero-desc">
          选择玩家与时间范围，汇总每个人的正负值、KDA
          与发挥情况，并查看每一局每名参与者的详细数据。
        </p>
      </section>

      <section className="panel group-toolbar" aria-label="统计条件">
        <div className="group-control-block">
          <span className="group-control-label">玩家</span>
          <div className="group-player-row">
            <div className="group-player-chips">
              {selectedPlayers.length ? (
                selectedPlayers.map((key) => (
                  <span className="group-player-chip" key={key}>
                    {key}
                    <button
                      aria-label={`移除 ${key}`}
                      onClick={() => removePlayer(key)}
                      type="button"
                    >
                      <X size={13} />
                    </button>
                  </span>
                ))
              ) : (
                <span className="group-player-placeholder">尚未选择玩家</span>
              )}
            </div>
            <button
              className="button button-secondary group-picker-toggle"
              onClick={() => setPickerOpen((value) => !value)}
              type="button"
            >
              <UsersRound size={15} />
              {pickerOpen ? "收起" : "添加玩家"}
            </button>
          </div>

          {pickerOpen ? (
            <div className="group-picker-panel">
              <div className="group-picker-list">
                {players.map((player) => {
                  const active = isSelected(player.key);
                  return (
                    <button
                      className={`group-picker-item${active ? " is-selected" : ""}`}
                      key={`${player.source}:${player.key}`}
                      onClick={() => togglePlayer(player.key)}
                      type="button"
                    >
                      <span className="group-picker-check">
                        {active ? <Check size={13} /> : null}
                      </span>
                      <span className="group-picker-name">
                        {player.displayName}
                      </span>
                      <small>{sourceLabels[player.source]}</small>
                    </button>
                  );
                })}
              </div>
              <div className="group-picker-add">
                <input
                  aria-label="添加游戏 ID"
                  onChange={(event) => setAddInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addCustomPlayer();
                    }
                  }}
                  placeholder="输入完整游戏 ID（名称#编号）或 JA- UUID"
                  value={addInput}
                />
                <button
                  className="button button-secondary"
                  onClick={addCustomPlayer}
                  type="button"
                >
                  添加
                </button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="group-control-block">
          <span className="group-control-label">时间</span>
          <div className="group-range-row">
            <div
              aria-label="时间范围"
              className="group-range-presets"
              role="group"
            >
              {(
                ["today", "yesterday", "last7", "custom"] as const
              ).map((value) => (
                <button
                  className={`group-range-button${preset === value ? " is-active" : ""}`}
                  key={value}
                  onClick={() => selectPreset(value)}
                  type="button"
                >
                  {rangePresetLabels[value]}
                </button>
              ))}
            </div>
            {preset === "custom" ? (
              <div className="group-custom-range">
                <input
                  aria-label="开始日期"
                  onChange={(event) => setCustomFrom(event.target.value)}
                  type="date"
                  value={customFrom}
                />
                <span>至</span>
                <input
                  aria-label="结束日期"
                  onChange={(event) => setCustomTo(event.target.value)}
                  type="date"
                  value={customTo}
                />
              </div>
            ) : (
              <span className="group-range-note">
                {rangeFrom === rangeTo
                  ? rangeFrom
                  : `${rangeFrom} ~ ${rangeTo}`}
                （北京时间）
              </span>
            )}
            <button
              className="button button-primary group-query-button"
              disabled={
                loading ||
                !selectedPlayers.length ||
                (samePlayers(selectedPlayers, appliedPlayers) &&
                  rangeFrom === appliedRange.from &&
                  rangeTo === appliedRange.to &&
                  teamCoderFilter === appliedFilter)
              }
              onClick={applyQuery}
              type="button"
            >
              查询
            </button>
          </div>
        </div>
      </section>

      <div className="group-action-row">
        <button
          className="button button-secondary"
          disabled={loading || !appliedPlayers.length}
          onClick={requestRefresh}
          type="button"
        >
          <RefreshCw className={loading ? "spin" : ""} size={15} />
          重新获取
        </button>
        <button
          className="button button-secondary"
          disabled={!report}
          onClick={handleCopy}
          type="button"
        >
          <ClipboardCopy size={15} />
          复制文本
        </button>
        <button
          className="button button-secondary"
          disabled={!report}
          onClick={handleDownload}
          type="button"
        >
          <Download size={15} />
          下载 CSV
        </button>
        {loading ? (
          <span className="group-loading-note" role="status">
            <Loader2 className="spin" size={14} />
            正在汇总对局数据
          </span>
        ) : null}
      </div>

      {!appliedPlayers.length ? (
        <div className="panel group-hint">
          <h2>选择玩家开始统计</h2>
          <p>
            在“添加玩家”中勾选 Watchlist 玩家或输入完整游戏 ID，选好后点击“查询”开始统计。
          </p>
        </div>
      ) : null}

      {appliedPlayers.length && error && !loading ? (
        <ErrorState
          message={errorMessage(error)}
          onConnect={
            isAuthError(error)
              ? () => onOpenConnection(connectionReason(error))
              : undefined
          }
          onRetry={requestRefresh}
          title={errorTitle(error)}
        />
      ) : null}

      {appliedPlayers.length && loading && !report ? (
        <div className="panel group-loading-card" role="status">
          <Loader2 className="spin" size={20} />
          <span>正在读取所选玩家的战绩并汇总，请稍候…</span>
        </div>
      ) : null}

      {report && !error ? (
        <>
          <section
            aria-label="统计概览"
            className="panel group-overview-strip"
          >
            <div className="group-overview-row">
              <div className="group-overview-counts">
                <span>
                  共 <strong>{report.totalMatches}</strong> 局
                </span>
                {report.players.length > 1 ? (
                  <>
                    <span>
                      全员同场 <strong>{report.allPlayersMatches}</strong>
                    </span>
                    <span>
                      部分同场 <strong>{report.partialMatches}</strong>
                    </span>
                    <span>
                      单人 <strong>{report.soloMatches}</strong>
                    </span>
                  </>
                ) : null}
              </div>
              <span className="group-overview-range">
                {report.from === report.to
                  ? report.from
                  : `${report.from} ~ ${report.to}`}
                （北京时间）
              </span>
            </div>
            {report.notices.length ? (
              <ul className="group-notices">
                {report.notices.map((notice) => (
                  <li key={notice}>{notice}</li>
                ))}
              </ul>
            ) : null}
          </section>

          {report.totalMatches > 0 ? (
            <>
              <GroupSummaryTable players={report.players} />
            </>
          ) : (
            <div className="panel group-hint">
              <h2>没有符合条件的对局</h2>
              <p>
                所选玩家在 {report.from} ~ {report.to}{" "}
                内没有竞技模式记录，或战绩已超出当前可查询范围（近{" "}
                {report.matchRangeMonths} 个月、最多 {report.matchLimit}{" "}
                场）。
              </p>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
