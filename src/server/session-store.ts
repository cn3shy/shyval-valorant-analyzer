import type { AppStatus, SessionSource } from "../shared/types";
import { config, type AppConfig } from "./config";
import { AppError } from "./errors";
import { MvalClient } from "./mval-client";

const MAX_COOKIE_LENGTH = 16 * 1024;

export interface ClientSnapshot {
  client: MvalClient;
  generation: number;
}

type GenerationListener = (generation: number) => void;

function normalizeCookie(value: string): string {
  const normalized = value.trim().replace(/^cookie:\s*/i, "").trim();
  if (!normalized) {
    throw new AppError("INVALID_REQUEST", "请输入有效的掌瓦 Cookie。");
  }
  if (normalized.length > MAX_COOKIE_LENGTH) {
    throw new AppError("INVALID_REQUEST", "Cookie 内容过长。");
  }
  if (/[\r\n]/.test(normalized)) {
    throw new AppError("INVALID_REQUEST", "Cookie 不能包含换行符。");
  }
  return normalized;
}

export class SessionStore {
  private readonly cfg: AppConfig;
  private readonly fallbackClient: MvalClient | null;
  private client: MvalClient | null = null;
  private source: SessionSource | null = null;
  private generation = 0;
  private readonly listeners = new Set<GenerationListener>();

  constructor(cfg: AppConfig = config) {
    this.cfg = cfg;
    this.fallbackClient = cfg.cookie ? new MvalClient(cfg.cookie) : null;
    if (this.fallbackClient) {
      this.client = this.fallbackClient;
      this.source = "env";
      this.generation = 1;
    }
  }

  status(): AppStatus {
    return {
      ok: true,
      cookieConfigured: Boolean(this.client),
      sessionSource: this.source,
      canDisconnect: this.source === "runtime",
      targetsFileConfigured: this.cfg.targetsFileConfigured,
      watchlistFileConfigured: this.cfg.watchlistFileConfigured,
      watchlistCount: this.cfg.watchlist.length,
      version: "1.0.0",
      matchLimit: this.cfg.matchLimit,
      matchRangeMonths: this.cfg.matchRangeMonths,
    };
  }

  getGeneration(): number {
    return this.generation;
  }

  getClient(): ClientSnapshot {
    if (!this.client) {
      throw new AppError(
        "AUTH_REQUIRED",
        "尚未连接掌瓦登录态，请在设置页导入 Cookie 或配置 MVAL_COOKIE。",
      );
    }
    return {
      client: this.client,
      generation: this.generation,
    };
  }

  onGenerationChange(listener: GenerationListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyGenerationChange(): void {
    for (const listener of this.listeners) {
      listener(this.generation);
    }
  }

  async connect(cookieValue: string): Promise<AppStatus> {
    const cookie = normalizeCookie(cookieValue);
    const candidate = new MvalClient(cookie);
    await candidate.getCurrentUserId();
    await candidate.getGameRoles();

    this.client = candidate;
    this.source = "runtime";
    this.generation += 1;
    this.notifyGenerationChange();
    return this.status();
  }

  disconnect(): AppStatus {
    if (this.source !== "runtime") {
      throw new AppError(
        "SESSION_NOT_RUNTIME",
        "只有运行时连接的会话可以断开；环境变量会话不受此操作影响。",
      );
    }

    this.client = this.fallbackClient;
    this.source = this.fallbackClient ? "env" : null;
    this.generation += 1;
    this.notifyGenerationChange();
    return this.status();
  }
}

export const sessionStore = new SessionStore();
