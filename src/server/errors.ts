import type { ApiErrorPayload } from "../shared/types";

export type AppErrorCode =
  | "AUTH_REQUIRED"
  | "AUTH_EXPIRED"
  | "PERMISSION_DENIED"
  | "SESSION_NOT_RUNTIME"
  | "SESSION_CHANGED"
  | "TARGET_NOT_FOUND"
  | "MATCH_NOT_FOUND"
  | "INVALID_REQUEST"
  | "UPSTREAM_TIMEOUT"
  | "UPSTREAM_UNAVAILABLE"
  | "UPSTREAM_INVALID_RESPONSE"
  | "UPSTREAM_ERROR"
  | "NOT_FOUND";

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly status: number;

  constructor(code: AppErrorCode, message: string, status?: number) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status ?? statusForCode(code);
  }

  toPayload(): ApiErrorPayload {
    return {
      error: {
        code: this.code,
        message: this.message,
      },
    };
  }
}

function statusForCode(code: AppErrorCode): number {
  switch (code) {
    case "AUTH_REQUIRED":
    case "AUTH_EXPIRED":
      return 401;
    case "PERMISSION_DENIED":
      return 403;
    case "SESSION_NOT_RUNTIME":
    case "SESSION_CHANGED":
      return 409;
    case "TARGET_NOT_FOUND":
    case "MATCH_NOT_FOUND":
    case "NOT_FOUND":
      return 404;
    case "INVALID_REQUEST":
      return 400;
    case "UPSTREAM_TIMEOUT":
      return 504;
    default:
      return 502;
  }
}
