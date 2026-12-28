import { AppError } from "./errors";

const BASE_URL = "https://app.mval.qq.com";
const USER_AGENT = "mval/2.11.1 (iPhone; IOS 27.2.1; Scale/3.00)";
const GH_HEADER = "1-2-105-2111-0";

export interface RawRecordPage {
  battle_list?: Array<Record<string, unknown>>;
  next_baton?: string;
  msg?: string;
}

export interface RawProfileResult {
  profile: Record<string, unknown>;
  gameInfo: Record<string, unknown>;
  scene: string;
}

export interface RawRoundData {
  match?: Record<string, unknown>;
  rounds?: Array<Record<string, unknown>>;
  attack_round?: Record<string, unknown>;
  defense_round?: Record<string, unknown>;
  game_mode?: string;
}

interface MvalResponse {
  result?: number | string;
  code?: number | string;
  msg?: string;
  err_msg?: string;
  error_msg?: string;
  errMsg?: string;
  data?: unknown;
}

function readErrorText(payload: MvalResponse | null, fallback: string): string {
  return (
    payload?.err_msg ||
    payload?.error_msg ||
    payload?.msg ||
    payload?.errMsg ||
    fallback
  );
}

function throwResponseError(payload: MvalResponse, fallback: string): never {
  const result = Number(payload.result ?? payload.code ?? -1);
  if (result === 0) {
    throw new AppError("UPSTREAM_ERROR", fallback);
  }

  const message = readErrorText(payload, fallback);
  if (result === 100 || /好友|权限|主态|不可见|仅支持/.test(message)) {
    throw new AppError("PERMISSION_DENIED", message);
  }
  if (/登录|登录态|token|ticket|过期|失效|鉴权|未授权/i.test(message)) {
    throw new AppError("AUTH_EXPIRED", "掌瓦登录态已失效，请重新抓包并更新登录凭证。");
  }

  throw new AppError("UPSTREAM_ERROR", message || "掌瓦接口返回异常。");
}

export class MvalClient {
  private readonly cookie: string;
  private readonly cookieValues: Map<string, string>;
  private searchQueue: Promise<void> = Promise.resolve();

  constructor(cookie: string) {
    this.cookie = cookie;
    this.cookieValues = new Map();
    for (const part of cookie.split(";")) {
      const separator = part.indexOf("=");
      if (separator < 0) {
        continue;
      }
      this.cookieValues.set(part.slice(0, separator).trim(), part.slice(separator + 1).trim());
    }
  }

  get openId(): string | null {
    return this.cookieValues.get("openid") ?? null;
  }

  private enqueueSearch<T>(task: () => Promise<T>): Promise<T> {
    const result = this.searchQueue.then(task, task);
    this.searchQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private async request<T>(
    url: string,
    init: RequestInit,
    fallback: string,
  ): Promise<T> {
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
        throw new AppError("UPSTREAM_TIMEOUT", "掌瓦接口响应超时，请稍后重试。");
      }
      throw new AppError("UPSTREAM_UNAVAILABLE", "无法连接掌瓦接口，请检查本机网络。");
    }

    let payload: MvalResponse;
    try {
      const text = await response.text();
      payload = JSON.parse(text) as MvalResponse;
    } catch {
      if (response.status === 401 || response.status === 403) {
        throw new AppError("AUTH_EXPIRED", "掌瓦登录态已失效，请重新抓包并更新登录凭证。");
      }
      throw new AppError("UPSTREAM_INVALID_RESPONSE", "掌瓦接口返回了无法解析的数据。");
    }

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new AppError("AUTH_EXPIRED", "掌瓦登录态已失效，请重新抓包并更新登录凭证。");
      }
      throw new AppError(
        "UPSTREAM_ERROR",
        readErrorText(payload, `掌瓦接口请求失败（HTTP ${response.status}）。`),
      );
    }

    const result = Number(payload.result ?? payload.code ?? 0);
    if (result !== 0) {
      throwResponseError(payload, fallback);
    }

    return payload as T;
  }

  private async post<T>(
    pathname: string,
    body: Record<string, unknown>,
  ): Promise<T> {
    return this.request<T>(
      `${BASE_URL}${pathname}`,
      {
        method: "POST",
        headers: {
          Accept: "*/*",
          "Accept-Language": "zh-CN,zh-Hans;q=0.9",
          "Content-Type": "application/json",
          "Upload-Draft-Interop-Version": "6",
          "Upload-Complete": "?1",
          "User-Agent": USER_AGENT,
          "GH-HEADER": GH_HEADER,
          Cookie: this.cookie,
        },
        body: JSON.stringify(body),
      },
      "掌瓦接口返回异常。",
    );
  }

  private async get<T>(
    pathname: string,
    query: Record<string, string>,
  ): Promise<T> {
    const url = new URL(`${BASE_URL}${pathname}`);
    for (const [key, value] of Object.entries(query)) {
      url.searchParams.set(key, value);
    }

    return this.request<T>(
      url.toString(),
      {
        method: "GET",
        headers: {
          Accept: "*/*",
          "Accept-Language": "zh-CN,zh-Hans;q=0.9",
          "Content-Type": "application/json",
          "User-Agent": USER_AGENT,
          "GH-HEADER": GH_HEADER,
          Cookie: this.cookie,
        },
      },
      "掌瓦接口返回异常。",
    );
  }

  async getCurrentUserId(): Promise<string> {
    const payload = await this.post<MvalResponse>("/go/chat/session/list?plat=ios&version=10000", {
      game_friend_chat: 1,
      source_game_zone: "agame",
      game_zone: "agame",
    });
    const data = payload.data as { user_id?: unknown } | undefined;
    if (typeof data?.user_id !== "string" || !data.user_id) {
      throw new AppError("UPSTREAM_INVALID_RESPONSE", "未能取得当前登录用户标识。");
    }
    return data.user_id;
  }

  async getGameRoles(): Promise<Record<string, unknown>> {
    if (!this.openId) {
      throw new AppError("AUTH_REQUIRED", "登录 Cookie 中缺少 openid，无法读取游戏角色。");
    }

    const payload = await this.post<MvalResponse>("/go/account/getallgameroles?", {
      uinType: "2",
      uin: this.openId,
      clientType: 10,
      source_game_zone: "agame",
      game_zone: "agame",
    });
    if (!payload.data || typeof payload.data !== "object") {
      throw new AppError("UPSTREAM_INVALID_RESPONSE", "游戏角色列表格式异常。");
    }
    return payload.data as Record<string, unknown>;
  }

  async searchUsers(keyword: string): Promise<Array<Record<string, unknown>>> {
    return this.enqueueSearch(() => this.fetchSearchUsers(keyword));
  }

  private async fetchSearchUsers(
    keyword: string,
  ): Promise<Array<Record<string, unknown>>> {
    await this.post<MvalResponse>(
      "/go/customize_search/searchV3?plat=ios&version=10000",
      {
        source_game_zone: "agame",
        clientType: 10,
        game_zone: "agame",
        keyWord: keyword,
      },
    );
    const payload = await this.get<MvalResponse>(
      "/go/customize_search/search_all",
      {
        keyWord: keyword,
        source_game_zone: "agame",
        game_zone: "agame",
      },
    );
    const data =
      payload.data && typeof payload.data === "object"
        ? (payload.data as Record<string, unknown>)
        : null;
    if (!Array.isArray(data?.searchInfo)) {
      return [];
    }

    const users: Array<Record<string, unknown>> = [];
    for (const searchInfoValue of data.searchInfo) {
      if (!searchInfoValue || typeof searchInfoValue !== "object") {
        continue;
      }
      const feedNews = (searchInfoValue as Record<string, unknown>).feedNews;
      const body =
        feedNews && typeof feedNews === "object"
          ? (feedNews as Record<string, unknown>).body
          : null;
      const userList =
        body && typeof body === "object"
          ? (body as Record<string, unknown>).userList
          : null;
      if (!Array.isArray(userList)) {
        continue;
      }
      for (const user of userList) {
        if (user && typeof user === "object") {
          users.push(user as Record<string, unknown>);
        }
      }
    }
    return users;
  }

  async getProfile(opUuid: string, targetUuid: string): Promise<RawProfileResult> {
    const payload = await this.post<MvalResponse>(
      "/go/user_profile/query/user?plat=ios&version=10000",
      {
        isNeedGunCardMedal: 1,
        game_zone: "agame",
        opUuid,
        isNeedDress: 1,
        clientType: 10,
        isNeedMainInfo: 1,
        isNeedGameInfo: 1,
        isFriendScene: 0,
        source_game_zone: "agame",
        isNeedRemark: 1,
        isNeedMedal: 1,
        uuidSceneList: [{ uuid: targetUuid }],
        isNeedCommunityInfo: 1,
      },
    );
    const profiles = Array.isArray(payload.data) ? payload.data : [];
    const profile = profiles.find(
      (item) =>
        item &&
        typeof item === "object" &&
        (item as Record<string, unknown>).uuid === targetUuid,
    ) ?? profiles[0];
    if (!profile || typeof profile !== "object") {
      throw new AppError("TARGET_NOT_FOUND", "未找到该掌瓦用户。");
    }

    const rawProfile = profile as Record<string, unknown>;
    const gameInfoList = Array.isArray(rawProfile.gameInfoList)
      ? (rawProfile.gameInfoList as Array<Record<string, unknown>>)
      : [];
    const gameInfo = gameInfoList.find((item) => item.gameId === "agame");
    const scene = typeof gameInfo?.scene === "string" ? gameInfo.scene : "";
    if (!gameInfo || !scene) {
      throw new AppError("TARGET_NOT_FOUND", "该用户未绑定无畏契约角色，或战绩场景暂不可用。");
    }

    return { profile: rawProfile, gameInfo, scene };
  }

  async getCompetitiveRecords(scene: string, baton: string): Promise<RawRecordPage> {
    const payload = await this.post<MvalResponse>("/go/agame/career/record/list", {
      source_game_zone: "agame",
      filter: "competitive",
      scene,
      baton,
      game_zone: "agame",
    });
    if (!payload.data || typeof payload.data !== "object") {
      return { battle_list: [], next_baton: "", msg: "" };
    }
    return payload.data as RawRecordPage;
  }

  async getScoreboard(
    scene: string,
    battleId: string,
  ): Promise<Record<string, unknown>> {
    const payload = await this.post<MvalResponse>("/go/agame/career/record/scoreboard", {
      source_game_zone: "agame",
      queue_id: "competitive",
      scene,
      battle_id: battleId,
      game_zone: "agame",
    });
    if (!payload.data || typeof payload.data !== "object") {
      throw new AppError("UPSTREAM_INVALID_RESPONSE", "单场记分板数据格式异常。");
    }
    return payload.data as Record<string, unknown>;
  }

  async getPlayerRounds(
    matchScene: string,
    battleId: string,
  ): Promise<RawRoundData> {
    const payload = await this.post<MvalResponse>("/go/agame/career/record/player/rounds", {
      source_game_zone: "agame",
      game_zone: "agame",
      scene: matchScene,
      battle_id: battleId,
      game_mode: "competitive",
    });
    if (!payload.data || typeof payload.data !== "object") {
      throw new AppError("UPSTREAM_INVALID_RESPONSE", "逐回合数据格式异常。");
    }
    return payload.data as RawRoundData;
  }
}
