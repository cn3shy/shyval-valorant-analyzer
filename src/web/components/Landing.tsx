import { Crosshair } from "lucide-react";
import type {
  PlayerOption,
  SixDimComparison,
} from "../../shared/types";
import { PlayerSearchCombobox } from "./PlayerSearchCombobox";
import { ResidentRadarCard, TeamCoderRatioCard } from "./RadarCard";

interface LandingProps {
  matchLimit: number;
  matchRangeMonths: number;
  onSearch: (key: string) => void;
  players: PlayerOption[];
  comparison: SixDimComparison | null;
  comparisonLoading: boolean;
  comparisonError: unknown;
  teamCoderFilter: boolean;
  query: string;
  setQuery: (query: string) => void;
}

export function Landing({
  matchLimit,
  matchRangeMonths,
  onSearch,
  players,
  comparison,
  comparisonLoading,
  comparisonError,
  teamCoderFilter,
  query,
  setQuery,
}: LandingProps) {
  return (
    <div
      className={`landing${teamCoderFilter ? "" : " landing-filter-off"}`}
    >
      <section className="landing-hero">
        <div className="landing-grid" aria-hidden="true" />
        <div className="landing-copy">
          <p className="landing-kicker">
            <span />
            VALORANT COMPETITIVE TELEMETRY
          </p>
          <h1>
            输入游戏 ID，
            <br />
            读取你的竞技轨迹。
          </h1>
          <p className="landing-description">
            只需输入无畏契约游戏 ID，即可查看近 {matchRangeMonths} 个月最近{" "}
            {matchLimit} 场竞技模式的段位、胜率、KDA、评分、雷达图与对局记录。
          </p>

          <PlayerSearchCombobox
            autoFocus
            idPrefix="landing-player"
            onSearch={onSearch}
            players={players}
            query={query}
            setQuery={setQuery}
            variant="landing"
          />
        </div>

        <div className="landing-art" aria-hidden="true">
          <div className="landing-ring landing-ring-one" />
          <div className="landing-ring landing-ring-two" />
          <span>RECENT</span>
          <strong>{matchLimit}</strong>
          <small>COMPETITIVE MATCHES</small>
          <div className="landing-art-tag">
            <Crosshair size={14} />
            COMPETITIVE ONLY
          </div>
        </div>
      </section>

      {teamCoderFilter ? (
        <div className="landing-team-coder-layout">
          <TeamCoderRatioCard
            comparison={comparison}
            comparisonError={comparisonError}
            comparisonLoading={comparisonLoading}
            players={players}
          />
          <ResidentRadarCard
            comparison={comparison}
            comparisonError={comparisonError}
            comparisonLoading={comparisonLoading}
            matchLimit={matchLimit}
            players={players}
            teamCoderFilter={teamCoderFilter}
          />
        </div>
      ) : null}
    </div>
  );
}
