import { ShieldCheck, Swords } from "lucide-react";
import type { RoundStats } from "../../shared/types";

interface RoundStatsPanelProps {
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

export function RoundStatsPanel({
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

      {!attack && !defense ? (
        <div className="inline-notice">
          这一场暂未返回逐回合数据，当前展示的是记分板中的个人数据。
        </div>
      ) : null}
    </section>
  );
}
