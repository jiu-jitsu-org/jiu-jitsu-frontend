import { ApiErrorCode } from "@/shared/lib/http/api-error";
import { formatKstMonthDayHour } from "@/shared/lib/time";

/**
 * 정지된 계정의 쓰기 거절(403 U0017, backend#342).
 *
 * 정지 · 영구 차단된 회원이 글 · 댓글 · 좋아요 · 투표 · 신고를 하면 서버가 거절한다. 일반 실패("등록하지 못했어요")로
 * 보이면 이유를 몰라 같은 시도를 되풀이하므로, 거절을 알아듣고 언제까지 막혔는지 알린다.
 * 정지 기간이 끝나면 서버가 10분 안에 스스로 푼다.
 */
export type AccountSuspension = {
  /** 정지가 끝나는 때(오프셋이 붙은 ISO — infrastructure가 정규화). 영구 차단이거나 읽을 수 없으면 null. */
  until: string | null;
};

/** 막힌 동작 — 안내 문구의 뒷부분이 동작마다 다르다. */
export type SuspendedAction = "write" | "like" | "vote" | "report";

/**
 * 업스트림 오류 봉투(`{ code, data: { suspendedUntil } }`)가 정지 거절이면 그 내용을, 아니면 null.
 * 다른 403(로그인 필요 U0001 · 만료 토큰 A0003 등)은 null이라 지금 처리 그대로 간다.
 */
export function readAccountSuspension(body: unknown): AccountSuspension | null {
  if (typeof body !== "object" || body === null) return null;
  const envelope = body as { code?: unknown; data?: unknown };
  if (envelope.code !== ApiErrorCode.ACCOUNT_SUSPENDED) return null;

  const data = envelope.data as { suspendedUntil?: unknown } | null | undefined;
  const until = data?.suspendedUntil;
  return {
    until:
      typeof until === "string" && !Number.isNaN(Date.parse(until))
        ? until
        : null,
  };
}

/**
 * 동작마다 막힌 것 — "글 · 댓글을 쓸 수 없어요"는 좋아요 · 투표 · 신고를 누른 사람에게는 엉뚱한 말이라
 * 누른 동작을 그대로 말한다.
 */
const BLOCKED_PHRASE: Record<SuspendedAction, string> = {
  write: "글 · 댓글을 쓸 수 없어요",
  like: "좋아요를 누를 수 없어요",
  vote: "투표할 수 없어요",
  report: "신고할 수 없어요",
};

/**
 * 정지 안내 문구.
 * - 기간 정지: "이용이 제한된 계정이에요. 12월 20일 오후 3시까지 글 · 댓글을 쓸 수 없어요."
 * - 영구 차단(끝나는 때 없음): "이용이 제한된 계정이라 글 · 댓글을 쓸 수 없어요."
 */
export function accountSuspendedMessage(
  suspension: AccountSuspension,
  action: SuspendedAction,
): string {
  const blocked = BLOCKED_PHRASE[action];
  const until = suspension.until ? formatKstMonthDayHour(suspension.until) : "";
  return until
    ? `이용이 제한된 계정이에요. ${until}까지 ${blocked}.`
    : `이용이 제한된 계정이라 ${blocked}.`;
}
