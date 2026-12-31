import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  WifiOff,
} from "lucide-react";
import type {
  AppStatus,
  CompetitiveOverview,
  MatchDetail as MatchDetailData,
  PlayerOption,
  SixDimComparison,
} from "../shared/types";
import {
  ApiRequestError,
  getCompetitiveOverview,
  getHealth,
  getMatchDetail,
  getPlayers,
  getSixDimComparison,
} from "./api";
import { ConnectionDialog } from "./components/ConnectionDialog";
import { GroupPage } from "./components/GroupPage";
import { Landing } from "./components/Landing";
import { MatchDetail } from "./components/MatchDetail";
import { MatchList } from "./components/MatchList";
import { Overview } from "./components/Overview";
import { PlayerSearchCombobox } from "./components/PlayerSearchCombobox";
import { WatchlistPage } from "./components/WatchlistPage";
import {
  DetailSkeleton,
  EmptyState,
  ErrorState,
  MatchListSkeleton,
} from "./components/States";

const DEFAULT_MATCH_LIMIT = 100;
const DEFAULT_MATCH_RANGE_MONTHS = 2;

function getInitialPlayer() {
  const value = new URLSearchParams(window.location.search).get("player");
  return value?.trim() || null;
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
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

function errorTitle(error: unknown, detail = false) {
  const code = errorCode(error);
  if (code === "AUTH_REQUIRED") return "需要连接掌瓦";
  if (code === "AUTH_EXPIRED") return "掌瓦登录态已过期";
  if (code === "PERMISSION_DENIED") return "无法查看该玩家战绩";
  if (code === "INVALID_REQUEST") return "查询条件无效";
  if (code === "MATCH_NOT_FOUND") return "没有找到这场比赛";
  if (code === "TARGET_NOT_FOUND") return "没有找到该玩家";
  return detail ? "单场详情加载失败" : "竞技数据加载失败";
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

function preferPlayer(current: PlayerOption, candidate: PlayerOption) {
  if (candidate.available !== current.available) {
    return candidate.available ? candidate : current;
  }
  const priority: Record<PlayerOption["source"], number> = {
    account: 3,
    local: 2,
    watchlist: 1,
  };
  return priority[candidate.source] > priority[current.source] ? candidate : current;
}

function compactPlayers(players: PlayerOption[]) {
  const byKey = new Map<string, PlayerOption>();
  for (const player of players) {
    const key = player.key.trim().toLowerCase();
    const current = byKey.get(key);
    byKey.set(key, current ? preferPlayer(current, player) : player);
  }
  return Array.from(byKey.values());
}

function AppHeader({
  activeKey,
  health,
  healthFailed,
  isBusy,
  onClear,
  onOpenConnection,
  onRefresh,
  onSearch,
  onToggleTeamCoderFilter,
  players,
  query,
  route,
  setQuery,
  teamCoderFilter,
}: {
  activeKey: string | null;
  health: AppStatus | null;
  healthFailed: boolean;
  isBusy: boolean;
  onClear: () => void;
  onOpenConnection: () => void;
  onRefresh: () => void;
  onSearch: (key: string) => void;
  onToggleTeamCoderFilter: () => void;
  players: PlayerOption[];
  query: string;
  route: "player" | "group" | "list";
  setQuery: (query: string) => void;
  teamCoderFilter: boolean;
}) {
  const status = healthFailed
    ? {
        tone: "offline",
        label: "服务离线",
        icon: <WifiOff size={14} />,
        disabled: true,
      }
    : health?.ok && health.cookieConfigured
      ? {
          tone: "online",
          label: "已连接",
          icon: <ShieldCheck size={14} />,
          disabled: false,
        }
      : health === null
        ? {
            tone: "loading",
            label: "正在连接服务",
            icon: <Loader2 className="spin" size={14} />,
            disabled: true,
          }
        : {
            tone: "connect",
            label: "连接掌瓦",
            icon: <KeyRound size={14} />,
            disabled: false,
          };

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <a className="brand" href="/" aria-label="ShyVal 搜索首页">
          <img
            alt=""
            className="brand-logo"
            src="/shyval-mark.svg"
          />
          <span className="brand-copy">
            <strong>SHYVAL</strong>
            <small>COMPETITIVE ARCHIVE</small>
          </span>
        </a>

        {route === "player" ? (
          <div className="search-stack">
            <PlayerSearchCombobox
              activeKey={activeKey}
              idPrefix="topbar-player"
              isBusy={isBusy}
              onClear={onClear}
              onSearch={onSearch}
              players={players}
              query={query}
              setQuery={setQuery}
            />
          </div>
        ) : null}

        <div className="topbar-actions">
          <a
            className="nav-link"
            href={route === "group" ? "/" : "/group"}
          >
            {route === "group" ? "单人查询" : "多人统计"}
          </a>
          {route === "player" ? (
            <button
              aria-checked={teamCoderFilter}
              aria-label="Team Coder 过滤"
              className={`team-filter-toggle${teamCoderFilter ? " is-on" : ""}`}
              onClick={onToggleTeamCoderFilter}
              role="switch"
              title="开启后仅统计同队队友中包含 Watchlist 玩家的对局"
              type="button"
            >
              <span aria-hidden="true" className="switch-track">
                <span className="switch-thumb" />
              </span>
            </button>
          ) : null}
          <button
            className={`connection-button connection-${status.tone}`}
            disabled={status.disabled}
            onClick={onOpenConnection}
            title={status.label}
            type="button"
          >
            {status.icon}
            {status.label}
          </button>
          <button
            aria-label="刷新健康状态与候选列表"
            className="refresh-button"
            disabled={isBusy}
            onClick={onRefresh}
            title="刷新状态"
            type="button"
          >
            <RefreshCw className={isBusy ? "spin" : ""} size={17} />
            <span>刷新</span>
          </button>
        </div>
      </div>
    </header>
  );
}

export default function App() {
  const route = useMemo<"player" | "group" | "list">(() => {
    const path = window.location.pathname.replace(/\/+$/, "");
    return path === "/group" ? "group" : path === "/list" ? "list" : "player";
  }, []);
  const initialPlayer = useMemo(getInitialPlayer, []);
  const [query, setQuery] = useState(initialPlayer || "");
  const [activeKey, setActiveKey] = useState<string | null>(initialPlayer);
  const [refreshTick, setRefreshTick] = useState(0);

  const [health, setHealth] = useState<AppStatus | null>(null);
  const [healthFailed, setHealthFailed] = useState(false);
  const [rawPlayers, setRawPlayers] = useState<PlayerOption[]>([]);
  const players = useMemo(() => compactPlayers(rawPlayers), [rawPlayers]);

  const [overview, setOverview] = useState<CompetitiveOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(Boolean(initialPlayer));
  const [overviewError, setOverviewError] = useState<unknown>(null);
  const [selectedBattleId, setSelectedBattleId] = useState<string | null>(null);
  const [teamCoderFilter, setTeamCoderFilter] = useState(true);

  const [comparison, setComparison] = useState<SixDimComparison | null>(null);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonError, setComparisonError] = useState<unknown>(null);
  const lastComparisonTick = useRef(-1);

  const [detail, setDetail] = useState<MatchDetailData | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<unknown>(null);

  const [connectionOpen, setConnectionOpen] = useState(false);
  const [dialogReason, setDialogReason] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setHealthFailed(false);

    getHealth(controller.signal)
      .then((response) => setHealth(response))
      .catch((error: unknown) => {
        if (isAbortError(error)) return;
        setHealth(null);
        setHealthFailed(true);
      });

    getPlayers(controller.signal)
      .then((response) => setRawPlayers(response))
      .catch((error: unknown) => {
        if (!isAbortError(error)) setRawPlayers([]);
      });

    return () => controller.abort();
  }, [refreshTick]);

  useEffect(() => {
    if (route !== "player") return;
    if (!activeKey) {
      setOverview(null);
      setOverviewError(null);
      setOverviewLoading(false);
      return;
    }

    const controller = new AbortController();
    setOverviewLoading(true);
    setOverviewError(null);
    setOverview(null);

    getCompetitiveOverview(activeKey, refreshTick > 0, controller.signal)
      .then((response) => {
        setOverview(response);
      })
      .catch((error: unknown) => {
        if (isAbortError(error)) return;
        setOverviewError(error);
        setSelectedBattleId(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setOverviewLoading(false);
      });

    return () => controller.abort();
  }, [activeKey, refreshTick, route]);

  const isLanding = activeKey === null;

  useEffect(() => {
    if (route !== "player") return;
    if (!isLanding || !teamCoderFilter) return;
    const controller = new AbortController();
    const shouldRefresh =
      lastComparisonTick.current !== -1 &&
      refreshTick !== lastComparisonTick.current;
    lastComparisonTick.current = refreshTick;
    setComparisonLoading(true);
    setComparisonError(null);

    getSixDimComparison(shouldRefresh, controller.signal)
      .then((response) => setComparison(response))
      .catch((error: unknown) => {
        if (!isAbortError(error)) setComparisonError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setComparisonLoading(false);
      });

    return () => controller.abort();
  }, [isLanding, refreshTick, teamCoderFilter, route]);

  useEffect(() => {
    if (route !== "player") return;
    if (!activeKey || !selectedBattleId) {
      setDetail(null);
      setDetailError(null);
      setDetailLoading(false);
      return;
    }

    const controller = new AbortController();
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);

    getMatchDetail(
      activeKey,
      selectedBattleId,
      refreshTick > 0,
      controller.signal,
    )
      .then((response) => setDetail(response))
      .catch((error: unknown) => {
        if (!isAbortError(error)) setDetailError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailLoading(false);
      });

    return () => controller.abort();
  }, [activeKey, refreshTick, selectedBattleId, route]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3_200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function updateUrl(playerKey: string | null) {
    const nextUrl = playerKey
      ? `${window.location.pathname}?player=${encodeURIComponent(playerKey)}`
      : window.location.pathname;
    window.history.replaceState(null, "", nextUrl);
  }

  function searchPlayer(input: string) {
    const normalized = input.trim();
    if (!normalized) return;
    const matched = players.find(
      (player) => player.key.toLowerCase() === normalized.toLowerCase(),
    );
    const nextKey = matched?.key || normalized;
    setQuery(nextKey);
    updateUrl(nextKey);

    if (nextKey === activeKey) {
      setSelectedBattleId(null);
      setDetail(null);
      setDetailError(null);
      setRefreshTick((value) => value + 1);
      return;
    }

    setSelectedBattleId(null);
    setDetail(null);
    setDetailError(null);
    setActiveKey(nextKey);
  }

  function clearSearch() {
    setQuery("");
    setActiveKey(null);
    setOverview(null);
    setOverviewError(null);
    setOverviewLoading(false);
    setSelectedBattleId(null);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(false);
    updateUrl(null);
  }

  function refreshAll() {
    setRefreshTick((value) => value + 1);
  }

  function toggleSelectedBattle(battleId: string) {
    setSelectedBattleId((current) =>
      current === battleId ? null : battleId,
    );
  }

  function toggleTeamCoderFilter() {
    setSelectedBattleId(null);
    setDetail(null);
    setDetailError(null);
    setTeamCoderFilter((value) => !value);
  }

  function openConnection(reason: string | null = null) {
    setDialogReason(reason);
    setConnectionOpen(true);
  }

  function closeConnection() {
    setConnectionOpen(false);
    setDialogReason(null);
  }

  function handleConnected() {
    setConnectionOpen(false);
    setDialogReason(null);
    setRefreshTick((value) => value + 1);
    setToast("掌瓦连接成功，已刷新状态与当前查询。");
  }

  function handleDisconnected() {
    setConnectionOpen(false);
    setDialogReason(null);
    setRefreshTick((value) => value + 1);
    setToast("已断开当前运行时连接。");
  }

  const isBusy = overviewLoading || detailLoading;
  const matchLimit =
    overview?.matchLimit ?? health?.matchLimit ?? DEFAULT_MATCH_LIMIT;
  const matchRangeMonths =
    overview?.matchRangeMonths ??
    health?.matchRangeMonths ??
    DEFAULT_MATCH_RANGE_MONTHS;
  return (
    <div className="app-shell">
      <AppHeader
        activeKey={activeKey}
        health={health}
        healthFailed={healthFailed}
        isBusy={route === "player" && isBusy}
        onClear={clearSearch}
        onOpenConnection={() => openConnection()}
        onRefresh={refreshAll}
        onSearch={searchPlayer}
        onToggleTeamCoderFilter={toggleTeamCoderFilter}
        players={players}
        query={query}
        route={route}
        setQuery={setQuery}
        teamCoderFilter={teamCoderFilter}
      />

      <main className="page">
        {route === "group" ? (
          <GroupPage
            onNotify={setToast}
            onOpenConnection={(reason = null) => openConnection(reason)}
            players={players}
            refreshTick={refreshTick}
            teamCoderFilter={teamCoderFilter}
          />
        ) : null}

        {route === "list" ? <WatchlistPage onNotify={setToast} /> : null}

        {route === "player" && activeKey === null ? (
          <>
            <Landing
              comparison={comparison}
              comparisonError={comparisonError}
              comparisonLoading={comparisonLoading}
              matchLimit={matchLimit}
              matchRangeMonths={matchRangeMonths}
              onSearch={searchPlayer}
              players={players}
              query={query}
              setQuery={setQuery}
              teamCoderFilter={teamCoderFilter}
            />
          </>
        ) : null}

        {activeKey !== null && overviewLoading ? <MatchListSkeleton /> : null}

        {activeKey !== null && !overviewLoading && overviewError ? (
          <ErrorState
            message={errorMessage(overviewError)}
            onConnect={
              isAuthError(overviewError)
                ? () => openConnection(connectionReason(overviewError))
                : undefined
            }
            onRetry={refreshAll}
            title={errorTitle(overviewError)}
          />
        ) : null}

        {activeKey !== null && !overviewLoading && overview ? (
          <>
            <Overview overview={overview} teamCoderFilter={teamCoderFilter} />

            {overview.matches.length ? (
              <section
                className={`arena-grid${selectedBattleId ? " has-detail" : " is-list-only"}`}
                aria-label="竞技对局工作区"
              >
                <MatchList
                  matches={overview.matches}
                  onSelect={toggleSelectedBattle}
                  selectedBattleId={selectedBattleId}
                  teamCoderFilter={teamCoderFilter}
                />

                {selectedBattleId ? (
                  <div className="detail-column">
                    {detailLoading ||
                    (!detailError &&
                      detail?.match.battleId !== selectedBattleId) ? (
                      <DetailSkeleton />
                    ) : null}

                    {!detailLoading && detailError ? (
                      <div className="panel detail-error-panel">
                        <ErrorState
                          message={errorMessage(detailError)}
                          onConnect={
                            isAuthError(detailError)
                              ? () =>
                                  openConnection(
                                    connectionReason(detailError),
                                  )
                              : undefined
                          }
                          onRetry={() =>
                            setRefreshTick((value) => value + 1)
                          }
                          title={errorTitle(detailError, true)}
                        />
                      </div>
                    ) : null}

                    {!detailLoading &&
                    !detailError &&
                    detail?.match.battleId === selectedBattleId ? (
                      <MatchDetail detail={detail} />
                    ) : null}
                  </div>
                ) : null}
              </section>
            ) : (
              <EmptyState matchLimit={overview.matchLimit} />
            )}
          </>
        ) : null}
      </main>

      <ConnectionDialog
        health={health}
        onClose={closeConnection}
        onConnected={handleConnected}
        onDisconnected={handleDisconnected}
        open={connectionOpen}
        reason={dialogReason}
      />

      {toast ? (
        <div className="toast" role="status">
          <ShieldCheck size={16} />
          {toast}
        </div>
      ) : null}
    </div>
  );
}
