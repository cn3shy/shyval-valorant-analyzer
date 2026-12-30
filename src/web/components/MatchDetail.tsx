import {
  Activity,
  Clock,
  Crosshair,
  Flame,
  Map as MapIcon,
  Medal,
  Shield,
  ShieldCheck,
  Sparkles,
  Swords,
  Target,
  Trophy,
  UserRound,
  Zap,
} from "lucide-react";
import type { MatchDetail as MatchDetailData } from "../../shared/types";
import { RoundStatsPanel } from "./RoundStats";
import { TeammatesPanel } from "./TeammatesPanel";

interface MatchDetailProps {
  detail: MatchDetailData;
}

const outcomeLabels = {
  win: "胜利",
  loss: "失败",
  draw: "平局",
} as const;

function formatNumber(value: number, maximumFractionDigits = 0) {
  return new Intl.NumberFormat("zh-CN", {
    maximumFractionDigits,
  }).format(value);
}

export function MatchDetail({ detail }: MatchDetailProps) {
  const { match } = detail;

  const contributions = [
    {
      label: "率先击败",
      value: detail.firstKills,
      icon: <Crosshair size={18} />,
      tone: "red",
    },
    {
      label: "下包",
      value: detail.plants,
      icon: <Target size={18} />,
      tone: "gold",
    },
    {
      label: "拆包",
      value: detail.defuses,
      icon: <ShieldCheck size={18} />,
      tone: "mint",
    },
    {
      label: "残局获胜",
      value: detail.clutches,
      icon: <Flame size={18} />,
      tone: "red",
    },
    {
      label: "Ace",
      value: detail.aces,
      icon: <Zap size={18} />,
      tone: "violet",
    },
    {
      label: "团队 Ace",
      value: detail.teamAces,
      icon: <Swords size={18} />,
      tone: "blue",
    },
    {
      label: "高效火力",
      value: detail.thrifties,
      icon: <Sparkles size={18} />,
      tone: "gold",
    },
    {
      label: "完美团灭",
      value: detail.flawless,
      icon: <Shield size={18} />,
      tone: "mint",
    },
  ];

  return (
    <article className="panel detail-panel" aria-label="对局个人详情">
      <header className={`match-banner outcome-bg-${match.outcome}`}>
        {detail.mapImage ? (
          <img
            className="match-banner-image"
            src={detail.mapImage}
            alt=""
            referrerPolicy="no-referrer"
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />
        ) : null}
        <div className="match-banner-grid" aria-hidden="true" />
        <div className="match-banner-shade" aria-hidden="true" />

        <div className="match-banner-top">
          <span className={`result-stamp result-stamp-${match.outcome}`}>
            {outcomeLabels[match.outcome]}
          </span>
          <span className="banner-chip">
            <Swords size={13} />
            {detail.modeName}
          </span>
          <span className="banner-chip">
            <Clock size={13} />
            {detail.duration || "时长未知"}
          </span>
        </div>

        <div className="match-banner-main">
          <div className="match-banner-copy">
            <p className="banner-map-label">
              <MapIcon size={14} />
              {detail.mapName}
            </p>
            <h2>{detail.agentName}</h2>
            <p className="banner-agent-english">{detail.agentNameEn}</p>
            <div className="banner-player-line">
              <UserRound size={14} />
              <span>{detail.playerName}</span>
              <i />
              <span>{detail.endedAt || match.playedAt}</span>
            </div>
          </div>

          <div className="match-banner-score">
            <span className="banner-score-label">
              {match.outcome === "win"
                ? "本队胜"
                : match.outcome === "loss"
                  ? "本队负"
                  : "平局"}
            </span>
            <strong>
              <span>{detail.roundsWon}</span>
              <i>:</i>
              <span>{detail.roundsLost}</span>
            </strong>
            <small>
              团队 {detail.teamKills}K / {detail.teamDeaths}D
            </small>
          </div>
        </div>

        <div className="banner-agent-art">
          {detail.agentIcon ? (
            <img
              src={detail.agentIcon}
              alt={`${detail.agentName} 头像`}
              referrerPolicy="no-referrer"
              onError={(event) => {
                event.currentTarget.style.display = "none";
              }}
            />
          ) : (
            <Target size={64} strokeWidth={1.2} />
          )}
        </div>
      </header>

      <div className="detail-content">
        <section className="personal-headline">
          <div className="personal-kda">
            <span className="section-kicker">TARGET PLAYER PERFORMANCE</span>
            <div className="personal-kda-line">
              <strong>{detail.kills}</strong>
              <i>/</i>
              <strong>{detail.deaths}</strong>
              <i>/</i>
              <strong>{detail.assists}</strong>
            </div>
            <div className="personal-kda-meta">
              <span>K / D / A</span>
              <b>KDA {formatNumber(detail.kdaScore, 2)}</b>
              <span className="rank-inline">
                {detail.rankIcon ? (
                  <img
                    src={detail.rankIcon}
                    alt=""
                    referrerPolicy="no-referrer"
                    onError={(event) => {
                      event.currentTarget.style.display = "none";
                    }}
                  />
                ) : (
                  <Shield size={15} />
                )}
                {match.rankPointChange
                  ? `${detail.rankName || "段位"} ${match.rankPointChange}`
                  : detail.rankName || "竞技段位"}
              </span>
            </div>
          </div>

          <div className="personal-headline-tags">
            {detail.performanceRating ? (
              <span className="rating-pill">
                <Medal size={15} />
                表现评级 · {detail.performanceRating}
              </span>
            ) : null}
            {detail.scoreAverage ? (
              <span className="rating-pill rating-pill-muted">
                场均 {formatNumber(detail.scoreAverage)} 分
              </span>
            ) : null}
          </div>
        </section>

        <section className="metric-strip" aria-label="核心个人参数">
          <article className="detail-metric detail-metric-featured">
            <span>战斗评分</span>
            <strong>{formatNumber(detail.score)}</strong>
            <small>本场 SCORE</small>
          </article>
          <article className="detail-metric">
            <span>ADR / 回合均伤</span>
            <strong>{formatNumber(detail.adr, 1)}</strong>
            <small>每回合伤害</small>
          </article>
          <article className="detail-metric">
            <span>KAST</span>
            <strong>{detail.kast || "—"}</strong>
            <small>回合贡献率</small>
          </article>
          <article className="detail-metric">
            <span>精准击败率</span>
            <strong>{detail.headshotKillRate || "—"}</strong>
            <small>击杀爆头占比</small>
          </article>
          <article className="detail-metric">
            <span>表现评分</span>
            <strong>
              {detail.performanceScore !== null
                ? formatNumber(detail.performanceScore)
                : "—"}
            </strong>
            <small>{detail.performanceRating || "表现模型"}</small>
          </article>
          <article className="detail-metric">
            <span>总伤害</span>
            <strong>
              {detail.totalDamage !== null ? formatNumber(detail.totalDamage) : "—"}
            </strong>
            <small>全场累计</small>
          </article>
        </section>

        <TeammatesPanel teammates={detail.teammates} />

        {detail.achievements.length ? (
          <section className="achievement-row" aria-label="本场成就">
            {detail.achievements.map((achievement, index) => (
              <span className="achievement-chip" key={`${achievement.title}-${index}`}>
                {achievement.icon ? (
                  <img
                    src={achievement.icon}
                    alt=""
                    referrerPolicy="no-referrer"
                    onError={(event) => {
                      event.currentTarget.style.display = "none";
                    }}
                  />
                ) : (
                  <Trophy size={16} />
                )}
                <span>
                  <strong>{achievement.title}</strong>
                  <small>{achievement.description}</small>
                </span>
              </span>
            ))}
          </section>
        ) : null}

        <div className="detail-insight-grid">
          <section className="detail-section contribution-section">
            <header className="detail-section-heading">
              <div>
                <p className="section-kicker">MATCH IMPACT</p>
                <h3>高光贡献</h3>
              </div>
              <Activity size={19} />
            </header>
            <div className="contribution-grid">
              {contributions.map((item) => (
                <div
                  className={`contribution-tile contribution-${item.tone}`}
                  key={item.label}
                >
                  <span className="contribution-icon">{item.icon}</span>
                  <strong>{item.value}</strong>
                  <small>{item.label}</small>
                </div>
              ))}
            </div>
          </section>

        </div>

        <RoundStatsPanel
          attack={detail.attack}
          defense={detail.defense}
        />
      </div>
    </article>
  );
}
