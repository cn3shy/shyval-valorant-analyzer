import type {
  ApiErrorPayload,
  AppStatus,
  CompetitiveOverview,
  ConnectSessionPayload,
  GroupCompetitiveReport,
  MatchDetail,
  PlayerOption,
  SixDimComparison,
  WatchlistMutationResult,
  WatchlistStatus,
} from "../shared/types";

export class ApiRequestError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = "ApiRequestError";
    this.code = code;
    this.status = status;
  }
}

async function parseErrorPayload(response: Response) {
  const text = await response.text().catch(() => "");
  if (!text) return null;

  try {
    return JSON.parse(text) as ApiErrorPayload;
  } catch {
    return null;
  }
}

async function fetchWithNetworkError(
  url: string,
  init: RequestInit,
): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new ApiRequestError(
      "无法连接到本地 ShyVal 服务，请确认服务已经启动。",
      "NETWORK_ERROR",
      0,
    );
  }
}

async function requestJson<T>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetchWithNetworkError(url, { ...init, headers });
  let payload: unknown = null;

  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const apiError = payload as ApiErrorPayload | null;
    throw new ApiRequestError(
      apiError?.error?.message || `请求失败（HTTP ${response.status}）`,
      apiError?.error?.code || "REQUEST_FAILED",
      response.status,
    );
  }

  return payload as T;
}

export function getHealth(signal?: AbortSignal): Promise<AppStatus> {
  return requestJson<AppStatus>("/api/health", { signal });
}

export function getPlayers(signal?: AbortSignal): Promise<PlayerOption[]> {
  return requestJson<PlayerOption[]>("/api/players", { signal });
}

export function getWatchlist(signal?: AbortSignal): Promise<WatchlistStatus> {
  return requestJson<WatchlistStatus>("/api/watchlist", { signal });
}

export function addWatchlistEntry(
  key: string,
): Promise<WatchlistMutationResult> {
  return requestJson<WatchlistMutationResult>("/api/watchlist", {
    method: "POST",
    body: JSON.stringify({ key }),
  });
}

export function removeWatchlistEntry(
  key: string,
): Promise<WatchlistMutationResult> {
  return requestJson<WatchlistMutationResult>("/api/watchlist", {
    method: "DELETE",
    body: JSON.stringify({ key }),
  });
}

export function connectSession(cookie: string): Promise<AppStatus> {
  const payload: ConnectSessionPayload = { cookie };
  return requestJson<AppStatus>("/api/session", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function disconnectSession(): Promise<AppStatus | void> {
  return requestJson<AppStatus | void>("/api/session", {
    method: "DELETE",
  });
}

export function getCompetitiveOverview(
  playerKey: string,
  refresh: boolean,
  signal?: AbortSignal,
): Promise<CompetitiveOverview> {
  const query = refresh ? "?refresh=1" : "";
  return requestJson<CompetitiveOverview>(
    `/api/players/${encodeURIComponent(playerKey)}/competitive/overview${query}`,
    { signal },
  );
}

export function getSixDimComparison(
  refresh: boolean,
  signal?: AbortSignal,
): Promise<SixDimComparison> {
  const query = refresh ? "?refresh=1" : "";
  return requestJson<SixDimComparison>(`/api/six-dim/compare${query}`, {
    signal,
  });
}

export function getGroupCompetitiveReport(
  players: string[],
  from: string,
  to: string,
  refresh: boolean,
  teamCoderFilter: boolean,
  signal?: AbortSignal,
): Promise<GroupCompetitiveReport> {
  const params = new URLSearchParams();
  for (const player of players) {
    params.append("player", player);
  }
  if (from) {
    params.set("from", from);
  }
  if (to) {
    params.set("to", to);
  }
  if (refresh) {
    params.set("refresh", "1");
  }
  params.set("watchlist", teamCoderFilter ? "1" : "0");
  return requestJson<GroupCompetitiveReport>(
    `/api/group/competitive/report?${params.toString()}`,
    { signal },
  );
}

export function getMatchDetail(
  playerKey: string,
  battleId: string,
  refresh: boolean,
  signal?: AbortSignal,
): Promise<MatchDetail> {
  const query = refresh ? "?refresh=1" : "";
  return requestJson<MatchDetail>(
    `/api/players/${encodeURIComponent(playerKey)}/competitive/matches/${encodeURIComponent(battleId)}${query}`,
    { signal },
  );
}
