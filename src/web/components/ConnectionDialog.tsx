import {
  type FormEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  CircleAlert,
  KeyRound,
  Loader2,
  LogOut,
  ShieldCheck,
  X,
} from "lucide-react";
import type { AppStatus } from "../../shared/types";
import {
  ApiRequestError,
  connectSession,
  disconnectSession,
} from "../api";

interface ConnectionDialogProps {
  open: boolean;
  health: AppStatus | null;
  reason: string | null;
  onClose: () => void;
  onConnected: () => void;
  onDisconnected: () => void;
}

function messageFromError(error: unknown) {
  if (error instanceof ApiRequestError) return error.message;
  if (error instanceof Error) return error.message;
  return "操作失败，请稍后重试。";
}

export function ConnectionDialog({
  open,
  health,
  reason,
  onClose,
  onConnected,
  onDisconnected,
}: ConnectionDialogProps) {
  const [cookie, setCookie] = useState("");
  const [busy, setBusy] = useState<"connect" | "disconnect" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const busyRef = useRef<"connect" | "disconnect" | null>(null);
  const closeRef = useRef(onClose);
  busyRef.current = busy;
  closeRef.current = onClose;
  const connected = Boolean(health?.cookieConfigured);
  const canDisconnect = Boolean(health?.canDisconnect);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    setCookie("");
    setError(null);
    setBusy(null);

    const focusTimer = window.setTimeout(() => textareaRef.current?.focus(), 60);

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busyRef.current) {
        setCookie("");
        setError(null);
        closeRef.current();
        return;
      }

      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null);

      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocusRef.current?.focus();
    };
  }, [open]);

  if (!open) return null;

  function closeDialog() {
    if (busy) return;
    setCookie("");
    setError(null);
    onClose();
  }

  async function handleConnect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = cookie.trim();
    if (!trimmed) {
      setError("请粘贴完整的掌瓦 Cookie 后再连接。");
      textareaRef.current?.focus();
      return;
    }

    setBusy("connect");
    setError(null);
    try {
      await connectSession(trimmed);
      setCookie("");
      onConnected();
    } catch (connectError) {
      setError(messageFromError(connectError));
    } finally {
      setBusy(null);
    }
  }

  async function handleDisconnect() {
    setBusy("disconnect");
    setError(null);
    try {
      await disconnectSession();
      setCookie("");
      onDisconnected();
    } catch (disconnectError) {
      setError(messageFromError(disconnectError));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeDialog();
      }}
    >
      <div
        aria-labelledby="connection-dialog-title"
        aria-modal="true"
        className="connection-dialog"
        ref={dialogRef}
        role="dialog"
      >
        <header className="dialog-header">
          <div className="dialog-heading">
            <span className="dialog-icon">
              <KeyRound size={21} />
            </span>
            <div>
              <p className="section-kicker">LOCAL SESSION</p>
              <h2 id="connection-dialog-title">连接掌瓦</h2>
            </div>
          </div>
          <button
            aria-label="关闭连接弹窗"
            className="dialog-close"
            disabled={Boolean(busy)}
            onClick={closeDialog}
            type="button"
          >
            <X size={19} />
          </button>
        </header>

        <div className="dialog-body">
          {reason ? (
            <div className="dialog-alert" role="alert">
              <CircleAlert size={17} />
              <span>{reason}</span>
            </div>
          ) : null}

          {connected ? (
            <section className="session-status-card">
              <div className="session-status-main">
                <span className="session-status-icon">
                  <ShieldCheck size={19} />
                </span>
                <div>
                  <strong>已连接掌瓦</strong>
                  <small>
                    {health?.sessionSource === "runtime"
                      ? "运行时连接 · 仅本次后端进程有效"
                      : "启动配置连接 · 来自 MVAL_COOKIE 环境变量"}
                  </small>
                </div>
              </div>
              {canDisconnect ? (
                <button
                  className="button button-danger-quiet"
                  disabled={Boolean(busy)}
                  onClick={handleDisconnect}
                  type="button"
                >
                  {busy === "disconnect" ? (
                    <Loader2 className="spin" size={15} />
                  ) : (
                    <LogOut size={15} />
                  )}
                  {busy === "disconnect" ? "正在断开" : "断开连接"}
                </button>
              ) : (
                <p className="session-lock-note">
                  当前连接来自启动配置。如需断开或更换，请更新本地
                  MVAL_COOKIE 环境变量
                  后重启服务。
                </p>
              )}
            </section>
          ) : (
            <div className="dialog-intro">
              <strong>连接后才能查询与导出竞技战绩</strong>
              <p>
                从掌上无畏契约抓取的请求头中复制完整 Cookie。服务端会先实际请求一次掌瓦接口验证，
                验证通过后才切换当前连接。
              </p>
            </div>
          )}

          <form className="connection-form" onSubmit={handleConnect}>
            <div className="dialog-field-heading">
              <label htmlFor="mval-cookie">
                {connected ? "粘贴新的 Cookie 以替换连接" : "完整 Cookie"}
              </label>
              <span>必填</span>
            </div>
            <textarea
              autoCapitalize="off"
              autoComplete="off"
              className="cookie-textarea"
              disabled={Boolean(busy)}
              id="mval-cookie"
              onChange={(event) => {
                setCookie(event.target.value);
                if (error) setError(null);
              }}
              placeholder="openid=...; access_token=...; appid=...; userId=...; tid=...; ..."
              ref={textareaRef}
              spellCheck={false}
              value={cookie}
            />

            {error ? (
              <div className="dialog-error" role="alert">
                <CircleAlert size={16} />
                <span>{error}</span>
              </div>
            ) : null}

            <div className="dialog-security-note">
              <ShieldCheck size={16} />
              <p>
                Cookie
                仅保存在 ShyVal
                后端进程内存中，不写入浏览器存储、不进入前端数据响应或日志。断开连接或重启服务后会失效。
              </p>
            </div>

            <div className="dialog-actions">
              <button
                className="button button-secondary"
                disabled={Boolean(busy)}
                onClick={closeDialog}
                type="button"
              >
                取消
              </button>
              <button
                className="button button-primary"
                disabled={Boolean(busy) || !cookie.trim()}
                type="submit"
              >
                {busy === "connect" ? (
                  <Loader2 className="spin" size={16} />
                ) : (
                  <KeyRound size={16} />
                )}
                {busy === "connect" ? "正在验证连接" : "验证并连接"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
