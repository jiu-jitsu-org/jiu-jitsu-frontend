import { createGetCompetitionStoriesUseCase } from "@/features/competition/application/competition-use-case-factory";
import type { CompetitionStoryList } from "@/features/competition/domain/competition-story";
import { isRefreshableAuthCode, toApiError } from "@/shared/lib/http";

/**
 * 대회 이야기(#366) — 만료 · 무효 토큰이면 익명으로 다시 읽는다(글 목록은 익명으로도 볼 수 있다). 못 읽으면 null.
 * 대회 상세의 서버 렌더와, 화면이 뜬 뒤 받는 BFF(`/api/competition/[id]/stories`, #750)가 같이 쓴다.
 */
export async function loadCompetitionStories(
  competitionId: number,
  accessToken: string | null,
): Promise<CompetitionStoryList | null> {
  try {
    return await createGetCompetitionStoriesUseCase(accessToken).execute(
      competitionId,
    );
  } catch (error) {
    if (accessToken && isRefreshableAuthCode(toApiError(error).code)) {
      return createGetCompetitionStoriesUseCase(null)
        .execute(competitionId)
        .catch(() => null);
    }
    return null;
  }
}
