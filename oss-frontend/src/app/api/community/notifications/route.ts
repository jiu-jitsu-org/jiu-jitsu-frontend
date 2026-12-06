import { NextResponse } from "next/server";

import {
  requireSessionOr401,
  toErrorResponse,
} from "@/app/api/community/_lib/community-route-helpers";
import { createMarkAllInboxNotificationsReadUseCase } from "@/features/community/application/community-use-case-factory";
import type { ApiSuccessResponse } from "@/shared/types/api";

/**
 * 알림함 모두 읽음 (인증 필요, #187).
 *
 * PUT — 업스트림 PUT /notice. 목록 조회는 SSR(get-inbox-page-data)이 하므로 GET은 두지 않는다.
 * `?upTo={id}`면 그 번호 이하 알림만 읽음으로 바꾼다(backend#325 lastNoticeId). 없거나 양의 정수가 아니면 전부.
 */
export async function PUT(request: Request) {
  const session = await requireSessionOr401();
  if ("response" in session) return session.response;

  try {
    await createMarkAllInboxNotificationsReadUseCase(
      session.accessToken,
    ).execute(toUpToId(new URL(request.url).searchParams.get("upTo")));

    return NextResponse.json<ApiSuccessResponse<null>>({
      success: true,
      data: null,
    });
  } catch (error) {
    return toErrorResponse(
      error,
      "inbox-read-all",
      "알림을 읽음 처리하지 못했습니다.",
    );
  }
}

/** 양의 정수만 받는다 — 이상한 값이면 지금처럼 전부 읽음으로 둔다. */
function toUpToId(value: string | null): number | undefined {
  if (value === null || !/^\d+$/.test(value)) return undefined;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}
