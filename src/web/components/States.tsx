import {
  CircleAlert,
  DatabaseZap,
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

export function OverviewSkeleton() {
  return (
    <div className="skeleton-stack" aria-label="正在加载玩家竞技数据">
      <div className="skeleton skeleton-hero" />
      <div className="skeleton-metrics">
        {Array.from({ length: 6 }, (_, index) => (
          <div className="skeleton skeleton-metric" key={index} />
        ))}
      </div>
      <div className="skeleton-distributions">
        <div className="skeleton skeleton-distribution" />
        <div className="skeleton skeleton-distribution" />
      </div>
      <div className="skeleton-workspace">
        <div className="skeleton skeleton-list" />
        <div className="skeleton skeleton-detail">
          <Loader2 className="skeleton-spinner" size={26} />
          <span>正在解析竞技战绩</span>
        </div>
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
        <div className="skeleton skeleton-chart" />
      </div>
    </div>
  );
}

export function EmptyDetailState({
  title = "选择一场竞技对局",
  description = "左侧选择比赛后，这里会展开目标玩家的完整个人参数。",
}: {
  title?: string;
  description?: string;
} = {}) {
  return (
    <div className="detail-empty">
      <div className="detail-empty-orbit">
        <DatabaseZap size={32} strokeWidth={1.5} />
      </div>
      <p className="state-eyebrow">MATCH TELEMETRY</p>
      <h2>{title}</h2>
      <p>{description}</p>
    </div>
  );
}
