import {
  ArrowDownRight,
  ArrowUpRight,
  Minus,
  Shield,
  Sparkles,
  Target,
  Trophy,
} from "lucide-react";
import type { MatchListItem, MatchOutcome } from "../../shared/types";

interface MatchListProps {
  matches: MatchListItem[];
  selectedBattleId: string | null;
  onSelect: (battleId: string) => void;
  teamCoderFilter: boolean;
}

const outcomeText: Record<MatchOutcome, string> = {
  win: "胜利",
  loss: "失败",
  draw: "平局",
};

function formatScore(score: number) {
  return new Intl.NumberFormat("zh-CN").format(score);
}

export function MatchList({
  matches,
  selectedBattleId,
  onSelect,
  teamCoderFilter,
}: MatchListProps) {
  const validCount = matches.filter(
    (match) => match.watchlistTeammates.length > 0,
  ).length;

  return (
    <aside className="panel match-panel" aria-label="竞技对局列表">
      <header className="match-panel-header">
        <div>
          <p className="section-kicker">MATCH ARCHIVE</p>
          <h2>竞技对局</h2>
        </div>
        <span className="count-badge">
          {teamCoderFilter
            ? `${validCount} 有效 / ${matches.length} 场`
            : `${matches.length} 场`}
        </span>
      </header>

      <div className="match-list" role="list">
        {matches.map((match, index) => {
          const selected = match.battleId === selectedBattleId;
          const filteredOut =
            teamCoderFilter && match.watchlistTeammates.length === 0;
          const matchTitle = filteredOut
            ? "未检测到 Watchlist 队友，已按 Team Coder 过滤作废"
            : match.watchlistTeammates.length
              ? `Watchlist 队友：${match.watchlistTeammates.join("、")}`
              : undefined;
          return (
            <button
              className={`match-item match-${match.outcome}${selected ? " is-selected" : ""}${filteredOut ? " is-filtered-out" : ""}`}
              type="button"
              role="listitem"
              key={match.battleId}
              disabled={filteredOut}
              onClick={() => {
                if (!filteredOut) onSelect(match.battleId);
              }}
              aria-pressed={selected}
              title={matchTitle}
              style={{ animationDelay: `${Math.min(index, 9) * 32}ms` }}
            >
              <span className="match-result-rail" aria-hidden="true" />
              <span className="match-index">{String(index + 1).padStart(2, "0")}</span>

              <span className="match-agent">
                <span className="match-agent-image">
                  {match.agentIcon ? (
                    <img
                      src={match.agentIcon}
                      alt=""
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={(event) => {
                        event.currentTarget.style.display = "none";
                      }}
                    />
                  ) : (
                    <Target size={21} />
                  )}
                </span>
                <span className="match-main">
                  <span className="match-title-row">
                    <strong className={`outcome outcome-${match.outcome}`}>
                      {outcomeText[match.outcome]}
                    </strong>
                    <span className="match-map">{match.mapName}</span>
                    {filteredOut ? (
                      <span className="match-filter-tag">无 Watchlist 队友</span>
                    ) : null}
                  </span>
                  <span className="match-sub">
                    {match.agentName} · {match.playedAt}
                  </span>
                </span>
              </span>

              <span className="match-numbers">
                <span className="match-kda">
                  <strong>{match.kda}</strong>
                  <small>K/D/A</small>
                </span>
                <span className="match-side">
                  <span className="match-round-score">
                    {match.roundWon}:{match.roundLost}
                  </span>
                  <span className="match-score">
                    {formatScore(match.score)} 分
                  </span>
                </span>
              </span>

              <span className="match-foot">
                <span>
                  {match.rankPointChange ? (
                    match.rankPointChange.trim().startsWith("+") ? (
                      <ArrowUpRight size={13} />
                    ) : match.rankPointChange.trim().startsWith("-") ? (
                      <ArrowDownRight size={13} />
                    ) : (
                      <Minus size={13} />
                    )
                  ) : (
                    <Shield size={13} />
                  )}
                  {match.rankPointChange || match.performanceRating || "竞技记录"}
                </span>
                <span>
                  {match.hasHighlight ? (
                    <>
                      <Sparkles size={13} />
                      高光
                    </>
                  ) : match.achievements.length ? (
                    <>
                      <Trophy size={13} />
                      {match.achievements[0]}
                    </>
                  ) : (
                    <>
                      <Target size={13} />
                      个人数据
                    </>
                  )}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
