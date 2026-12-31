import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import {
  addWatchlistEntry,
  ApiRequestError,
  getWatchlist,
  removeWatchlistEntry,
} from "../api";
import { ErrorState } from "./States";

interface WatchlistPageProps {
  onNotify: (message: string) => void;
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) return error.message;
  if (error instanceof Error) return error.message;
  return "加载失败，请稍后重试。";
}

export function WatchlistPage({ onNotify }: WatchlistPageProps) {
  const [players, setPlayers] = useState<string[]>([]);
  const [fileConfigured, setFileConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const status = await getWatchlist();
      setPlayers(status.players);
      setFileConfigured(status.fileConfigured);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function handleAdd() {
    const value = input.trim();
    if (!value || busy) return;
    setBusy(true);
    try {
      const result = await addWatchlistEntry(value);
      setPlayers(result.players);
      setInput("");
      onNotify(result.changed ? `已添加 ${value}` : `${value} 已在名单中。`);
    } catch (err) {
      onNotify(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(key: string) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await removeWatchlistEntry(key);
      setPlayers(result.players);
      onNotify(result.changed ? `已移除 ${key}` : `${key} 不在名单中。`);
    } catch (err) {
      onNotify(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="watchlist-page">
      <section className="group-hero">
        <p className="landing-kicker">
          <span />
          WATCHLIST MAINTENANCE
        </p>
        <h1>Watchlist 名单维护</h1>
        <p className="group-hero-desc">
          维护 Team Coder 过滤使用的 Watchlist 名单，修改立即生效并写入
          watchlist.local.json。
        </p>
      </section>

      <section className="panel" aria-label="Watchlist 名单">
        <header className="group-section-heading">
          <div>
            <p className="section-kicker">PLAYERS</p>
            <h2>当前名单</h2>
          </div>
          <div className="watchlist-heading-actions">
            <button
              className="button button-secondary"
              disabled={loading || busy}
              onClick={() => void reload()}
              type="button"
            >
              <RefreshCw className={loading ? "spin" : ""} size={15} />
              刷新
            </button>
            <span className="count-badge">{players.length} 人</span>
          </div>
        </header>

        {!fileConfigured ? (
          <p className="watchlist-file-note">
            watchlist.local.json 尚未创建，首次添加后将自动生成。
          </p>
        ) : null}

        <div className="group-picker-add watchlist-add">
          <input
            aria-label="添加游戏 ID"
            disabled={busy}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void handleAdd();
              }
            }}
            placeholder="输入完整游戏 ID（名称#编号）或 JA- UUID"
            value={input}
          />
          <button
            className="button button-secondary"
            disabled={busy || !input.trim()}
            onClick={() => void handleAdd()}
            type="button"
          >
            <Plus size={15} />
            添加
          </button>
        </div>

        {loading && !players.length ? (
          <div className="panel group-loading-card" role="status">
            <Loader2 className="spin" size={20} />
            <span>正在读取名单…</span>
          </div>
        ) : null}

        {!loading && error ? (
          <ErrorState
            message={errorMessage(error)}
            onRetry={() => void reload()}
            title="Watchlist 读取失败"
          />
        ) : null}

        {!loading && !error ? (
          <div className="group-table-wrap">
            <table className="group-table group-watchlist-table">
              <thead>
                <tr>
                  <th scope="col">玩家</th>
                  <th scope="col">操作</th>
                </tr>
              </thead>
              <tbody>
                {players.length ? (
                  players.map((player) => (
                    <tr key={player}>
                      <th scope="row">
                        <span className="group-player-name">{player}</span>
                      </th>
                      <td>
                        <button
                          aria-label={`移除 ${player}`}
                          className="button button-danger-quiet watchlist-remove"
                          disabled={busy}
                          onClick={() => void handleRemove(player)}
                          type="button"
                        >
                          <Trash2 size={14} />
                          移除
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td className="group-absent-cell" colSpan={2}>
                      名单为空
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </div>
  );
}
