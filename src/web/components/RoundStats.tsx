import { BarChart3, ChevronDown, ShieldCheck, Swords } from "lucide-react";
import type { RoundItem, RoundStats } from "../../shared/types";

interface RoundStatsPanelProps {
  rounds: RoundItem[];
  attack: RoundStats | null;
  defense: RoundStats | null;
}

function formatNumber(value: number, maximumFractionDigits = 0) {
  return new Intl.NumberFormat("zh-CN", {
    maximumFractionDigits,
  }).format(value);
}

function SideSummary({
  label,
  side,
  variant,
}: {
  label: string;
  side: RoundStats;
  variant: "attack" | "defense";
}) {
  return (
    <article className={`side-summary side-summary-${variant}`}>
      <div className="side-summary-heading">
        <span className="side-summary-mark">
          {variant === "attack" ? <Swords size={17} /> : <ShieldCheck size={17} />}
        </span>
        <div>
          <span>{label}</span>
          <strong>K/D/A {side.kills} / {side.deaths} / {side.assists}</strong>
        </div>
        <b>{formatNumber(side.kda, 2)}</b>
      </div>
      <div className="side-summary-stats">
        <span>
          <small>总伤害</small>
          <strong>{formatNumber(side.damage)}</strong>
        </span>
        <span>
          <small>回合均伤</small>
          <strong>{formatNumber(side.averageDamage)}</strong>
        </span>
        <span>
          <small>回合数</small>
          <strong>{side.attack ? "进攻" : "防守"}</strong>
        </span>
      </div>
    </article>
  );
}

function RoundChart({ rounds }: { rounds: RoundItem[] }) {
  const chartHeight = 214;
  const chartWidth = Math.max(670, rounds.length * 43 + 70);
  const margin = { top: 24, right: 18, bottom: 38, left: 42 };
  const plotWidth = chartWidth - margin.left - margin.right;
  const plotHeight = chartHeight - margin.top - margin.bottom;
  const maximumDamage = Math.max(1, ...rounds.map((round) => round.damage));
  const slotWidth = plotWidth / Math.max(rounds.length, 1);
  const barWidth = Math.min(24, Math.max(12, slotWidth - 13));
  const baseY = margin.top + plotHeight;
  const gridValues = [1, 0.66, 0.33, 0];

  return (
    <div className="round-chart-scroll">
      <svg
        className="round-chart"
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        width={chartWidth}
        height={chartHeight}
        role="img"
        aria-label="逐回合伤害与胜负柱状图"
      >
        <defs>
          <pattern
            id="chart-hatch"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="6"
              stroke="rgba(255,255,255,.08)"
              strokeWidth="1"
            />
          </pattern>
        </defs>

        {gridValues.map((ratio) => {
          const y = margin.top + plotHeight * ratio;
          const value = Math.round(maximumDamage * (1 - ratio));
          return (
            <g key={ratio}>
              <line
                className="chart-grid-line"
                x1={margin.left}
                x2={chartWidth - margin.right}
                y1={y}
                y2={y}
              />
              <text
                className="chart-axis-label"
                x={margin.left - 9}
                y={y + 4}
                textAnchor="end"
              >
                {value}
              </text>
            </g>
          );
        })}

        {rounds.map((round, index) => {
          const x = margin.left + index * slotWidth + (slotWidth - barWidth) / 2;
          const height = Math.max(3, (round.damage / maximumDamage) * plotHeight);
          const y = baseY - height;
          const centerX = x + barWidth / 2;
          const sideColor = round.attack ? "#79a9ff" : "#f0ba68";
          return (
            <g className="chart-round-group" key={round.roundNumber}>
              <title>
                {`第 ${round.label} 回合 · ${round.won ? "获胜" : "落败"}\n伤害 ${round.damage} · K/D/A ${round.kills}/${round.deaths}/${round.assists}\n${round.attack ? "进攻" : "防守"}方`}
              </title>
              <rect
                className={`chart-bar ${round.won ? "chart-bar-win" : "chart-bar-loss"}`}
                x={x}
                y={y}
                width={barWidth}
                height={height}
                rx={4}
                style={{ animationDelay: `${Math.min(index, 24) * 22}ms` }}
              />
              <rect
                className="chart-bar-depth"
                x={x}
                y={y}
                width={barWidth}
                height={Math.min(18, height)}
                rx={4}
              />
              <circle
                cx={centerX}
                cy={baseY + 12}
                r={3.3}
                fill={sideColor}
                className="chart-side-dot"
              />
              <text
                className="chart-round-label"
                x={centerX}
                y={baseY + 29}
                textAnchor="middle"
              >
                {round.label}
              </text>
            </g>
          );
        })}

        <line
          className="chart-baseline"
          x1={margin.left}
          x2={chartWidth - margin.right}
          y1={baseY + 2}
          y2={baseY + 2}
        />
      </svg>
    </div>
  );
}

export function RoundStatsPanel({
  rounds,
  attack,
  defense,
}: RoundStatsPanelProps) {
  return (
    <section className="detail-section round-section">
      <header className="detail-section-heading">
        <div>
          <p className="section-kicker">ROUND TELEMETRY</p>
          <h3>逐回合表现</h3>
        </div>
        <div className="chart-legend" aria-label="图表图例">
          <span>
            <i className="legend-dot legend-win" />
            获胜
          </span>
          <span>
            <i className="legend-dot legend-loss" />
            落败
          </span>
          <span>
            <i className="legend-dot legend-attack" />
            进攻
          </span>
          <span>
            <i className="legend-dot legend-defense" />
            防守
          </span>
        </div>
      </header>

      {attack || defense ? (
        <div className="side-summary-grid">
          {attack ? (
            <SideSummary label="进攻方" side={attack} variant="attack" />
          ) : null}
          {defense ? (
            <SideSummary label="防守方" side={defense} variant="defense" />
          ) : null}
        </div>
      ) : null}

      {rounds.length ? (
        <>
          <div className="chart-card">
            <div className="chart-card-label">
              <BarChart3 size={16} />
              每回合伤害 · 柱色表示胜负
            </div>
            <RoundChart rounds={rounds} />
          </div>

          <details className="round-table-details" open>
            <summary>
              <span>
                <ChevronDown size={17} />
                逐回合明细
              </span>
              <small>{rounds.length} 回合</small>
            </summary>
            <div className="round-table-wrap">
              <table className="round-table">
                <thead>
                  <tr>
                    <th>回合</th>
                    <th>结果</th>
                    <th>K</th>
                    <th>D</th>
                    <th>A</th>
                    <th>KDA</th>
                    <th>伤害</th>
                    <th>攻防</th>
                  </tr>
                </thead>
                <tbody>
                  {rounds.map((round) => (
                    <tr key={round.roundNumber}>
                      <td>#{round.label}</td>
                      <td>
                        <span
                          className={`round-result ${round.won ? "round-win" : "round-loss"}`}
                        >
                          {round.won ? "胜" : "负"}
                        </span>
                      </td>
                      <td>{round.kills}</td>
                      <td>{round.deaths}</td>
                      <td>{round.assists}</td>
                      <td>{formatNumber(round.kda, 2)}</td>
                      <td>{formatNumber(round.damage)}</td>
                      <td>{round.attack ? "进攻" : "防守"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      ) : (
        <div className="inline-notice">
          这一场暂未返回逐回合数据，当前展示的是记分板中的个人数据。
        </div>
      )}
    </section>
  );
}
