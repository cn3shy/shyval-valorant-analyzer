import type {
  ApiErrorPayload,
  AppStatus,
  CompetitiveOverview,
  ConnectSessionPayload,
  MatchDetail,
  PlayerOption,
  SixDimComparison,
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

interface CompetitiveExportOptions {
  playerKey: string | null;
  all: boolean;
  detail: boolean;
  teamCoder: boolean;
  signal?: AbortSignal;
}

function decodeExportFilename(disposition: string | null): string {
  const fallback = "ShyVal-竞技战绩.xlsx";
  if (!disposition) return fallback;

  const encoded = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(disposition)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded.trim().replace(/^"|"$/g, ""));
    } catch {
      return fallback;
    }
  }

  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(disposition)?.[1];
  return plain?.trim() || fallback;
}

export async function downloadCompetitiveExport({
  playerKey,
  all,
  detail,
  teamCoder,
  signal,
}: CompetitiveExportOptions): Promise<{ filename: string }> {
  const query = new URLSearchParams();
  if (all) {
    query.set("all", "1");
  } else {
    if (!playerKey) {
      throw new ApiRequestError(
        "当前没有可导出的玩家，请先查询一位玩家。",
        "INVALID_REQUEST",
        400,
      );
    }
    query.set("player", playerKey);
  }
  query.set("detail", detail ? "1" : "0");
  query.set("teamCoder", teamCoder ? "1" : "0");

  const response = await fetchWithNetworkError(
    `/api/export/competitive.xlsx?${query.toString()}`,
    {
      method: "GET",
      headers: {
        Accept:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
      signal,
    },
  );

  if (!response.ok) {
    const apiError = await parseErrorPayload(response);
    throw new ApiRequestError(
      apiError?.error?.message || `导出失败（HTTP ${response.status}）`,
      apiError?.error?.code || "EXPORT_FAILED",
      response.status,
    );
  }

  const blob = await response.blob();
  const filename = decodeExportFilename(
    response.headers.get("Content-Disposition"),
  );
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_500);

  return { filename };
}
