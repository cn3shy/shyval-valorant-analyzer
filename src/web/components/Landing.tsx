import { type FormEvent } from "react";
import {
  ArrowRight,
  Check,
  CircleAlert,
  Crosshair,
  History,
  KeyRound,
  Search,
  ShieldCheck,
  Sparkles,
  UserRound,
} from "lucide-react";
import type {
  AppStatus,
  PlayerOption,
  SixDimComparison,
} from "../../shared/types";
import { ResidentRadarCard, TeamCoderRatioCard } from "./RadarCard";

interface LandingProps {
  health: AppStatus | null;
  healthFailed: boolean;
  matchLimit: number;
  matchRangeMonths: number;
  onOpenConnection: () => void;
  onSearch: (key: string) => void;
  players: PlayerOption[];
  comparison: SixDimComparison | null;
  comparisonLoading: boolean;
  comparisonError: unknown;
  teamCoderFilter: boolean;
  query: string;
  setQuery: (query: string) => void;
}

const examples = ["Orange#54063", "1over#92816"];

function sourceLabel(source: PlayerOption["source"]) {
  if (source === "account") return "当前绑定角色";
  if (source === "local") return "本地档案";
  return "历史候选";
}

export function Landing({
  health,
  healthFailed,
  matchLimit,
  matchRangeMonths,
  onOpenConnection,
  onSearch,
  players,
  comparison,
  comparisonLoading,
  comparisonError,
  teamCoderFilter,
  query,
  setQuery,
}: LandingProps) {
  const connected = Boolean(health?.ok && health.cookieConfigured);
  const connectionText = healthFailed
    ? "本地服务暂时不可用"
    : connected
      ? "掌瓦已连接，可以立即查询"
      : "连接掌瓦后即可读取并导出数据";

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = query.trim();
    if (value) onSearch(value);
  }

  return (
    <div className="landing">
      <section className="landing-hero">
        <div className="landing-grid" aria-hidden="true" />
        <div className="landing-copy">
          <p className="landing-kicker">
            <span />
            VALORANT COMPETITIVE TELEMETRY
          </p>
          <h1>
            输入游戏 ID，
            <br />
            读取你的竞技轨迹。
          </h1>
          <p className="landing-description">
            只需输入无畏契约游戏 ID，即可查看近 {matchRangeMonths} 个月最近{" "}
            {matchLimit} 场竞技模式的 KDA、评分、英雄、地图与目标玩家完整对局参数。
          </p>

          <form className="landing-search" onSubmit={handleSubmit}>
            <Search size={20} aria-hidden="true" />
            <input
              aria-label="输入游戏 ID"
              autoFocus
              list="landing-players"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="输入游戏 ID，如 Orange#54063"
              spellCheck={false}
              value={query}
            />
            <datalist id="landing-players">
              {players.map((player) => (
                <option
                  key={`landing-${player.source}-${player.key}`}
                  value={player.key}
                >
                  {sourceLabel(player.source)}
                </option>
              ))}
            </datalist>
            <button disabled={!query.trim()} type="submit">
              开始查询
              <ArrowRight size={17} />
            </button>
          </form>

          <div className="landing-examples">
            <span>示例</span>
            {examples.map((example) => (
              <button
                key={example}
                onClick={() => {
                  setQuery(example);
                  onSearch(example);
                }}
                type="button"
              >
                {example}
              </button>
            ))}
          </div>
        </div>

        <div className="landing-art" aria-hidden="true">
          <div className="landing-ring landing-ring-one" />
          <div className="landing-ring landing-ring-two" />
          <span>RECENT</span>
          <strong>{matchLimit}</strong>
          <small>COMPETITIVE MATCHES</small>
          <div className="landing-art-tag">
            <Crosshair size={14} />
            COMPETITIVE ONLY
          </div>
        </div>
      </section>

      <section className="landing-status-strip">
        <div className={`landing-status landing-status-${connected ? "online" : "waiting"}`}>
          {connected ? <ShieldCheck size={18} /> : <KeyRound size={18} />}
          <span>
            <strong>{connectionText}</strong>
            <small>
              {connected
                ? "Cookie 只保存在本机后端内存，不进入浏览器存储。"
                : "只需在本地粘贴一次完整 Cookie，不会保存到文件或浏览器存储。"}
            </small>
          </span>
        </div>
        {!connected ? (
          <button
            className="button button-primary"
            disabled={healthFailed}
            onClick={onOpenConnection}
            type="button"
          >
            <KeyRound size={16} />
            连接掌瓦
          </button>
        ) : (
          <span className="landing-connected-badge">
            <Check size={14} />
            已连接
          </span>
        )}
      </section>

      {teamCoderFilter ? (
        <div className="landing-team-coder-layout">
          <TeamCoderRatioCard
            comparison={comparison}
            comparisonError={comparisonError}
            comparisonLoading={comparisonLoading}
            players={players}
          />
          <ResidentRadarCard
            comparison={comparison}
            comparisonError={comparisonError}
            comparisonLoading={comparisonLoading}
            matchLimit={matchLimit}
            players={players}
            teamCoderFilter={teamCoderFilter}
          />
        </div>
      ) : null}

      <section className="landing-feature-grid" aria-label="功能范围">
        <article>
          <span className="landing-feature-index">01</span>
          <Crosshair size={20} />
          <strong>只看竞技模式</strong>
          <p>查询与聚合均限定 competitive，不混入乱斗、普通或自定义对局。</p>
        </article>
        <article>
          <span className="landing-feature-index">02</span>
          <History size={20} />
          <strong>
            近 {matchRangeMonths} 个月 · 最近 {matchLimit} 场
          </strong>
          <p>聚焦当下状态，提供胜率、KDA、平均评分、常用英雄与地图分布。</p>
        </article>
        <article>
          <span className="landing-feature-index">03</span>
          <Sparkles size={20} />
          <strong>目标玩家单场参数</strong>
          <p>KAST、ADR、精准击败率、命中分布、攻防拆分与逐回合表现。</p>
        </article>
      </section>

      {teamCoderFilter ? (
        <section className="landing-candidates">
          <header className="landing-section-heading">
          <div>
            <p className="section-kicker">PLAYER CANDIDATES</p>
            <h2>角色与历史候选</h2>
          </div>
          <span>{players.length} 个候选</span>
        </header>

        {players.length ? (
          <div className="candidate-grid">
            {players.map((player) => (
              <button
                aria-label={`${player.key}，${sourceLabel(player.source)}，${player.available ? "可查询" : "当前不可用，点击查看后端提示"}`}
                className={`candidate-card${player.available ? "" : " is-unavailable"}`}
                key={`${player.source}-${player.key}`}
                onClick={() => onSearch(player.key)}
                type="button"
              >
                <span className="candidate-avatar">
                  {player.avatarUrl ? (
                    <img
                      alt=""
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      src={player.avatarUrl}
                      onError={(event) => {
                        event.currentTarget.style.display = "none";
                      }}
                    />
                  ) : (
                    <UserRound size={21} />
                  )}
                </span>
                <span className="candidate-copy">
                  <strong>{player.displayName}</strong>
                  <small>
                    {sourceLabel(player.source)}
                    {player.rank ? ` · ${player.rank}` : ""}
                    {player.level !== null ? ` · Lv.${player.level}` : ""}
                  </small>
                </span>
                <span
                  className={`candidate-state candidate-state-${player.available ? "ready" : "blocked"}`}
                >
                  {player.available ? <Check size={13} /> : <CircleAlert size={13} />}
                  {player.available ? "可查询" : "当前不可用"}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="candidate-empty">
            <UserRound size={23} />
            <p>
              连接掌瓦后，这里会显示当前绑定角色与历史候选。你也可以直接输入游戏 ID
              发起查询。
            </p>
          </div>
        )}
          <p className="candidate-disclaimer">
            “当前不可用”的历史候选仍可点击，ShyVal
            会展示后端返回的真实原因，而不会在浏览器中自行判定权限。
          </p>
        </section>
      ) : null}
    </div>
  );
}
