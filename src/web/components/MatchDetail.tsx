import { useState } from "react";
import {
  Activity,
  Award,
  Check,
  Clipboard,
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

function parsePercent(value: string | null, fallback: number) {
  if (!value) return fallback;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function percentageOf(part: number, total: number) {
  if (!total) return 0;
  return (part / total) * 100;
}

export function MatchDetail({ detail }: MatchDetailProps) {
  const [copied, setCopied] = useState(false);
  const { match } = detail;
  const totalShots = detail.headShots + detail.bodyShots + detail.legShots;
  const headPercent = parsePercent(
    detail.headshotRate,
    percentageOf(detail.headShots, totalShots),
  );
  const bodyPercent = parsePercent(
    detail.bodyShotRate,
    percentageOf(detail.bodyShots, totalShots),
  );
  const legPercent = parsePercent(
    detail.legShotRate,
    percentageOf(detail.legShots, totalShots),
  );
  const hits = Math.max(
    detail.headShots + detail.bodyShots + detail.legShots,
    1,
  );
  const headWidth = (detail.headShots / hits) * 100;
  const bodyWidth = (detail.bodyShots / hits) * 100;
  const legWidth = Math.max(0, 100 - headWidth - bodyWidth);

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

  async function copyParameters() {
    const text = JSON.stringify(
      Object.fromEntries(detail.parameters.map((item) => [item.key, item.value])),
      null,
      2,
    );
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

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

          <section className="detail-section hit-section">
            <header className="detail-section-heading">
              <div>
                <p className="section-kicker">HIT PROFILE</p>
                <h3>命中分布</h3>
              </div>
              <Crosshair size={19} />
            </header>

            <div className="hit-total">
              <strong>{totalShots}</strong>
              <span>总命中数</span>
              <small>
                经济值 {detail.economy !== null ? formatNumber(detail.economy) : "—"}
              </small>
            </div>
            <div className="hit-segments" aria-label="头部、身体、腿部命中占比">
              <span
                className="hit-segment hit-head"
                style={{ width: `${headWidth}%` }}
              />
              <span
                className="hit-segment hit-body"
                style={{ width: `${bodyWidth}%` }}
              />
              <span
                className="hit-segment hit-leg"
                style={{ width: `${legWidth}%` }}
              />
            </div>
            <div className="hit-list">
              <div>
                <span>
                  <i className="hit-dot hit-dot-head" />
                  头部
                </span>
                <strong>{detail.headShots}</strong>
                <small>{formatNumber(headPercent, 1)}%</small>
              </div>
              <div>
                <span>
                  <i className="hit-dot hit-dot-body" />
                  身体
                </span>
                <strong>{detail.bodyShots}</strong>
                <small>{formatNumber(bodyPercent, 1)}%</small>
              </div>
              <div>
                <span>
                  <i className="hit-dot hit-dot-leg" />
                  腿部
                </span>
                <strong>{detail.legShots}</strong>
                <small>{formatNumber(legPercent, 1)}%</small>
              </div>
            </div>
            <div className="hit-footnote">
              <Award size={14} />
              命中比例为实际命中部位占比；精准击败率按击杀事件计算。
            </div>
          </section>
        </div>

        <RoundStatsPanel
          attack={detail.attack}
          defense={detail.defense}
          rounds={detail.rounds}
        />

        <details className="parameter-details">
          <summary>
            <span>
              <Clipboard size={17} />
              完整个人参数
            </span>
            <small>{detail.parameters.length} 项接口字段</small>
          </summary>
          <div className="parameter-toolbar">
            <p>仅展示目标玩家本场字段，不包含登录凭证或内部场景令牌。</p>
            <button className="button button-quiet" type="button" onClick={copyParameters}>
              {copied ? <Check size={15} /> : <Clipboard size={15} />}
              {copied ? "已复制" : "复制 JSON"}
            </button>
          </div>
          <dl className="parameter-grid">
            {detail.parameters.map((parameter) => (
              <div key={parameter.key}>
                <dt>
                  <code>{parameter.key}</code>
                  <span>{parameter.label}</span>
                </dt>
                <dd>
                  {typeof parameter.value === "boolean"
                    ? parameter.value
                      ? "是"
                      : "否"
                    : parameter.value ?? "—"}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
    </article>
  );
}
