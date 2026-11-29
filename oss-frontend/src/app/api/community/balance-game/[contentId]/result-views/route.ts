import { NextResponse } from "next/server";

import {
  parseContentId,
  requireSessionOr401,
  toErrorResponse,
} from "@/app/api/community/_lib/community-route-helpers";
import { createRecordBalanceGameResultViewUseCase } from "@/features/community/application/community-use-case-factory";
import type { ApiSuccessResponse } from "@/shared/types/api";

/**
 * POST /api/community/balance-game/{contentId}/result-views — 끝난 판 결과를 본 것으로 남긴다(#685, 인증 필요).
 *
 * 업스트림 POST /community/balance-game/{contentId}/result-views로 위임한다(조회수 views와 같은 방식). 응답 data는 null.
 * 여러 번 불러도 처음 본 시각 그대로고, 투표하지 않은 판 · 아직 안 끝난 판은 남기지 않고 200이다.
 */
export async function POST(
  _request: Request,
  ctx: RouteContext<"/api/community/balance-game/[contentId]/result-views">,
) {
  const { contentId } = await ctx.params;
  const parsed = parseContentId(contentId);
  if ("response" in parsed) return parsed.response;

  const session = await requireSessionOr401();
  if ("response" in session) return session.response;

  try {
    await createRecordBalanceGameResultViewUseCase(session.accessToken).execute(
      parsed.contentId,
    );
    return NextResponse.json<ApiSuccessResponse<null>>({
      success: true,
      data: null,
    });
  } catch (error) {
    return toErrorResponse(
      error,
      "balance-game-result-view",
      "결과 본 기록을 남기지 못했습니다.",
    );
  }
}
