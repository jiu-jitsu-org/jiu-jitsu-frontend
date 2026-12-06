import {
  accountSuspendedMessage,
  readAccountSuspension,
  type AccountSuspension,
  type SuspendedAction,
} from "@/features/community/domain/account-suspension";
import { ApiErrorCode } from "@/shared/lib/http/api-error";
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

/**
 * 정지 안내 — 다른 거절 안내(댓글 글자 수 상한 등)와 같은 경고 토스트.
 * 오류 기록(error_shown)에는 403 + U0017로 남는다.
 */
export function showAccountSuspended(
  toast: ReturnType<typeof useToast>,
  suspension: AccountSuspension,
  action: SuspendedAction,
): void {
  toast.show(accountSuspendedMessage(suspension, action), {
    tone: "warning",
    error: { status: 403, code: ApiErrorCode.ACCOUNT_SUSPENDED },
  });
}
