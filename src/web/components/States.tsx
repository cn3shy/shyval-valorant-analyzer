import {
  CircleAlert,
  KeyRound,
  Loader2,
  RefreshCw,
  SearchX,
} from "lucide-react";

interface ErrorStateProps {
  title: string;
  message: string;
  onRetry?: () => void;
  onConnect?: () => void;
}

export function ErrorState({
  title,
  message,
  onRetry,
  onConnect,
}: ErrorStateProps) {
  return (
    <div className="state-card state-card-error" role="alert">
      <div className="state-icon">
        <CircleAlert size={26} strokeWidth={1.8} />
      </div>
      <div>
        <p className="state-eyebrow">DATA LINK INTERRUPTED</p>
        <h2>{title}</h2>
        <p>{message}</p>
      </div>
      <div className="state-actions">
        {onConnect ? (
          <button
            className="button button-primary"
            type="button"
            onClick={onConnect}
          >
            <KeyRound size={16} />
            连接掌瓦
          </button>
        ) : null}
        {onRetry ? (
          <button className="button button-secondary" type="button" onClick={onRetry}>
            <RefreshCw size={16} />
            重新加载
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function EmptyState({ matchLimit = 100 }: { matchLimit?: number }) {
  return (
    <div className="state-card">
      <div className="state-icon">
        <SearchX size={26} strokeWidth={1.8} />
      </div>
      <div>
        <p className="state-eyebrow">NO COMPETITIVE MATCHES</p>
        <h2>暂无竞技对局</h2>
        <p>最近 {matchLimit} 场的查询结果中没有竞技模式记录。</p>
      </div>
    </div>
  );
}

export function MatchListSkeleton() {
  return (
    <div
      className="panel match-list-skeleton"
      aria-label="正在加载比赛记录"
    >
      <div className="match-list-skeleton-heading">
        <Loader2 className="skeleton-spinner" size={22} />
        <span>正在加载比赛记录</span>
      </div>
      <div className="match-list-skeleton-rows">
        {Array.from({ length: 6 }, (_, index) => (
          <div className="skeleton skeleton-match-row" key={index} />
        ))}
      </div>
    </div>
  );
}

export function DetailSkeleton() {
  return (
    <div
      className="detail-skeleton"
      aria-live="polite"
      aria-label="正在加载单场详情"
    >
      <div className="skeleton skeleton-detail-banner" />
      <div className="detail-skeleton-body">
        <div className="detail-skeleton-title">
          <Loader2 className="spin" size={18} />
          <span>正在加载目标玩家单场数据</span>
        </div>
        <div className="skeleton-metrics skeleton-metrics-detail">
          {Array.from({ length: 6 }, (_, index) => (
            <div className="skeleton skeleton-metric" key={index} />
          ))}
        </div>
        <div className="skeleton skeleton-teammates" />
      </div>
    </div>
  );
}
