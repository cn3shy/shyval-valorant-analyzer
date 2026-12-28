import { useMemo, useState } from "react";
import { BarChart3, Radar as RadarIcon } from "lucide-react";
import type {
  PlayerOption,
  PlayerProfile,
  SixDimComparison,
  SixDimStats,
} from "../../shared/types";

type RadarAxisKey = "acs" | "kpr" | "opr" | "apr" | "aur" | "spr";

interface RadarAxis {
  key: RadarAxisKey;
  code: string;
  label: string;
  max: number;
  digits: number;
}

const radarAxes: RadarAxis[] = [
  { key: "acs", code: "ACS", label: "战斗评分", max: 300, digits: 1 },
  { key: "opr", code: "OPR", label: "回合首杀", max: 0.25, digits: 2 },
  { key: "apr", code: "APR", label: "回合助攻", max: 0.5, digits: 2 },
  { key: "aur", code: "AUR", label: "回合伤害", max: 200, digits: 1 },
  { key: "spr", code: "SPR", label: "回合存活", max: 0.5, digits: 2 },
  { key: "kpr", code: "KPR", label: "回合击杀", max: 1, digits: 2 },
];

const seriesColors = [
  "#338ced",
  "#e76624",
  "#00a888",
  "#d28e05",
  "#e24d8b",
  "#0aac23",
  "#9887ef",
  "#eb6263",
  "#2b9ccf",
  "#b56b42",
  "#d05b9e",
  "#82a622",
];

const fallbackSeriesColor = "#f1ba68";
const singleRadarColor = "#f1ba68";

const RADAR_CX = 240;
const RADAR_CY = 190;
const RADAR_RADIUS = 112;
const RADAR_LABEL_RADIUS = 150;
const RADAR_RINGS = [0.25, 0.5, 0.75, 1];

const radarFootnote =
  "ACS 战斗评分、AUR 回合伤害、KPR 回合击杀、OPR 回合首杀、APR 回合助攻、SPR 回合存活均按回合数加权汇总，其中 OPR、AUR 来自逐场记分板；各轴按参考上限归一化：ACS 300 · KPR 1.00 · OPR 0.25 · APR 0.50 · AUR 200 · SPR 0.50。";

interface RadarSeries {
  key: string;
  displayName: string;
  color: string;
  sixDim: SixDimStats | null;
  error: string | null;
  isLoading: boolean;
}

type RadarPlotItem = RadarSeries & { sixDim: SixDimStats };

function normalizeKey(value: string) {
  return value.trim().toLocaleLowerCase("zh-CN");
}

function radarPoint(angleDegrees: number, radius: number) {
  const radians = (angleDegrees * Math.PI) / 180;
  return {
    x: RADAR_CX + Math.cos(radians) * radius,
    y: RADAR_CY + Math.sin(radians) * radius,
  };
}

function radarPolygonPoints(ratios: number[]) {
  return ratios
    .map((ratio, index) => {
      const point = radarPoint(-90 + index * 60, RADAR_RADIUS * ratio);
      return `${point.x.toFixed(2)},${point.y.toFixed(2)}`;
    })
    .join(" ");
}

function formatRadarValue(value: number, digits: number) {
  return value.toFixed(digits);
}

function seriesRatios(stats: SixDimStats) {
  return radarAxes.map((axis) =>
    Math.max(0, Math.min(1, stats[axis.key] / axis.max)),
  );
}

function seriesColor(index: number) {
  return seriesColors[index] ?? fallbackSeriesColor;
}

function RadarPlot({
  items,
  activeKey,
  activeStats,
  activeLabel,
  dimOthers,
  ariaLabel,
}: {
  items: RadarPlotItem[];
  activeKey: string | null;
  activeStats: SixDimStats | null;
  activeLabel: string;
  dimOthers: boolean;
  ariaLabel: string;
}) {
  const activeItem =
    activeKey !== null
      ? items.find((item) => item.key === activeKey) ?? null
      : null;
  const ordered = activeItem
    ? [...items.filter((item) => item.key !== activeItem.key), activeItem]
    : items;

  return (
    <svg
      aria-label={ariaLabel}
      className="radar-svg"
      role="img"
      viewBox="0 0 480 390"
    >
      <title>{ariaLabel}</title>
      <desc>
        {activeLabel && activeStats
          ? `${activeLabel}：${radarAxes
              .map(
                (axis) =>
                  `${axis.code} ${axis.label} ${formatRadarValue(activeStats[axis.key], axis.digits)}`,
              )
              .join("，")}`
          : "暂无雷达数据"}
      </desc>
      {RADAR_RINGS.map((ratio) => (
        <polygon
          className={`radar-ring${ratio === 1 ? " radar-ring-outer" : ""}`}
          key={ratio}
          points={radarPolygonPoints(radarAxes.map(() => ratio))}
        />
      ))}
      {radarAxes.map((axis, index) => {
        const tip = radarPoint(-90 + index * 60, RADAR_RADIUS);
        return (
          <line
            className="radar-spoke"
            key={`spoke-${axis.key}`}
            x1={RADAR_CX}
            x2={tip.x}
            y1={RADAR_CY}
            y2={tip.y}
          />
        );
      })}
      {ordered.map((item) => {
        const active = activeItem !== null && item.key === activeItem.key;
        return (
          <polygon
            className={`radar-shape${active ? " is-active" : ""}`}
            fill={item.color}
            key={`shape-${item.key}`}
            opacity={active ? 1 : dimOthers ? 0.22 : 0.82}
            points={radarPolygonPoints(seriesRatios(item.sixDim))}
            stroke={item.color}
          />
        );
      })}
      {activeItem && activeStats
        ? radarAxes.map((axis, index) => {
            const ratio = Math.max(
              0,
              Math.min(1, activeStats[axis.key] / axis.max),
            );
            const point = radarPoint(-90 + index * 60, RADAR_RADIUS * ratio);
            return (
              <circle
                className="radar-point"
                cx={point.x}
                cy={point.y}
                fill={activeItem.color}
                key={`point-${axis.key}`}
                r={4.5}
              >
                <title>
                  {axis.code} {axis.label}{" "}
                  {formatRadarValue(activeStats[axis.key], axis.digits)}
                </title>
              </circle>
            );
          })
        : null}
      {radarAxes.map((axis, index) => {
        const anchorPoint = radarPoint(-90 + index * 60, RADAR_LABEL_RADIUS);
        const isTop = index === 0;
        const isBottom = index === 3;
        const isRight = index === 1 || index === 2;
        const textAnchor =
          isTop || isBottom ? "middle" : isRight ? "start" : "end";
        const labelX = isTop || isBottom ? RADAR_CX : anchorPoint.x;
        const labelY = isTop
          ? anchorPoint.y - 10
          : isBottom
            ? anchorPoint.y - 8
            : anchorPoint.y - 4;
        return (
          <g className="radar-axis-label" key={`label-${axis.key}`}>
            <text
              className="radar-label-code"
              textAnchor={textAnchor}
              x={labelX}
              y={labelY}
            >
              {axis.code} {axis.label}
            </text>
            <text
              className="radar-label-value"
              textAnchor={textAnchor}
              x={labelX}
              y={labelY + 20}
            >
              {activeStats
                ? formatRadarValue(activeStats[axis.key], axis.digits)
                : "—"}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function RadarValues({ stats }: { stats: SixDimStats }) {
  return (
    <div className="radar-values" role="list" aria-label="雷达数据明细">
      {radarAxes.map((axis) => (
        <div className="radar-value-item" key={axis.key} role="listitem">
          <div className="radar-value-name">
            <strong>{axis.code}</strong>
            <span>{axis.label}</span>
          </div>
          <span className="radar-value-number">
            {formatRadarValue(stats[axis.key], axis.digits)}
          </span>
        </div>
      ))}
    </div>
  );
}

export function RadarCard({
  player,
  sixDim,
  matchLimit,
}: {
  player: PlayerProfile;
  sixDim: SixDimStats | null;
  matchLimit: number;
}) {
  const items: RadarPlotItem[] = sixDim
    ? [
        {
          key: player.key,
          displayName: player.displayName,
          color: singleRadarColor,
          sixDim,
          error: null,
          isLoading: false,
        },
      ]
    : [];

  return (
    <section className="radar-card" aria-label="雷达图">
      <header className="section-heading">
        <div>
          <span className="section-index">01</span>
          <div>
            <p className="section-kicker">RADAR PROFILE</p>
            <h2>雷达图</h2>
          </div>
        </div>
        <RadarIcon size={21} />
      </header>
      {sixDim ? (
        <div className="radar-body">
          <div className="radar-visual">
            <RadarPlot
              activeKey={player.key}
              activeLabel={player.displayName}
              activeStats={sixDim}
              ariaLabel={`${player.displayName} 雷达图`}
              dimOthers={false}
              items={items}
            />
            <p className="radar-caption">
              当前查看：{player.displayName} · 最近 {sixDim.matches} 场 /{" "}
              {sixDim.rounds} 回合
            </p>
          </div>
          <div className="radar-panel">
            <div className="radar-active-head">
              <span
                aria-hidden="true"
                className="radar-player-swatch"
                style={{ background: singleRadarColor }}
              />
              <div>
                <strong>{player.displayName}</strong>
                <span>当前查看玩家</span>
              </div>
            </div>
            <RadarValues stats={sixDim} />
          </div>
        </div>
      ) : (
        <p className="muted-copy">暂无足够数据生成雷达图。</p>
      )}
      <p className="radar-footnote">
        {radarFootnote}
        统计口径为当前查询出的全部竞技对局（最多 {matchLimit} 场）。
      </p>
    </section>
  );
}

export function ResidentRadarCard({
  players,
  comparison,
  comparisonLoading,
  comparisonError,
  matchLimit,
  teamCoderFilter,
}: {
  players: PlayerOption[];
  comparison: SixDimComparison | null;
  comparisonLoading: boolean;
  comparisonError: unknown;
  matchLimit: number;
  teamCoderFilter: boolean;
}) {
  const [hiddenKeys, setHiddenKeys] = useState<Set<string>>(() => new Set());
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const series = useMemo<RadarSeries[]>(() => {
    const comparisonByKey = new Map(
      (comparison?.players ?? []).map((item) => [normalizeKey(item.key), item]),
    );
    const result: RadarSeries[] = [];
    const seen = new Set<string>();

    players.forEach((player, index) => {
      const norm = normalizeKey(player.key);
      if (seen.has(norm)) {
        return;
      }
      seen.add(norm);
      const entry = comparisonByKey.get(norm);
      const stats = entry
        ? teamCoderFilter
          ? entry.teamCoderSixDim
          : entry.sixDim
        : null;
      result.push({
        key: player.key,
        displayName: player.displayName,
        color: seriesColor(index),
        sixDim: stats,
        error:
          entry && !stats && teamCoderFilter && entry.sixDim
            ? "Team Coder 过滤后无有效对局"
            : entry?.error ?? null,
        isLoading: !entry && comparisonLoading,
      });
    });

    for (const entry of comparison?.players ?? []) {
      const norm = normalizeKey(entry.key);
      if (seen.has(norm)) {
        continue;
      }
      seen.add(norm);
      const stats = teamCoderFilter ? entry.teamCoderSixDim : entry.sixDim;
      result.push({
        key: entry.key,
        displayName: entry.displayName,
        color: seriesColor(result.length),
        sixDim: stats,
        error:
          !stats && teamCoderFilter && entry.sixDim
            ? "Team Coder 过滤后无有效对局"
            : entry.error,
        isLoading: false,
      });
    }

    return result;
  }, [comparison, comparisonLoading, players, teamCoderFilter]);

  const selectable = series.filter(
    (item): item is RadarPlotItem => item.sixDim !== null,
  );
  const visible = selectable.filter(
    (item) => !hiddenKeys.has(normalizeKey(item.key)),
  );
  const hoveredNorm = hoveredKey === null ? null : normalizeKey(hoveredKey);
  const activeSeries =
    (hoveredNorm
      ? visible.find((item) => normalizeKey(item.key) === hoveredNorm)
      : undefined) ??
    visible[0] ??
    null;
  const activeNorm = activeSeries ? normalizeKey(activeSeries.key) : null;
  const activeKey = activeSeries?.key ?? null;
  const activeStats = activeSeries?.sixDim ?? null;
  const isHovering = hoveredNorm !== null && hoveredNorm === activeNorm;

  function togglePlayer(key: string) {
    const norm = normalizeKey(key);
    setHiddenKeys((current) => {
      const next = new Set(current);
      if (next.has(norm)) {
        next.delete(norm);
      } else {
        next.add(norm);
      }
      return next;
    });
  }

  function showAll() {
    setHiddenKeys(new Set());
  }

  function hideAll() {
    setHiddenKeys(new Set(selectable.map((item) => normalizeKey(item.key))));
  }

  const emptyMessage =
    comparisonLoading && selectable.length === 0
      ? "正在汇总常驻玩家雷达数据…"
      : comparisonError && selectable.length === 0
        ? "常驻玩家雷达数据加载失败。"
        : selectable.length > 0
          ? "已隐藏全部玩家，点击图例重新显示。"
          : "暂无可对比的玩家数据。";

  return (
    <section className="radar-card" aria-label="常驻玩家雷达图">
      <header className="landing-section-heading radar-landing-heading">
        <div>
          <p className="section-kicker">RESIDENT RADAR</p>
          <h2>雷达图</h2>
        </div>
        <RadarIcon size={21} />
      </header>

      <div className="radar-body">
        <div className="radar-visual">
          <RadarPlot
            activeKey={activeKey}
            activeLabel={activeSeries?.displayName ?? ""}
            activeStats={activeStats}
            ariaLabel={`常驻玩家雷达图，当前显示 ${visible.length} 位玩家`}
            dimOthers={isHovering}
            items={visible}
          />
          <p className="radar-caption">
            {activeSeries && activeStats
              ? `当前高亮：${activeSeries.displayName} · 最近 ${activeStats.matches} 场 / ${activeStats.rounds} 回合`
              : "悬停图例高亮对应玩家，点击图例隐藏或显示对比"}
          </p>
        </div>

        <div className="radar-panel">
          {activeSeries && activeStats ? null : (
            <p className="radar-empty">{emptyMessage}</p>
          )}

          <div className="radar-legend-head">
            <span>常驻玩家对比</span>
            <div className="radar-legend-tools">
              <span className="radar-legend-status">
                {comparisonLoading
                  ? "正在汇总…"
                  : `显示 ${visible.length} / ${selectable.length} 位`}
              </span>
              <button
                className="radar-mini-button"
                disabled={
                  selectable.length === 0 ||
                  visible.length === selectable.length
                }
                onClick={showAll}
                type="button"
              >
                全选
              </button>
              <button
                className="radar-mini-button"
                disabled={visible.length === 0}
                onClick={hideAll}
                type="button"
              >
                全部隐藏
              </button>
            </div>
          </div>
          {comparisonError ? (
            <p className="radar-error">
              常驻玩家雷达数据加载失败，当前仅展示已获取的玩家。
            </p>
          ) : null}
          <div className="radar-player-legend" aria-label="常驻玩家图例">
            {series.map((item) => {
              const norm = normalizeKey(item.key);
              const hasData = item.sixDim !== null;
              const isHidden = hasData && hiddenKeys.has(norm);
              const isActive = hasData && !isHidden && norm === activeNorm;
              return (
                <button
                  aria-pressed={hasData ? !isHidden : undefined}
                  className={`radar-player-button${isActive ? " is-active" : ""}${
                    isHidden ? " is-hidden" : ""
                  }${hasData ? "" : " is-unavailable"}`}
                  disabled={!hasData}
                  key={item.key}
                  onBlur={() => setHoveredKey(null)}
                  onClick={() => {
                    if (!hasData) return;
                    if (isHidden) {
                      setHoveredKey(item.key);
                    } else if (hoveredNorm === norm) {
                      setHoveredKey(null);
                    }
                    togglePlayer(item.key);
                  }}
                  onFocus={() => {
                    if (hasData && !isHidden) setHoveredKey(item.key);
                  }}
                  onMouseEnter={() => {
                    if (hasData && !isHidden) setHoveredKey(item.key);
                  }}
                  onMouseLeave={() => setHoveredKey(null)}
                  title={
                    item.error ??
                    (hasData
                      ? `${item.displayName}：点击${isHidden ? "显示" : "隐藏"}`
                      : `${item.displayName}：暂无数据`)
                  }
                  type="button"
                >
                  <span
                    aria-hidden="true"
                    className="radar-player-swatch"
                    style={{ background: item.color }}
                  />
                  <span className="radar-player-name">{item.displayName}</span>
                  {item.isLoading ? (
                    <span className="radar-player-meta">加载中</span>
                  ) : !hasData ? (
                    <span className="radar-player-meta">无数据</span>
                  ) : isHidden ? (
                    <span className="radar-player-meta">已隐藏</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <details className="radar-details">
        <summary>查看全部玩家雷达数值</summary>
        <div className="radar-table-wrap">
          <table aria-label="全部玩家雷达数值" className="radar-table">
            <thead>
              <tr>
                <th scope="col">玩家</th>
                {radarAxes.map((axis) => (
                  <th key={axis.key} scope="col">
                    {axis.code}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {series.map((item) => (
                <tr
                  className={
                    normalizeKey(item.key) === activeNorm
                      ? "is-current"
                      : undefined
                  }
                  key={item.key}
                  title={item.error ?? undefined}
                >
                  <th scope="row">
                    <span
                      aria-hidden="true"
                      className="radar-player-swatch"
                      style={{ background: item.color }}
                    />
                    {item.displayName}
                  </th>
                  {radarAxes.map((axis) => (
                    <td key={axis.key}>
                      {item.sixDim
                        ? formatRadarValue(item.sixDim[axis.key], axis.digits)
                        : item.isLoading
                          ? "…"
                          : "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <p className="radar-footnote">
        {radarFootnote}
        {teamCoderFilter
          ? "当前已开启 Team Coder 过滤，仅统计队友中包含至少 1 名 Watchlist 玩家的对局。"
          : ""}
        点击图例可隐藏或显示对应玩家，悬停或聚焦图例可高亮查看数值；统计口径为各玩家当前查询出的全部竞技对局（最多{" "}
        {matchLimit} 场），无数据玩家置灰不可选。
      </p>
    </section>
  );
}

interface TeamCoderRatioRow {
  key: string;
  displayName: string;
  color: string;
  error: string | null;
  isLoading: boolean;
  ratio: number | null;
  validMatches: number | null;
  totalMatches: number | null;
}

export function TeamCoderRatioCard({
  players,
  comparison,
  comparisonLoading,
  comparisonError,
}: {
  players: PlayerOption[];
  comparison: SixDimComparison | null;
  comparisonLoading: boolean;
  comparisonError: unknown;
}) {
  const rows = useMemo<TeamCoderRatioRow[]>(() => {
    const comparisonByKey = new Map(
      (comparison?.players ?? []).map((item) => [normalizeKey(item.key), item]),
    );
    const result: TeamCoderRatioRow[] = [];
    const seen = new Set<string>();

    const pushRow = (
      key: string,
      displayName: string,
      color: string,
      entry: SixDimComparison["players"][number] | undefined,
      isLoading: boolean,
    ) => {
      const validMatches = entry?.teamCoderValidMatches ?? null;
      const totalMatches = entry?.totalMatches ?? null;
      const ratio =
        validMatches !== null && totalMatches !== null && totalMatches > 0
          ? validMatches / totalMatches
          : null;
      result.push({
        key,
        displayName,
        color,
        error: entry?.error ?? null,
        isLoading,
        ratio,
        validMatches,
        totalMatches,
      });
    };

    players.forEach((player, index) => {
      const norm = normalizeKey(player.key);
      if (seen.has(norm)) {
        return;
      }
      seen.add(norm);
      pushRow(
        player.key,
        player.displayName,
        seriesColor(index),
        comparisonByKey.get(norm),
        !comparisonByKey.has(norm) && comparisonLoading,
      );
    });

    for (const entry of comparison?.players ?? []) {
      const norm = normalizeKey(entry.key);
      if (seen.has(norm)) {
        continue;
      }
      seen.add(norm);
      pushRow(
        entry.key,
        entry.displayName,
        seriesColor(result.length),
        entry,
        false,
      );
    }

    return result.sort((left, right) => {
      if (left.ratio !== null && right.ratio !== null) {
        if (right.ratio !== left.ratio) {
          return right.ratio - left.ratio;
        }
        const validDiff =
          (right.validMatches ?? 0) - (left.validMatches ?? 0);
        if (validDiff !== 0) {
          return validDiff;
        }
        const totalDiff =
          (right.totalMatches ?? 0) - (left.totalMatches ?? 0);
        if (totalDiff !== 0) {
          return totalDiff;
        }
      } else if (left.ratio !== null) {
        return -1;
      } else if (right.ratio !== null) {
        return 1;
      }
      return left.displayName.localeCompare(right.displayName, "zh-CN");
    });
  }, [comparison, comparisonLoading, players]);

  return (
    <section
      className="team-coder-ratio-card"
      aria-label="Team Coder 有效场数占比"
    >
      <header className="landing-section-heading team-coder-ratio-heading">
        <div>
          <p className="section-kicker">TEAM CODER RATIO</p>
          <h2>Team Coder 有效场数占比</h2>
        </div>
        <BarChart3 size={21} />
      </header>
      <p className="team-coder-ratio-intro">
        有效场数 / 当前查询总场数，按占比倒序排列。
      </p>
      {comparisonError ? (
        <p className="radar-error">
          常驻玩家数据加载失败，当前仅展示已获取的玩家。
        </p>
      ) : null}
      {rows.length ? (
        <ol className="radar-ratio-list">
          {rows.map((item) => {
            const hasCounts =
              item.totalMatches !== null && item.validMatches !== null;
            const countLabel = item.isLoading
              ? "加载中…"
              : hasCounts
                ? `${item.validMatches ?? 0}/${item.totalMatches ?? 0} 场`
                : item.error
                  ? "无数据"
                  : "—";
            const percent =
              item.ratio === null
                ? null
                : Math.round(item.ratio * 1000) / 10;
            const percentLabel = item.isLoading
              ? "…"
              : percent === null
                ? "—"
                : `${percent}%`;
            const width =
              percent === null ? 0 : Math.max(0, Math.min(100, percent));
            return (
              <li className="radar-ratio-row" key={item.key}>
                <span
                  aria-hidden="true"
                  className="radar-player-swatch"
                  style={{ background: item.color }}
                />
                <span className="radar-ratio-copy">
                  <span className="radar-ratio-name">{item.displayName}</span>
                  <span className="radar-ratio-count">{countLabel}</span>
                </span>
                <span className="radar-ratio-track" aria-hidden="true">
                  <span
                    className="radar-ratio-fill"
                    style={{ width: `${width}%` }}
                  />
                </span>
                <span className="radar-ratio-percent">{percentLabel}</span>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="radar-empty">暂无玩家数据。</p>
      )}
    </section>
  );
}
