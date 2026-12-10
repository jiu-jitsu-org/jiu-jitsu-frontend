import {
  accountSuspendedNotice,
  readAccountSuspension,
  SANCTION_APPEAL_EMAIL,
  SANCTION_APPEAL_MAIL_BODY,
  type AccountSuspension,
} from "@/features/community/domain/account-suspension";
import { trackErrorShown } from "@/shared/lib/analytics";
import { ApiErrorCode } from "@/shared/lib/http/api-error";
import {
  isNativeBridgeAvailable,
  requestNativeConfirm,
} from "@/shared/lib/native-bridge";
import type { useToast } from "@/shared/ui";

/**
 * 정지 거절(403 U0017) 응답이면 그 내용을, 아니면 null. 403이 아니면 본문을 읽지 않는다 —
 * 본문은 한 번만 읽히므로 다른 실패의 처리(본문을 안 읽는 좋아요 등)는 그대로 둔다.
 * BFF가 업스트림 오류 본문을 details로 싣는다.
 */
export async function readAccountSuspensionOf(
  response: Response,
): Promise<AccountSuspension | null> {
  if (response.status !== 403) return null;
  const json = (await response.json().catch(() => null)) as {
    details?: unknown;
  } | null;
  return readAccountSuspension(json?.details);
}

const SUSPENSION_ERROR = {
  status: 403,
  code: ApiErrorCode.ACCOUNT_SUSPENDED,
} as const;

/** 이의 제기 메일 — 앱 웹뷰는 mailto를 기기 메일 앱으로 넘긴다(iOS WebEnvironment · Android WebViewPage). */
function openAppealMail(): void {
  const subject = encodeURIComponent("이용 제한 이의 제기");
  const body = encodeURIComponent(SANCTION_APPEAL_MAIL_BODY);
  window.location.href = `mailto:${SANCTION_APPEAL_EMAIL}?subject=${subject}&body=${body}`;
}

/**
 * 정지 안내(#716) — 끝나는 때 · 사유 · 이의 제기 기한까지 2초 토스트로는 읽기 어려워,
 * 앱에서는 기존 확인 알럿(`SHOW_CONFIRM_DIALOG`, 계약 변경 없음)으로 띄우고 '메일로 문의'를 누르면
 * 주소 · 제목 · 적을 칸을 채운 메일을 연다.
 * 브릿지가 없는 브라우저(개발 · 데모)는 지금처럼 경고 토스트로 둔다.
 * 오류 기록(error_shown)에는 403 + U0017로 남는다.
 */
export function showAccountSuspended(
  toast: ReturnType<typeof useToast>,
  suspension: AccountSuspension,
): void {
  const notice = accountSuspendedNotice(suspension);
  const text = `${notice.title}. ${notice.message}`;
  const showToast = () =>
    toast.show(text, { tone: "warning", error: SUSPENSION_ERROR });

  if (!isNativeBridgeAvailable()) {
    showToast();
    return;
  }

  trackErrorShown(SUSPENSION_ERROR);
  requestNativeConfirm({
    title: notice.title,
    message: notice.message,
    confirmText: "메일로 문의",
    cancelText: "닫기",
  })
    .then((result) => {
      if (result === "confirm") openAppealMail();
    })
    .catch(() => {
      // 브릿지가 있다고 봤지만 전송에 실패한 경우 — 토스트로라도 알린다(기록은 위에서 이미 남김).
      toast.show(text, { tone: "warning" });
    });
}
