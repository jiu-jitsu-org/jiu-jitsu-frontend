import { ApiErrorCode } from "@/shared/lib/http/api-error";
import { formatKstDate, formatKstMonthDayTime } from "@/shared/lib/time";

/**
 * 정지된 계정의 쓰기 거절(403 U0017, backend#342 · backend#371).
 *
 * 정지 · 영구 차단된 회원이 글 · 댓글 · 좋아요 · 투표 · 신고를 하면 서버가 거절한다. 일반 실패("등록하지 못했어요")로
 * 보이면 이유를 몰라 같은 시도를 되풀이하므로, 거절을 알아듣고 왜 · 언제까지 막혔는지와 이의 제기 방법을 알린다(#716).
 * 정지 기간이 끝나면 서버가 10분 안에 스스로 푼다.
 */
export type AccountSuspension = {
  /** 정지가 끝나는 때(오프셋이 붙은 ISO — infrastructure가 정규화). 영구 차단이거나 읽을 수 없으면 null. */
  until: string | null;
  /** 제재가 시작된 때(오프셋이 붙은 ISO). 읽을 수 없으면 null. */
  startedAt: string | null;
  /** 제재 사유 코드(backend `SanctionReason`). 모르거나 없으면 null. */
  reason: SanctionReason | null;
  /** 사유가 기타(OTHER)일 때 운영자가 적은 사유. */
  reasonDetail: string | null;
};

/** backend `SanctionReason`. */
export type SanctionReason =
  | "PROFANITY"
  | "ADVERTISING"
  | "OBSCENE"
  | "PROVOCATION"
  | "HATE"
  | "OTHER";

/** 사유 표기 — 백엔드 제재 알림(AdminUserService.reasonLabel)과 같은 말을 쓴다. */
const REASON_LABEL: Record<Exclude<SanctionReason, "OTHER">, string> = {
  PROFANITY: "욕설·비방",
  ADVERTISING: "광고·홍보",
  OBSCENE: "음란·부적절 콘텐츠",
  PROVOCATION: "분쟁 유도",
  HATE: "혐오·괴롭힘",
};

/** 이의 제기 메일 주소(이용약관 · 운영정책). */
export const SANCTION_APPEAL_EMAIL = "jiujitsulab.team@gmail.com";

function readIso(value: unknown): string | null {
  return typeof value === "string" && !Number.isNaN(Date.parse(value))
    ? value
    : null;
}

function readReason(value: unknown): SanctionReason | null {
  if (typeof value !== "string") return null;
  return value === "OTHER" || Object.hasOwn(REASON_LABEL, value)
    ? (value as SanctionReason)
    : null;
}

/**
 * 업스트림 오류 봉투(`{ code, data: { suspendedUntil, sanctionReason, reasonDetail, startedAt } }`)가 정지 거절이면
 * 그 내용을, 아니면 null. 다른 403(로그인 필요 U0001 · 만료 토큰 A0003 등)은 null이라 지금 처리 그대로 간다.
 */
export function readAccountSuspension(body: unknown): AccountSuspension | null {
  if (typeof body !== "object" || body === null) return null;
  const envelope = body as { code?: unknown; data?: unknown };
  if (envelope.code !== ApiErrorCode.ACCOUNT_SUSPENDED) return null;

  const data = envelope.data as
    | {
        suspendedUntil?: unknown;
        startedAt?: unknown;
        sanctionReason?: unknown;
        reasonDetail?: unknown;
      }
    | null
    | undefined;
  const detail =
    typeof data?.reasonDetail === "string" ? data.reasonDetail.trim() : "";

  return {
    until: readIso(data?.suspendedUntil),
    startedAt: readIso(data?.startedAt),
    reason: readReason(data?.sanctionReason),
    reasonDetail: detail || null,
  };
}

/** "운영정책 위반(욕설·비방)" — 사유를 모르면 괄호 없이. */
function violationPhrase(suspension: AccountSuspension): string {
  const { reason, reasonDetail } = suspension;
  const label =
    reason === null
      ? null
      : reason === "OTHER"
        ? (reasonDetail ?? "기타")
        : REASON_LABEL[reason];
  return label ? `운영정책 위반(${label})` : "운영정책 위반";
}

export type AccountSuspendedNotice = {
  title: string;
  /** 줄바꿈(\n)으로 나뉜 본문. */
  message: string;
};

/**
 * 정지 안내 문구(#716 P0-8, 영구 차단은 P0-3 차단 화면 문구).
 * - 기간 정지: "운영정책 위반(욕설·비방)으로 12월 20일 15:00까지 글·댓글 쓰기, … 제한됐어요." + 이의 제기 안내
 * - 영구 차단(끝나는 때 없음): "운영정책 위반(욕설·비방)으로 2026년 12월 10일부터 계정 이용이 영구히 제한됐어요." + 이의 제기 안내
 * 날짜를 읽을 수 없으면 그 부분만 빼고 말이 되게 쓴다.
 */
export function accountSuspendedNotice(
  suspension: AccountSuspension,
): AccountSuspendedNotice {
  const violation = violationPhrase(suspension);
  const title = "이용이 제한된 계정이에요";

  if (!suspension.until) {
    const since = suspension.startedAt
      ? `${formatKstDate(suspension.startedAt, true)}부터 `
      : "";
    return {
      title,
      message:
        `${violation}으로 ${since}계정 이용이 영구히 제한됐어요.\n` +
        `이 결정에 이의가 있으면 제한된 날부터 7일 안에 ${SANCTION_APPEAL_EMAIL}으로 닉네임과 가입한 로그인 방법을 적어 보내 주세요.`,
    };
  }

  const appealFrom = suspension.startedAt
    ? `제한된 날(${formatKstDate(suspension.startedAt)})부터`
    : "제한된 날부터";
  return {
    title,
    message:
      `${violation}으로 ${formatKstMonthDayTime(suspension.until)}까지 글·댓글 쓰기, 밸런스 게임 참여, 신고, 프로필 수정이 제한됐어요.\n` +
      `이의가 있으면 ${appealFrom} 7일 안에 ${SANCTION_APPEAL_EMAIL}으로 알려 주세요.`,
  };
}
