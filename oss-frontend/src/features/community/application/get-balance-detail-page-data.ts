import { cache } from "react";

import {
  createGetBalanceGameDetailUseCase,
  createGetCommentsUseCase,
  createGetCurrentBalanceGameUseCase,
} from "@/features/community/application/community-use-case-factory";
import type { BalanceGame } from "@/features/community/domain/balance-game";
import { loadFocusedComment } from "@/features/community/application/load-focused-comment";
import {
  focusedThreadComment,
  type Comment,
  type CommentList,
} from "@/features/community/domain/comment";
import type { CommentSort } from "@/features/community/domain/post";
import { readSessionToken } from "@/shared/lib/auth";
import { isRefreshableAuthCode, toApiError } from "@/shared/lib/http";

/**
 * 뷰어 상태(commented·noticeEnabled)를 따로 담지 않는다 — 게임 응답이 게시글 상세와 같은
 * 필드를 함께 내려주므로 game 하나에 다 들어 있다.
 */
export type BalanceDetailPageData = {
  game: BalanceGame;
  comments: CommentList;
  /** 알림에서 연 댓글(#596) — 게시글 상세와 같다. 없거나 못 읽으면 null. */
  focusedComment: Comment | null;
  /**
   * 끝난 판으로 들어왔을 때 넘어갈 오늘의 판(#683 — 결과 알림 · 내 활동 · 지난 판 링크). 진행 중인 판을 보거나,
   * 오늘 판이 없거나(교체 버퍼 포함) 못 읽으면 null — '오늘의 밸런스 게임 보기'를 그리지 않는다.
   */
  todayContentId: number | null;
};

export type BalanceDetailPageDataResult =
  | { ok: true; data: BalanceDetailPageData }
  // 없는 판 — 화면을 닫고 돌아간 곳에서 안내한다(BalanceDetailGone).
  | { ok: false; reason: "not-found" }
  // 만료 · 무효 토큰 — 서버는 갱신 불가하니 클라이언트가 네이티브 갱신 후 재조회(SSR 재실행)한다.
  | { ok: false; reason: "session-expired" }
  | { ok: false; reason: "error"; status: number; code: string; error: string };

/**
 * 밸런스 게임 단건 조회 — 한 요청 안에서 한 번만 나간다(게시글의 loadPostDetail과 같은 이유).
 * generateMetadata(공유 미리보기)와 페이지 본문이 같은 조회를 공유한다.
 */
export const loadBalanceGameDetail = cache(
  (contentId: number, accessToken: string | null): Promise<BalanceGame | null> =>
    createGetBalanceGameDetailUseCase(accessToken).execute(contentId),
);

/** 댓글 조회 실패 시 폴백 — 게임만으로도 화면이 뜨도록. */
const EMPTY_COMMENTS: CommentList = { items: [], hasNext: false };

/**
 * 밸런스 게임 상세 Server Component용 페이지 쿼리.
 *
 * 게시글 상세(get-post-detail-page-data)와 같은 철학 — 자체 BFF로 다시 HTTP 왕복하지 않고
 * application use case를 직접 호출한다.
 *
 * 게임과 댓글을 **병렬로** 읽는다. 게시글 상세는 순차인데, 그쪽은 게시글 작성자 id를 알아야
 * 댓글에 "작성자" 배지를 채울 수 있어서다. 밸런스 게임은 서비스가 제공하는 콘텐츠라 작성자가
 * 없고, 따라서 배지도 없어 두 조회가 서로를 기다릴 이유가 없다.
 *
 * 댓글은 게시글과 같은 업스트림(GET /community/comments?id=)을 쓴다. 파라미터 이름이 postId일
 * 뿐 실제로는 contentId라, 밸런스 게임의 contentId를 그대로 넘기면 된다.
 *
 * 알림 설정을 따로 읽지 않는다 — 게임 응답의 noticeEnabled가 앱바 종의 초기값이다(게시글 상세와
 * 같다). 댓글 작성 여부도 같은 응답의 commented를 그대로 쓴다.
 */
export async function getBalanceDetailPageData(
  contentId: number,
  sort: CommentSort,
  focusCommentId: number | null = null,
): Promise<BalanceDetailPageDataResult> {
  const accessToken = await readSessionToken();

  try {
    const [game, comments, focusedThread] = await Promise.all([
      loadBalanceGameDetail(contentId, accessToken),
      // 댓글이 실패해도 투표 영역은 보여야 한다(graceful degradation).
      createGetCommentsUseCase(accessToken)
        .execute(contentId, sort)
        .catch(() => EMPTY_COMMENTS),
      // 알림에서 연 댓글(#596) — 못 읽으면 빠질 뿐이다.
      loadFocusedComment(contentId, focusCommentId, sort, accessToken),
    ]);

    if (!game) {
      return { ok: false, reason: "not-found" };
    }

    return {
      ok: true,
      data: {
        game,
        comments,
        focusedComment: focusedThread
          ? focusedThreadComment(focusedThread)
          : null,
        todayContentId: game.closed
          ? await loadTodayContentId(game.contentId, accessToken)
          : null,
      },
    };
  } catch (error) {
    const apiError = toApiError(error);

    // 로그인 상태에서 토큰 만료 · 무효 → 클라이언트가 네이티브 갱신 후 SSR 재실행하도록 위임.
    if (accessToken && isRefreshableAuthCode(apiError.code)) {
      return { ok: false, reason: "session-expired" };
    }

    return {
      ok: false,
      reason: "error",
      status: apiError.status,
      code: apiError.code,
      error: apiError.message,
    };
  }
}

/**
 * 끝난 판에서 넘어갈 오늘의 판 번호(#683). 끝난 판을 볼 때만 부른다 — 진행 중인 판은 이 조회를 기다리지 않는다.
 * 진행 중인 오늘 판만 친다: 교체 버퍼(00:00~00:30)엔 메인이 방금 끝난 판을 결과로 주는데, 그리로 보내면
 * 또 끝난 판이다. 못 읽어도 상세는 그린다(버튼만 빠진다).
 */
async function loadTodayContentId(
  closedContentId: number,
  accessToken: string | null,
): Promise<number | null> {
  try {
    const today = await createGetCurrentBalanceGameUseCase(accessToken).execute();
    if (!today || today.closed || today.contentId === closedContentId) return null;
    return today.contentId;
  } catch {
    return null;
  }
}
