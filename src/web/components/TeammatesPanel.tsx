import { BadgeCheck, Target, UsersRound } from "lucide-react";
import type { MatchTeammate } from "../../shared/types";

interface TeammatesPanelProps {
  teammates: MatchTeammate[];
}

function formatNumber(value: number, maximumFractionDigits = 0) {
  return new Intl.NumberFormat("zh-CN", {
    maximumFractionDigits,
  }).format(value);
}

export function TeammatesPanel({ teammates }: TeammatesPanelProps) {
  return (
    <section className="detail-section teammates-section" aria-label="本局队友">
      <header className="detail-section-heading">
        <div>
          <p className="section-kicker">TEAM PERFORMANCE</p>
          <h3>本局队友</h3>
        </div>
        <UsersRound size={19} />
      </header>

      {teammates.length ? (
        <div className="teammates-table-wrap">
          <table className="teammates-table">
            <thead>
              <tr>
                <th scope="col">玩家</th>
                <th scope="col">英雄</th>
                <th scope="col">K / D / A</th>
                <th scope="col">战斗评分</th>
                <th scope="col">回合均伤</th>
                <th scope="col">首杀</th>
              </tr>
            </thead>
            <tbody>
              {teammates.map((teammate) => (
                <tr
                  className={
                    teammate.isWatchlisted ? "is-watchlisted" : undefined
                  }
                  key={teammate.key}
                >
                  <th scope="row">
                    <span className="teammate-name">
                      {teammate.displayName}
                      {teammate.isWatchlisted ? (
                        <span className="teammate-watchlist-badge">
                          <BadgeCheck size={13} />
                          Team Coder 成员
                        </span>
                      ) : null}
                    </span>
                  </th>
                  <td>
                    <span className="teammate-agent">
                      <span className="teammate-agent-icon">
                        {teammate.agentIcon ? (
                          <img
                            alt=""
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            src={teammate.agentIcon}
                            onError={(event) => {
                              event.currentTarget.style.display = "none";
                            }}
                          />
                        ) : (
                          <Target size={16} />
                        )}
                      </span>
                      {teammate.agentName}
                    </span>
                  </td>
                  <td>
                    {teammate.kills} / {teammate.deaths} / {teammate.assists}
                  </td>
                  <td>{formatNumber(teammate.score)}</td>
                  <td>{formatNumber(teammate.averageDamage, 1)}</td>
                  <td>{formatNumber(teammate.firstKills)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="inline-notice">这一场暂未返回队友数据。</div>
      )}
    </section>
  );
}
