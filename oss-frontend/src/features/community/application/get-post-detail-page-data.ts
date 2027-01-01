import { cache } from "react";

import { withSampleDetailBelts } from "@/features/community/application/belt-avatar-sample";
import {
  createGetCommentsUseCase,
  createGetPostDetailUseCase,
} from "@/features/community/application/community-use-case-factory";
import { loadFocusedComment } from "@/features/community/application/load-focused-comment";
import {
  focusedThreadComment,
  markPostAuthorComments,
  type Comment,
  type CommentList,
} from "@/features/community/domain/comment";
import type { CommentSort, PostDetail } from "@/features/community/domain/post";
import { isPostOpenToSearch } from "@/features/community/domain/search-engine-visibility";
import { isDevelopmentRuntime } from "@/config/env";
import { isAppRequest } from "@/shared/lib/app-client/read-app-client";
import { readSessionToken } from "@/shared/lib/auth";
import { isRefreshableAuthCode, toApiError } from "@/shared/lib/http";
import { loadCompetitionAlertSettings } from "@/features/competition/application/load-competition-alert-settings";
import type { CompetitionAlertSettings } from "@/features/competition/domain/competition-alert";

export type PostDetailPageData = {
  post: PostDetail;
  comments: CommentList;
  /**
   * 회원이 쓴 것(댓글 · '○○의 다른 글' 속 회원 글)을 서버 HTML에서 뺐는지(#750) — 검색에 여는 글을 앱이 아닌 곳에서 열 때.
   * 검색 로봇만 가르지 않는다. 앱이 아니면 누구에게나 같은 HTML을 준다.
   */
  withoutMemberContent: boolean;
  /** 뺀 댓글이 있어 화면이 뜬 뒤 BFF로 받아야 하는지. 댓글이 없는 글이면 false — 바로 빈 상태를 그린다. */
  commentsDeferred: boolean;
  /**
   * 알림에서 연 댓글(#596) — 목록 맨 위에 먼저 보인다. 대댓글이면 원 댓글에 그 대댓글이 붙어 있다.
   * 주소에 commentId가 없거나 못 읽으면(지워짐 · 숨김 · 다른 글의 댓글), 댓글을 서버 HTML에서 뺐으면 null.
   */
  focusedComment: Comment | null;
  /**
   * 관심 대회 알림 설정(#375) — 글이 고른 대회 카드(post.competition, #380)의 하트로 처음 관심 등록하면 시트를 띄운다.
   * 대회 카드가 없거나 비로그인·못 읽으면 null.
   */
  competitionAlertSettings: CompetitionAlertSettings | null;
};

export type PostDetailPageDataResult =
  | { ok: true; data: PostDetailPageData }
  // 만료 · 무효 토큰 — 서버는 갱신 불가하니 클라이언트가 네이티브 갱신 후 재조회(SSR 재실행)한다.
  | { ok: false; reason: "session-expired" }
  | { ok: false; reason: "error"; status: number; code: string; error: string };

/**
 * 게시글 상세 단건 조회 — 한 요청 안에서 한 번만 나간다.
 *
 * 같은 요청에서 generateMetadata(공유 미리보기)와 페이지 본문이 각각 상세를 필요로 한다.
 * React cache로 묶어 업스트림 호출을 한 번으로 합친다(같은 postId·토큰이면 결과 공유).
 */
export const loadPostDetail = cache(
  (postId: number, accessToken: string | null): Promise<PostDetail> =>
    createGetPostDetailUseCase(accessToken).execute(postId),
);

/** 댓글 API 미연동 시 폴백(상세만으로도 화면이 뜨도록). */
const EMPTY_COMMENTS: CommentList = { items: [], hasNext: false };

/**
 * 상세 화면 Server Component용 페이지 쿼리.
 *
 * 자체 BFF route로 다시 HTTP 요청하지 않고 application use case를 직접 호출한다.
 * Server Component -> Application -> Domain 계약 -> Infrastructure -> HTTP 흐름은 유지한다.
 *
 * 세션 토큰이 있으면 함께 넘겨 viewer 상태를 채운다(비로그인도 본문 열람 가능).
 * 에러는 공통 ApiError로 정규화 → 호출부가 code로 분기(예: BOARD_NOT_FOUND → 404).
 *
 * sampleBelts는 `next dev`에서만 받아들인다 — 글·댓글 작성자에 예시 벨트·그랄을 얹는다(belt-avatar-sample).
 *
 * focusCommentId는 알림 · 푸시로 열 때 주소에 붙어 오는 댓글 번호다(#596). 댓글 첫 페이지와 같이 받는다.
 */
export async function getPostDetailPageData(
  postId: number,
  sort: CommentSort,
  sampleBelts = false,
  focusCommentId: number | null = null,
): Promise<PostDetailPageDataResult> {
  const accessToken = await readSessionToken();

  try {
    // 글과 댓글 첫 페이지를 같이 받는다(#441) — 댓글 조회에는 글 결과가 필요 없어, 글을 기다렸다 받으면
    // 본문이 BE 한 번만큼 늦게 완성된다(밸런스 상세와 같은 방식). 글이 실패하면(404 · 만료) 댓글 결과는 버린다.
    const postPromise = loadPostDetail(postId, accessToken);
    // 고른 대회 카드(#380)는 상세 응답에 실려 온다. 알림 설정은 카드가 있을 때만 필요해 글이 오는 대로 받는다 —
    // 댓글을 기다리지 않는다. 덧붙는 정보라 못 읽으면 빠질 뿐이다. 글이 실패하면 아래 Promise.all이 그 실패로 끝난다.
    const alertSettingsPromise = postPromise.then((post) =>
      post.competition && accessToken ? loadCompetitionAlertSettings() : null,
    );
    // 댓글은 첫 페이지만 받는다 — 다음 페이지는 화면이 무한 스크롤로 이어 받는다(#222).
    // 댓글 목록 조회가 실패해도 게시글 상세는 보이도록 빈 목록으로 폴백(graceful degradation).
    // 알림에서 연 댓글도 같이 받는다(#596) — 덧붙는 정보라 못 읽으면 빠질 뿐이다.
    const [
      post,
      loadedComments,
      competitionAlertSettings,
      focusedThread,
      fromApp,
    ] = await Promise.all([
      postPromise,
      createGetCommentsUseCase(accessToken)
        .execute(postId, sort)
        .catch(() => null),
      alertSettingsPromise,
      loadFocusedComment(postId, focusCommentId, sort, accessToken),
      isAppRequest(),
    ]);

    // 검색에 여는 글이면 앱 밖에서는 회원 댓글을 서버 HTML에 싣지 않는다(#750). 어떤 글인지는 글을 받아야 알아
    // 같이 받은 댓글을 여기서 버린다 — 기다렸다 받으면 나머지 글 · 앱의 첫 화면이 BE 한 번만큼 늦어진다.
    const withoutMemberContent = !fromApp && isPostOpenToSearch(post);
    if (withoutMemberContent) {
      return {
        ok: true,
        data: {
          post,
          comments: EMPTY_COMMENTS,
          withoutMemberContent,
          commentsDeferred:
            loadedComments === null ||
            loadedComments.items.length > 0 ||
            loadedComments.hasNext,
          focusedComment: null,
          competitionAlertSettings,
        },
      };
    }
    const comments = loadedComments ?? EMPTY_COMMENTS;

    // 게시글 작성자 본인이 단 댓글에 "작성자" 배지를 채운다(응답에 직접 필드가 없어 id 비교로 도출).
    const commentsWithAuthor: CommentList = {
      ...comments,
      items: markPostAuthorComments(comments.items, post.author.userId),
    };
    const focusedComment = focusedThread
      ? markPostAuthorComments(
          [focusedThreadComment(focusedThread)],
          post.author.userId,
        )[0]
      : null;

    if (sampleBelts && isDevelopmentRuntime()) {
      const sample = withSampleDetailBelts(post, commentsWithAuthor.items);
      return {
        ok: true,
        data: {
          post: sample.post,
          comments: { ...commentsWithAuthor, items: sample.comments },
          withoutMemberContent,
          commentsDeferred: false,
          focusedComment,
          competitionAlertSettings,
        },
      };
    }
    return {
      ok: true,
      data: {
        post,
        comments: commentsWithAuthor,
        withoutMemberContent,
        commentsDeferred: false,
        focusedComment,
        competitionAlertSettings,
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
