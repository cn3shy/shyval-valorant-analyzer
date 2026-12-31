import { Target } from "lucide-react";
import type { GroupMatch, GroupMatchPlayer } from "../../shared/types";
import { formatMetric, formatSigned, outcomeText } from "./group-export";

interface GroupMatchRecordsProps {
  matches: GroupMatch[];
}

function diffTone(value: number) {
  if (value > 0) {
    return "is-positive";
  }
  if (value < 0) {
    return "is-negative";
  }
  return "";
}

function playerRowClass(player: GroupMatchPlayer) {
  const classes = ["group-match-row"];
  if (!player.participated) {
    classes.push("is-absent");
  }
  if (player.isOpponent) {
    classes.push("is-opponent");
  }
  return classes.join(" ");
}

export function GroupMatchRecords({ matches }: GroupMatchRecordsProps) {
  return (
    <section className="group-records" aria-label="每局明细">
      <header className="group-section-heading">
        <div>
          <p className="section-kicker">MATCH BREAKDOWN</p>
          <h2>每局明细</h2>
        </div>
        <span className="count-badge">{matches.length} 局</span>
      </header>

      <div className="group-match-list">
        {matches.map((match) => (
          <article className="panel group-match-card" key={match.battleId}>
            <header className="group-match-head">
              <div className="group-match-main">
                <span className="group-match-map-icon">
                  {match.mapImage ? (
                    <img
                      alt=""
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      src={match.mapImage}
                      onError={(event) => {
                        event.currentTarget.style.display = "none";
                      }}
                    />
                  ) : (
                    <Target size={20} />
                  )}
                </span>
                <div className="group-match-title">
                  <strong>{match.mapName}</strong>
                  <span>
                    {match.playedAt} · {match.modeName} · {match.participants}/
                    {match.players.length} 人参加
                  </span>
                </div>
              </div>
              <div className="group-match-score" aria-label="回合比分">
                <span>{match.roundsWon}</span>
                <i>:</i>
                <span>{match.roundsLost}</span>
              </div>
            </header>

            <div className="group-table-wrap">
              <table className="group-table group-match-table">
                <thead>
                  <tr>
                    <th scope="col">玩家</th>
                    <th scope="col">英雄</th>
                    <th scope="col">结果</th>
                    <th scope="col">K / D / A</th>
                    <th scope="col">正负值</th>
                    <th scope="col">战斗评分</th>
                    <th scope="col">表现评分</th>
                    <th scope="col">回合均伤</th>
                    <th scope="col">首杀</th>
                  </tr>
                </thead>
                <tbody>
                  {match.players.map((player) => (
                    <tr className={playerRowClass(player)} key={player.key}>
                      <th scope="row">
                        <span className="group-player-name">
                          {player.displayName}
                        </span>
                        {player.isOpponent ? (
                          <span className="group-opponent-tag">对手</span>
                        ) : null}
                      </th>
                      {player.participated ? (
                        <>
                          <td>
                            <span className="group-agent">
                              <span className="group-agent-icon">
                                {player.agentIcon ? (
                                  <img
                                    alt=""
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                    src={player.agentIcon}
                                    onError={(event) => {
                                      event.currentTarget.style.display = "none";
                                    }}
                                  />
                                ) : (
                                  <Target size={15} />
                                )}
                              </span>
                              {player.agentName || "未知英雄"}
                            </span>
                          </td>
                          <td>
                            <span
                              className={`group-result group-result-${player.result ?? "none"}`}
                            >
                              {player.result ? outcomeText[player.result] : "—"}
                            </span>
                          </td>
                          <td>
                            {player.kills} / {player.deaths} / {player.assists}
                          </td>
                          <td className={diffTone(player.killDeathDiff)}>
                            {formatSigned(player.killDeathDiff)}
                          </td>
                          <td>{formatMetric(player.score)}</td>
                          <td>
                            {player.performanceScore !== null
                              ? formatMetric(player.performanceScore, 1)
                              : "—"}
                            {player.performanceRating ? (
                              <span className="group-rating">
                                {player.performanceRating}
                              </span>
                            ) : null}
                          </td>
                          <td>{formatMetric(player.adr, 1)}</td>
                          <td>{formatMetric(player.firstKills)}</td>
                        </>
                      ) : (
                        <td className="group-absent-cell" colSpan={8}>
                          未参加
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
