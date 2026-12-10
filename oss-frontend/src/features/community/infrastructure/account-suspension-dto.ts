import { readAccountSuspension } from "@/features/community/domain/account-suspension";
import { toKstIso } from "@/shared/lib/time";

/**
 * 정지 거절(403 U0017) 본문의 `data.suspendedUntil` · `data.startedAt`을 오프셋이 붙은 ISO로 고친다.
 *
 * 서버 시각은 타임존 없는 KST라(`"2026-12-20T15:00:00"`) 브라우저가 그대로 읽으면 기기 타임존으로 어긋난다.
 * BFF가 업스트림 오류 본문을 화면에 넘기기 전에 한 번 거친다 — 화면은 타임존을 신경 쓰지 않는다.
 * 정지 거절이 아니면 본문을 그대로 돌려준다.
 */
export function normalizeAccountSuspensionBody(body: unknown): unknown {
  if (!readAccountSuspension(body)) return body;

  const envelope = body as {
    data?: { suspendedUntil?: unknown; startedAt?: unknown } | null;
  };
  const until = envelope.data?.suspendedUntil;
  const startedAt = envelope.data?.startedAt;
  return {
    ...envelope,
    data: {
      ...envelope.data,
      suspendedUntil: typeof until === "string" ? toKstIso(until) : null,
      startedAt: typeof startedAt === "string" ? toKstIso(startedAt) : null,
    },
  };
}
