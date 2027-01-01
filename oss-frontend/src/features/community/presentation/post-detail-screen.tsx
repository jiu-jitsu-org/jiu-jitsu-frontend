import { Suspense } from "react";

import { getPostDetailPageData } from "@/features/community/application/get-post-detail-page-data";
import { SessionExpiredRecovery } from "@/features/auth/presentation/session-expired-recovery";
import type { CommentSort } from "@/features/community/domain/post";
import { DetailErrorState } from "@/features/community/presentation/detail-error-state";
import { DetailSkeleton } from "@/features/community/presentation/detail-skeleton";
import { KeepDetailOnRefreshFailure } from "@/features/community/presentation/keep-detail-on-refresh-failure";
import { PostDetailGone } from "@/features/community/presentation/post-detail-gone";
import { PostCategoryMore } from "@/features/community/presentation/post-category-more";
import { PostDetailView } from "@/features/community/presentation/post-detail-view";
import { CompetitionAlertProvider } from "@/features/competition/presentation/competition-alert-provider";
import { PostCompetitionCard } from "@/features/competition/presentation/post-competition-card";
import { ApiErrorCode } from "@/shared/lib/http";
import { NativePageReady } from "@/shared/lib/native-bridge";
import { readServerNow } from "@/shared/lib/time";

/**
 * 게시글 상세 화면 루트 (서버 컴포넌트).
 *
 * application use case를 서버에서 직접 호출(내부 HTTP 왕복 회피)해 상세+댓글을 가져온 뒤
 * 순수 표현 컴포넌트 PostDetailView에 넘긴다. 조회 실패는 진입 차단/에러 화면으로 분기.
 *
 * 만료 토큰이면 서버는 갱신 불가 → SessionExpiredRecovery에 위임(네이티브 갱신 후 SSR 재실행).
 */
export async function PostDetailScreen({
  postId,
  sort,
  sampleBelts = false,
  focusCommentId = null,
}: {
  postId: number;
  sort: CommentSort;
  /** (dev 전용) 작성자에 예시 벨트를 얹는다 — belt-avatar-sample. */
  sampleBelts?: boolean;
  /** 알림 · 푸시로 열 때 맨 위에 먼저 보여 줄 댓글 번호(#596). */
  focusCommentId?: number | null;
}) {
  const result = await getPostDetailPageData(
    postId,
    sort,
    sampleBelts,
    focusCommentId,
  );

  if (!result.ok) {
    // 만료 토큰 → 클라이언트가 네이티브 갱신 후 이 화면을 재실행(router.refresh)해 인증 상태로 복구.
    if (result.reason === "session-expired") {
      return <SessionExpiredRecovery loading={<DetailSkeleton variant="post" />} />;
    }

    // 열 수 없는 게시글(C0002 / 404) → 진입을 막고 목록으로 돌려보낸다(#41).
    // 삭제 · 신고 · 차단 · 숨김이 모두 404로 수렴하므로 사유를 구분하지 않는다.
    // FIXME(#42): 누적 3회 신고로 임시 숨김된 게시물은 복구될 수 있어 "재시도" 안내가 맞다.
    // 지금은 응답만으로 삭제와 구분할 수 없어 함께 처리한다 — 구분 수단이 생기면 분기를 추가한다.
    if (result.code === ApiErrorCode.BOARD_NOT_FOUND || result.status === 404) {
      return <PostDetailGone />;
    }
    // 이미 보던 상세를 다시 그리다 실패했으면 보던 화면을 지키고 토스트만 띄운다(#493).
    return (
      <KeepDetailOnRefreshFailure
        contentId={postId}
        ok={false}
        error={{ status: result.status, code: result.code, contentType: "post" }}
        fallback={
          <DetailErrorState
            title="게시글을 불러오지 못했어요."
            error={{ status: result.status, code: result.code, contentType: "post" }}
          />
        }
      />
    );
  }

  const {
    post,
    comments,
    withoutMemberContent,
    commentsDeferred,
    focusedComment,
    competitionAlertSettings,
  } = result.data;
  const competition = post.competition;
  const view = (
    <>
      <PostDetailView
        post={post}
        comments={comments}
        commentsDeferred={commentsDeferred}
        focusedComment={focusedComment}
        sort={sort}
        attachment={
          competition ? (
            <PostCompetitionCard
              competition={competition}
              from="post_competition_card"
            />
          ) : undefined
        }
        footerSection={
          // 같은 카테고리의 다른 글(#594) — 본문 · 댓글을 기다리게 하지 않게 따로 흘려보낸다.
          <Suspense fallback={null}>
            <PostCategoryMore
              postId={post.id}
              categoryId={post.categoryId}
              categoryName={post.categoryName}
              openPostsOnly={withoutMemberContent}
            />
          </Suspense>
        }
      />
      {/* 글이 그려지면 앱이 사진을 다 받기 전에 로딩 덮개를 걷는다(jiu-jitsu-ios#261).
          만료 복구·오류 화면은 웹 뒤로가기가 없을 수 있어 보내지 않는다 — 그때는 load 때 걷힌다. */}
      <NativePageReady />
    </>
  );
  // 실패 분기와 같은 자리에 두어야 다시 그리다 실패해도 기억해 둔 이 화면을 쓸 수 있다(#493).
  return (
    <KeepDetailOnRefreshFailure contentId={postId} ok>
      {competition ? (
        // 대회 카드 하트로 처음 관심 등록하면 마감 알림 시트를 띄운다(#375).
        <CompetitionAlertProvider
          settings={competitionAlertSettings}
          serverNow={readServerNow()}
        >
          {view}
        </CompetitionAlertProvider>
      ) : (
        view
      )}
    </KeepDetailOnRefreshFailure>
  );
}
