import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  CircleAlert,
  Clock,
  Download,
  FileSpreadsheet,
  Info,
  Loader2,
  SlidersHorizontal,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { downloadCompetitiveExport } from "../api";

interface ExportMenuProps {
  allCount: number;
  connected: boolean;
  currentPlayer: {
    key: string;
    name: string;
  } | null;
  matchRangeMonths: number;
  teamCoderFilter: boolean;
}

type ExportScope = "all" | "current";
type ExportFeedback =
  | {
      kind: "success";
      message: string;
    }
  | {
      kind: "error";
      message: string;
    }
  | null;

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  return "Excel 生成失败，请稍后重试。";
}

export function ExportMenu({
  allCount,
  connected,
  currentPlayer,
  matchRangeMonths,
  teamCoderFilter,
}: ExportMenuProps) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<ExportScope>("all");
  const [includeDetail, setIncludeDetail] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState<ExportFeedback>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      if (exporting) return;
      if (
        event.target instanceof Node &&
        !rootRef.current?.contains(event.target)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !exporting) {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [exporting, open]);

  function toggleMenu() {
    if (exporting) return;
    if (open) {
      setOpen(false);
      return;
    }

    setScope("all");
    setIncludeDetail(true);
    setFeedback(null);
    setOpen(true);
  }

  function closeMenu() {
    if (exporting) return;
    setOpen(false);
    triggerRef.current?.focus();
  }

  async function runExport() {
    if (
      !connected ||
      exporting ||
      (scope === "current" && !currentPlayer)
    ) {
      return;
    }

    setExporting(true);
    setFeedback(null);
    try {
      const result = await downloadCompetitiveExport({
        all: scope === "all",
        detail: includeDetail,
        playerKey: scope === "all" ? null : currentPlayer?.key || null,
        teamCoder: teamCoderFilter,
      });
      setFeedback({
        kind: "success",
        message: `已生成：${result.filename}`,
      });
    } catch (exportError) {
      setFeedback({
        kind: "error",
        message: errorMessage(exportError),
      });
    } finally {
      setExporting(false);
    }
  }

  const rangeLabel = `近${matchRangeMonths}个月`;
  const selectedPurpose =
    scope === "all"
      ? includeDetail
        ? `${rangeLabel}全部竞技对局明细（完整个人参数）· ${allCount} 位候选`
        : `${rangeLabel}全部竞技对局摘要 · ${allCount} 位候选`
      : includeDetail
        ? `${currentPlayer?.name || "当前用户"} · ${rangeLabel}全部竞技对局明细（完整个人参数）`
        : `${currentPlayer?.name || "当前用户"} · ${rangeLabel}竞技对局摘要`;

  return (
    <div className="export-menu-root" ref={rootRef}>
      <button
        aria-controls="export-menu-popover"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="导出竞技战绩 Excel"
        className={`export-trigger${open ? " is-open" : ""}${exporting ? " is-loading" : ""}`}
        disabled={exporting}
        onClick={toggleMenu}
        ref={triggerRef}
        title="导出竞技战绩 Excel"
        type="button"
      >
        {exporting ? (
          <Loader2 className="spin" size={16} />
        ) : (
          <FileSpreadsheet size={16} />
        )}
        <span className="export-trigger-label">
          {exporting ? "导出中" : "导出"}
        </span>
        <ChevronDown
          className={open ? "export-trigger-chevron is-open" : "export-trigger-chevron"}
          size={13}
        />
      </button>

      {open ? (
        <section
          aria-label="Excel 导出设置"
          className="export-popover"
          id="export-menu-popover"
          role="dialog"
        >
          <header className="export-popover-header">
            <div className="export-popover-title">
              <span className="export-popover-icon">
                <FileSpreadsheet size={18} />
              </span>
              <div>
                <p className="section-kicker">EXCEL EXPORT</p>
                <h2>导出竞技战绩</h2>
              </div>
            </div>
            <button
              aria-label="关闭导出设置"
              className="export-popover-close"
              disabled={exporting}
              onClick={closeMenu}
              type="button"
            >
              <X size={17} />
            </button>
          </header>

          <div className="export-popover-body">
            <div className="export-purpose">
              <Info size={15} />
              <p>
                默认导出 <strong>{rangeLabel}全部竞技对局明细（完整个人参数）</strong>
                ，不是当前玩家汇总表。
              </p>
            </div>

            <fieldset className="export-scope-fieldset" disabled={exporting}>
              <legend>导出范围</legend>
              <label
                className={`export-scope-option${scope === "all" ? " is-selected" : ""}`}
              >
                <input
                  checked={scope === "all"}
                  name="shyval-export-scope"
                  onChange={() => {
                    setScope("all");
                    setFeedback(null);
                  }}
                  type="radio"
                  value="all"
                />
                <span className="export-radio-mark" aria-hidden="true" />
                <span className="export-scope-icon">
                  <Users size={16} />
                </span>
                <span className="export-scope-copy">
                  <strong>
                    全部用户
                    <em>{allCount} 位候选</em>
                  </strong>
                  <small>全部已知角色；无法解析项写入导出状态</small>
                </span>
              </label>

              <label
                aria-disabled={!currentPlayer}
                className={`export-scope-option${scope === "current" ? " is-selected" : ""}${currentPlayer ? "" : " is-disabled"}`}
              >
                <input
                  checked={scope === "current"}
                  disabled={!currentPlayer}
                  name="shyval-export-scope"
                  onChange={() => {
                    setScope("current");
                    setFeedback(null);
                  }}
                  type="radio"
                  value="current"
                />
                <span className="export-radio-mark" aria-hidden="true" />
                <span className="export-scope-icon">
                  <UserRound size={16} />
                </span>
                <span className="export-scope-copy">
                  <strong>
                    当前用户
                    {currentPlayer ? <em>{currentPlayer.name}</em> : null}
                  </strong>
                  <small>
                    {currentPlayer
                      ? "仅当前已查询玩家的竞技战绩"
                      : "尚未查询玩家，暂不可用"}
                  </small>
                </span>
              </label>
            </fieldset>

            <div className="export-detail-row">
              <div className="export-detail-copy">
                <strong>
                  <SlidersHorizontal size={14} />
                  完整个人参数
                </strong>
                <small>
                  {includeDetail
                    ? "逐场加入 KDA、ADR、KAST、命中与逐回合数据"
                    : "快速模式 · 仅导出基础对局摘要"}
                </small>
              </div>
              <button
                aria-checked={includeDetail}
                aria-label="包含完整个人参数"
                className={`detail-switch export-detail-switch${includeDetail ? " is-on" : ""}`}
                disabled={exporting}
                onClick={() => {
                  setIncludeDetail((value) => !value);
                  setFeedback(null);
                }}
                role="switch"
                type="button"
              >
                <span className="switch-track">
                  <span className="switch-thumb" />
                </span>
              </button>
            </div>

            {!currentPlayer && scope === "all" ? (
              <p className="export-unavailable-note">
                当前未查询玩家：“当前用户”导出不可用，但不影响“全部用户”批量导出。
              </p>
            ) : null}

            <div className="export-selection-summary">
              <strong>{selectedPurpose}</strong>
              <span>
                <Clock size={13} />
                {includeDetail
                  ? "将逐场查询完整个人参数，全部用户导出耗时会更长。"
                  : "快速模式跳过逐场完整参数查询，生成速度更快。"}
              </span>
              <span>
                <SlidersHorizontal size={13} />
                {teamCoderFilter
                  ? "Team Coder 过滤已开启：仅导出同队队友含 Watchlist 玩家的对局。"
                  : "Team Coder 过滤已关闭：导出全部对局。"}
              </span>
            </div>

            {!connected ? (
              <div className="export-menu-alert" role="status">
                <CircleAlert size={15} />
                当前尚未连接掌瓦，请先点击顶栏“连接掌瓦”。
              </div>
            ) : null}

            {feedback ? (
              <div
                className={`export-menu-feedback export-menu-feedback-${feedback.kind}`}
                role={feedback.kind === "error" ? "alert" : "status"}
              >
                {feedback.kind === "success" ? (
                  <Check size={15} />
                ) : (
                  <CircleAlert size={15} />
                )}
                <span>{feedback.message}</span>
              </div>
            ) : null}

            <button
              className="export-primary-action"
              disabled={
                !connected ||
                exporting ||
                (scope === "current" && !currentPlayer)
              }
              onClick={runExport}
              type="button"
            >
              {exporting ? (
                <Loader2 className="spin" size={16} />
              ) : (
                <Download size={16} />
              )}
              {exporting
                ? "正在生成 Excel"
                : scope === "all"
                  ? `导出全部用户${allCount ? `（${allCount}）` : ""}`
                  : "导出当前用户"}
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
