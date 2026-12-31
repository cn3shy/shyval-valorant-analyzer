import type { GroupReportPlayer } from "../../shared/types";
import {
  avgKillDeathDiff,
  formatAvgDiff,
  formatMetric,
  formatSigned,
} from "./group-export";

interface GroupSummaryTableProps {
  players: GroupReportPlayer[];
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

export function GroupSummaryTable({ players }: GroupSummaryTableProps) {
  const sortedPlayers = [...players].sort((left, right) => {
    const leftDiff = avgKillDeathDiff(left.summary);
    const rightDiff = avgKillDeathDiff(right.summary);
    return (
      (rightDiff ?? Number.NEGATIVE_INFINITY) -
      (leftDiff ?? Number.NEGATIVE_INFINITY)
    );
  });

  return (
    <section className="panel group-summary-panel" aria-label="玩家数据汇总">
      <header className="group-section-heading">
        <div>
          <p className="section-kicker">PLAYER SUMMARY</p>
          <h2>玩家汇总</h2>
        </div>
      </header>

      <div className="group-table-wrap">
        <table className="group-table group-summary-table">
          <thead>
            <tr className="group-head-row">
              <th rowSpan={2} scope="col">
                玩家
              </th>
              <th colSpan={6} scope="colgroup">
                场均
              </th>
              <th colSpan={6} scope="colgroup">
                总体
              </th>
            </tr>
            <tr>
              <th scope="col">场均正负值</th>
              <th scope="col">场均 K/D/A</th>
              <th scope="col">场均战斗评分</th>
              <th scope="col">场均表现评分</th>
              <th scope="col">回合均伤</th>
              <th scope="col">场均首杀</th>
              <th scope="col">场次</th>
              <th scope="col">胜-负</th>
              <th scope="col">胜率</th>
              <th scope="col">正负值</th>
              <th scope="col">总 K/D/A</th>
              <th scope="col">KDA</th>
            </tr>
          </thead>
          <tbody>
            {sortedPlayers.map((player) => {
              const summary = player.summary;
              return (
                <tr key={player.key}>
                  <th scope="row">
                    <span className="group-player-name">
                      {player.displayName}
                    </span>
                    {player.error ? (
                      <span className="group-player-warning">
                        {player.error}
                      </span>
                    ) : null}
                  </th>
                  <td className={diffTone(summary.killDeathDiff)}>
                    {formatAvgDiff(avgKillDeathDiff(summary))}
                  </td>
                  <td>
                    {formatMetric(summary.avgKills, 1)}/
                    {formatMetric(summary.avgDeaths, 1)}/
                    {formatMetric(summary.avgAssists, 1)}
                  </td>
                  <td>{formatMetric(summary.avgScore, 1)}</td>
                  <td>{formatMetric(summary.avgPerformanceScore, 1)}</td>
                  <td>{formatMetric(summary.avgAdr, 1)}</td>
                  <td>{formatMetric(summary.avgFirstKills, 1)}</td>
                  <td>{summary.matches}</td>
                  <td>
                    {summary.wins}-{summary.losses}
                    {summary.draws ? `-${summary.draws}` : ""}
                  </td>
                  <td>{formatMetric(summary.winRate, 1)}%</td>
                  <td className={diffTone(summary.killDeathDiff)}>
                    {formatSigned(summary.killDeathDiff)}
                  </td>
                  <td>
                    {summary.totalKills}/{summary.totalDeaths}/
                    {summary.totalAssists}
                  </td>
                  <td>{summary.kda.toFixed(2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
