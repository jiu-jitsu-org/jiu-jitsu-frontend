import { NextResponse } from "next/server";

import { loadCompetitionStories } from "@/features/competition/application/load-competition-stories";
import { parseCompetitionId } from "@/features/competition/domain/competition";
import type { CompetitionStoryList } from "@/features/competition/domain/competition-story";
import { readSessionToken } from "@/shared/lib/auth";
import type { ApiErrorResponse, ApiSuccessResponse } from "@/shared/types/api";

/**
 * GET /api/competition/[id]/stories — 대회 상세의 '대회 이야기'(#750).
 *
 * 대회 상세는 검색에 열려 있어 앱 밖에서는 회원 글을 서버 HTML에 싣지 않고 화면이 뜬 뒤 여기서 받는다.
 * 비로그인도 볼 수 있는 글이라 세션을 강제하지 않는다.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const competitionId = parseCompetitionId((await params).id);
  if (competitionId === null) {
    return jsonError("잘못된 대회 ID입니다.", 400);
  }

  const data = await loadCompetitionStories(
    competitionId,
    await readSessionToken(),
  );
  if (!data) return jsonError("대회 이야기를 불러오지 못했습니다.", 502);

  return NextResponse.json<ApiSuccessResponse<CompetitionStoryList>>({
    success: true,
    data,
  });
}

function jsonError(message: string, statusCode: number) {
  return NextResponse.json<ApiErrorResponse>(
    { success: false, message, statusCode },
    { status: statusCode },
  );
}
