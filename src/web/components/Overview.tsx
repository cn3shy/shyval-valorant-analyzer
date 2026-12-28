import {
  Award,
  BarChart3,
  Crosshair,
  Flame,
  Gauge,
  Map as MapIcon,
  Shield,
  Swords,
  TrendingUp,
  UserRound,
} from "lucide-react";
import type {
  CompetitiveOverview,
  DistributionItem,
  MatchOutcome,
} from "../../shared/types";
import { RadarCard } from "./RadarCard";

interface OverviewProps {
  overview: CompetitiveOverview;
  teamCoderFilter: boolean;
}

const outcomeLabels: Record<MatchOutcome, string> = {
  win: "连胜",
  loss: "连败",
  draw: "平局",
};

function formatNumber(value: number, maximumFractionDigits = 0) {
  return new Intl.NumberFormat("zh-CN", {
    maximumFractionDigits,
    minimumFractionDigits: 0,
  }).format(value);
}

function DistributionRow({ item, index }: { item: DistributionItem; index: number }) {
  return (
    <div className="distribution-row">
      <div className="distribution-rank">{String(index + 1).padStart(2, "0")}</div>
      <div className="distribution-image">
        {item.icon ? (
          <img
            src={item.icon}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />
        ) : null}
      </div>
      <div className="distribution-copy">
        <div className="distribution-heading">
          <span>{item.name}</span>
          <span>
            {item.count} 场 · {item.percent}%
          </span>
        </div>
        <div className="distribution-track" aria-hidden="true">
          <span
            className="distribution-fill"
            style={{ width: `${Math.max(4, Math.min(100, item.percent))}%` }}
          />
        </div>
      </div>
    </div>
  );
}

export function Overview({ overview, teamCoderFilter }: OverviewProps) {
  const { player } = overview;
  const filtered = teamCoderFilter ? overview.teamCoder : null;
  const summary = filtered?.summary ?? overview.summary;
  const sixDim = filtered ? filtered.sixDim : overview.sixDim;
  const agents = filtered?.agents ?? overview.agents;
  const maps = filtered?.maps ?? overview.maps;
  const avatar = player.gameAvatarUrl || player.avatarUrl;
  const hasRank = Boolean(player.rank || player.rankPoints);
  const streak =
    summary.currentStreak.outcome && summary.currentStreak.count > 0
      ? `${outcomeLabels[summary.currentStreak.outcome]} ${summary.currentStreak.count} 场`
      : "暂无连续走势";

  return (
    <>
      <section className="player-hero">
        <div className="player-hero-grid" aria-hidden="true" />
        <div className="player-hero-flare" aria-hidden="true" />

        <div className="hero-avatar-wrap">
          <div className="hero-avatar">
            {avatar ? (
              <img
                src={avatar}
                alt={`${player.displayName} 的游戏头像`}
                referrerPolicy="no-referrer"
                onError={(event) => {
                  event.currentTarget.style.display = "none";
                }}
              />
            ) : (
              <UserRound size={42} />
            )}
          </div>
          {player.level !== null ? (
            <span className="hero-level">LV.{player.level}</span>
          ) : null}
        </div>

        <div className="hero-identity">
          <div className="hero-kicker">
            <span className="hero-kicker-line" />
            VALORANT COMPETITIVE PROFILE
          </div>
          <h1>{player.displayName}</h1>
          <div className="hero-meta">
            {player.accountName ? <span>掌瓦账号 {player.accountName}</span> : null}
            {player.region ? <span>{player.region}</span> : null}
            <span>最近 {overview.matchLimit} 场</span>
          </div>
          <div className="hero-tags">
            <span className="tag tag-red">
              <Crosshair size={13} />
              仅竞技模式
            </span>
            <span className="tag">
              <Shield size={13} />
              目标玩家个人数据
            </span>
          </div>
        </div>

        <div className="rank-card">
          <div className="rank-card-copy">
            <span className="rank-card-label">当前段位</span>
            <strong>{player.rank || "未定级"}</strong>
            <span>
              {player.rankPoints ? `${player.rankPoints} 段位点数` : "官方排位数据"}
            </span>
          </div>
          <div className="rank-card-icon">
            {player.rank && overview.matches[0]?.rankIcon ? (
              <img
                src={overview.matches[0].rankIcon}
                alt=""
                referrerPolicy="no-referrer"
                onError={(event) => {
                  event.currentTarget.style.display = "none";
                }}
              />
            ) : (
              <Shield size={46} strokeWidth={1.4} />
            )}
          </div>
        </div>
      </section>

      <section className="summary-grid" aria-label="竞技数据总览">
        <article className="summary-card summary-card-primary">
          <div className="summary-icon">
            <Swords size={19} />
          </div>
          <span className="summary-label">竞技场次</span>
          <strong className="summary-value">{summary.matches}</strong>
          <span className="summary-note">
            {summary.wins} 胜 · {summary.losses} 负
            {summary.draws ? ` · ${summary.draws} 平` : ""}
          </span>
        </article>

        <article className="summary-card">
          <div className="summary-icon summary-icon-mint">
            <TrendingUp size={19} />
          </div>
          <span className="summary-label">胜率</span>
          <strong className="summary-value">
            {formatNumber(summary.winRate, 1)}
            <small>%</small>
          </strong>
          <span className="summary-note">{streak}</span>
        </article>

        <article className="summary-card">
          <div className="summary-icon summary-icon-gold">
            <Crosshair size={19} />
          </div>
          <span className="summary-label">平均 KDA</span>
          <strong className="summary-value">
            {formatNumber(summary.kda, 2)}
          </strong>
          <span className="summary-note">
            {formatNumber(summary.avgKills, 1)} / {formatNumber(summary.avgDeaths, 1)} /{" "}
            {formatNumber(summary.avgAssists, 1)}
          </span>
        </article>

        <article className="summary-card">
          <div className="summary-icon summary-icon-blue">
            <BarChart3 size={19} />
          </div>
          <span className="summary-label">平均战斗评分</span>
          <strong className="summary-value">
            {formatNumber(summary.avgScore)}
          </strong>
          <span className="summary-note">每场战斗评分</span>
        </article>

        <article className="summary-card">
          <div className="summary-icon summary-icon-violet">
            <Gauge size={19} />
          </div>
          <span className="summary-label">平均表现评分</span>
          <strong className="summary-value">
            {formatNumber(summary.avgPerformanceScore)}
          </strong>
          <span className="summary-note">掌瓦表现模型</span>
        </article>

        <article className="summary-card">
          <div className="summary-icon summary-icon-red">
            <Flame size={19} />
          </div>
          <span className="summary-label">主力英雄</span>
          <strong className="summary-value summary-value-text">
            {summary.bestAgent?.name || "暂无"}
          </strong>
          <span className="summary-note">
            {summary.bestAgent ? `${summary.bestAgent.count} 场` : "暂无足够数据"}
          </span>
        </article>
      </section>

      <RadarCard
        matchLimit={overview.matchLimit}
        sixDim={sixDim}
        player={player}
      />

      <section className="distribution-grid" aria-label="英雄与地图分布">
        <article className="distribution-card">
          <header className="section-heading">
            <div>
              <span className="section-index">02</span>
              <div>
                <p className="section-kicker">AGENT POOL</p>
                <h2>常用英雄</h2>
              </div>
            </div>
            <Award size={21} />
          </header>
          <div className="distribution-list">
            {agents.length ? (
              agents
                .slice(0, 4)
                .map((item, index) => (
                  <DistributionRow item={item} index={index} key={item.name} />
                ))
            ) : (
              <p className="muted-copy">暂无英雄分布数据。</p>
            )}
          </div>
        </article>

        <article className="distribution-card">
          <header className="section-heading">
            <div>
              <span className="section-index">03</span>
              <div>
                <p className="section-kicker">MAP ROTATION</p>
                <h2>高频地图</h2>
              </div>
            </div>
            <MapIcon size={21} />
          </header>
          <div className="distribution-list">
            {maps.length ? (
              maps
                .slice(0, 4)
                .map((item, index) => (
                  <DistributionRow item={item} index={index} key={item.name} />
                ))
            ) : (
              <p className="muted-copy">暂无地图分布数据。</p>
            )}
          </div>
        </article>
      </section>
    </>
  );
}
