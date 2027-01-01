import {
  getBoardListPageData,
  type BoardListPageDataResult,
} from "@/features/community/application/get-board-list-page-data";
import { getPostCategoriesOrFallback } from "@/features/community/application/get-post-write-page-data";
import {
  ALL_FEED,
  boardListQueryOf,
  parseFeedFilter,
  type FeedFilter,
} from "@/features/community/domain/feed-filter";
import type { PostCategory } from "@/features/community/domain/post";
import { isPostOpenToSearch } from "@/features/community/domain/search-engine-visibility";
import { createGetCompetitionDetailUseCase } from "@/features/competition/application/competition-use-case-factory";
import {
  loadPickableCompetitionOptions,
  type CompetitionPickerOption,
} from "@/features/competition/application/get-competition-picker-options";
import { isAppRequest } from "@/shared/lib/app-client/read-app-client";
import { readSessionToken } from "@/shared/lib/auth";
import { readServerNow, toKstDateKey } from "@/shared/lib/time";

/** 이 대회 글만 보는 중(#598)에 '대회' 탭 위 고르기 칸에 보여 줄 대회. */
export type FeedCompetition = CompetitionPickerOption;

export type HomeFeedPageData = {
  /** 카테고리 탭(서버 순서, 실패면 폴백 6개). */
  categories: PostCategory[];
  /** 실제로 연 목록 — 못 여는 조건(없는 카테고리 · 미공개 대회)은 전체로 바뀌어 있다. */
  filter: FeedFilter;
  /** filter.competitionId의 대회. 없으면 null. */
  competition: FeedCompetition | null;
  /**
   * '대회' 탭에서 대회별로 골라 볼 목록 — 글쓰기 대회 고르기와 같은 목록.
   * 기다리지 않고 약속(Promise)째 넘긴다 — 홈 첫 화면이 대회 백엔드 응답을 기다리지 않게. 실패해도 빈 목록으로 끝난다.
   */
  competitionOptions: Promise<CompetitionPickerOption[]>;
  /** 고르기 목록의 날짜를 올해면 연도 없이 쓰려고(KST). */
  currentYear: number;
  /** 첫 페이지. withheldSlots가 있으면 그중 검색에 여는 글만 들어 있다. */
  result: BoardListPageDataResult;
  /**
   * 첫 페이지에서 뺀 회원 글의 자리(0부터, #750) — 화면이 그 자리에 자리표시를 두고, 뜬 뒤 BFF로 첫 페이지를 다시
   * 받아 채운다. 홈은 검색에 열려 있어 앱이 아니면 회원이 쓴 것을 서버 HTML에 싣지 않는다(검색 로봇만 가르지 않고
   * 누구에게나 같다). 뺀 글이 없으면 빈 배열.
   */
  withheldSlots: number[];
};

/**
 * 홈 피드 Server Component용 페이지 쿼리(#590 · #598) — 카테고리 탭 · 고른 목록 첫 페이지 · 이 대회 이름 ·
 * '대회' 탭의 대회 고르기 목록(기다리지 않고 넘긴다 — 고르기 칸만 받는 대로 그린다).
 *
 * 세 조회를 나란히 한다(순서대로 부르면 첫 화면이 그만큼 늦다). 주소의 대회가 없거나 미공개면 서버가 목록을
 * 404로 돌려주므로(backend#269) 대회 조회 결과로 먼저 가려 전체 피드로 다시 읽는다 — "공개 안 된 대회 번호면 일반 피드".
 *
 * 탭을 바꾼 뒤 목록은 클라이언트가 BFF(GET /api/community/board)로 읽는다 — 이 쿼리는 첫 화면만.
 */
export async function getHomeFeedPageData(
  raw: {
    categoryId?: string | string[];
    competitionId?: string | string[];
  },
  sampleBelts = false,
): Promise<HomeFeedPageData> {
  const [feed, fromApp] = await Promise.all([
    loadHomeFeed(raw, sampleBelts),
    isAppRequest(),
  ]);
  return fromApp ? { ...feed, withheldSlots: [] } : withoutMemberPosts(feed);
}

/** 회원 글을 뺀다 — 뺀 글이 하나도 없으면 온전한 첫 페이지 그대로다. */
function withoutMemberPosts(
  feed: Omit<HomeFeedPageData, "withheldSlots">,
): HomeFeedPageData {
  if (!feed.result.ok) return { ...feed, withheldSlots: [] };
  const { list } = feed.result.data;
  const items = list.items.filter(isPostOpenToSearch);
  const withheldSlots = list.items.flatMap((post, slot) =>
    isPostOpenToSearch(post) ? [] : [slot],
  );
  return {
    ...feed,
    result: { ok: true, data: { list: { ...list, items } } },
    withheldSlots,
  };
}

async function loadHomeFeed(
  raw: {
    categoryId?: string | string[];
    competitionId?: string | string[];
  },
  sampleBelts: boolean,
): Promise<Omit<HomeFeedPageData, "withheldSlots">> {
  const categories = await getPostCategoriesOrFallback();
  const requested = parseFeedFilter(
    { categoryId: raw.categoryId, competitionId: raw.competitionId },
    categories,
  );

  const competitionOptions = loadPickableCompetitionOptions();
  const [result, competition] = await Promise.all([
    getBoardListPageData(boardListQueryOf(requested), sampleBelts),
    requested.competitionId === null
      ? null
      : loadFeedCompetition(requested.competitionId),
  ]);
  const currentYear = Number(toKstDateKey(readServerNow()).slice(0, 4));

  // 대회를 잠깐 못 읽었으면(일시 오류) 말없이 전체로 바꾸지 않고 실패 화면(재시도)을 보인다 — 주소엔 대회 번호가 남아 있다.
  // 목록이 토큰 만료 · 무효(session-expired)면 그 복구를 남긴다 — 무효 토큰은 공개 조회도 막아 대회도 같은 이유로 못 읽는다.
  // 실패 화면으로 덮으면 재시도가 같은 쿠키로 같은 실패만 되풀이한다. 복구 뒤 다시 그리면 대회도 다시 읽는다.
  if (competition === "error") {
    return {
      categories,
      filter: requested,
      competition: null,
      competitionOptions,
      currentYear,
      result:
        !result.ok && result.reason === "session-expired"
          ? result
          : { ok: false, reason: "error", status: 0, code: "", error: "" },
    };
  }

  if (requested.competitionId !== null && competition === null) {
    return {
      categories,
      filter: ALL_FEED,
      competition: null,
      competitionOptions,
      currentYear,
      result: await getBoardListPageData(
        boardListQueryOf(ALL_FEED),
        sampleBelts,
      ),
    };
  }

  return {
    categories,
    filter: requested,
    competition,
    competitionOptions,
    currentYear,
    result,
  };
}

/** 대회 이름을 읽는다. 없거나 미공개면 null — 호출부가 전체 피드로 연다. 일시 오류면 "error" — 호출부가 실패 화면을 보인다. */
async function loadFeedCompetition(
  competitionId: number,
): Promise<FeedCompetition | null | "error"> {
  try {
    const detail = await createGetCompetitionDetailUseCase(
      await readSessionToken(),
    ).execute(competitionId);
    return detail
      ? {
          id: detail.competition.id,
          name: detail.competition.name,
          date: detail.competition.date,
          place: detail.competition.place,
        }
      : null;
  } catch (error) {
    console.error(
      "[community:home-feed] 대회 조회 실패 — 실패 화면을 보인다:",
      competitionId,
      error,
    );
    return "error";
  }
}
