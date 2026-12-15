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

/**
 * 영구 차단인지 — 끝나는 때가 없는 정지(#716 P0-3).
 * 끝나는 때를 읽지 못한 기간 정지도 여기에 들어가지만, 앱에 넘겼을 때 갱신이 되면 지금처럼 정지 알럿을
 * 띄우므로 잘못 막지 않는다. 앱이 방금 갱신한 토큰을 다시 주는 경우(서버에 묻지 않음)도 알럿으로 떨어지고,
 * 차단 화면은 다음 재발급 때 뜬다.
 */
export function isPermanentSuspension(suspension: AccountSuspension): boolean {
  return suspension.until === null;
}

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

/**
 * 기타 사유는 운영자가 적은 말이라 길 수 있다 — iOS 알럿 본문은 3줄까지라(AppAlertConfiguration 기본값)
 * 이 길이에서 말줄임해 본문이 3줄을 넘지 않게 한다(393pt · 375pt 폭에서 잼).
 */
const REASON_DETAIL_MAX = 12;

/** "운영정책 위반(욕설·비방)" — 사유를 모르면 괄호 없이. */
function violationPhrase(suspension: AccountSuspension): string {
  const { reason, reasonDetail } = suspension;
  let label: string | null = null;
  if (reason === "OTHER") {
    const detail = reasonDetail ?? "기타";
    label =
      [...detail].length > REASON_DETAIL_MAX
        ? `${[...detail].slice(0, REASON_DETAIL_MAX).join("")}…`
        : detail;
  } else if (reason !== null) {
    label = REASON_LABEL[reason];
  }
  return label ? `운영정책 위반(${label})` : "운영정책 위반";
}

export type AccountSuspendedNotice = {
  /** 한 줄에 들어가는 제목(iOS 알럿 제목은 2줄까지). */
  title: string;
  /** 3줄 안에 들어가는 본문(iOS 알럿 본문은 3줄까지). */
  message: string;
};

/**
 * 정지 안내 문구(#716 P0-8, 영구 차단은 P0-3).
 * 앱 알럿 본문이 3줄에서 잘려, 끝나는 때는 제목에 두고 본문은 사유 · 이의 제기 기한만 쓴다.
 * 제한되는 기능 목록은 막힌 순간에 뜨는 안내라 빼고, 메일 주소 · 적을 내용은 '메일로 문의'가 연 메일에 채운다.
 * - 기간 정지: "12월 20일 15:00까지 제한돼요" / "운영정책 위반(욕설·비방) 때문이에요. 이의는 12월 13일부터 7일 안에 메일로 알려 주세요."
 * - 영구 차단(끝나는 때 없음): "계정 이용이 영구히 제한됐어요" / 같은 본문
 * 시작한 날을 읽을 수 없으면 "제한된 날부터"로 쓴다.
 */
export function accountSuspendedNotice(
  suspension: AccountSuspension,
): AccountSuspendedNotice {
  const appealFrom = suspension.startedAt
    ? formatKstDate(suspension.startedAt)
    : "제한된 날";
  const message = `${violationPhrase(suspension)} 때문이에요. 이의는 ${appealFrom}부터 7일 안에 메일로 알려 주세요.`;

  const until = suspension.until
    ? formatKstMonthDayTime(suspension.until)
    : "";
  return {
    title: until ? `${until}까지 제한돼요` : "계정 이용이 영구히 제한됐어요",
    message,
  };
}

/** 이의 제기 메일에 미리 채울 본문 — 운영자가 계정을 찾을 수 있게 적을 것을 알려 준다. */
export const SANCTION_APPEAL_MAIL_BODY =
  "닉네임:\n가입한 로그인 방법(카카오 · Apple 등):\n이의 내용:\n";
