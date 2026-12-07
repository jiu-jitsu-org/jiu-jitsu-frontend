import { RefreshOnLogin } from "@/features/auth/presentation/refresh-on-login";
import type { BalanceGame } from "@/features/community/domain/balance-game";
import type { Comment, CommentList } from "@/features/community/domain/comment";
import type { CommentSort } from "@/features/community/domain/post";
import { BalanceDetailActionBar } from "@/features/community/presentation/balance/balance-detail-action-bar";
import { BalanceDetailAppBar } from "@/features/community/presentation/balance/balance-detail-app-bar";
import { BalanceDetailMetaRow } from "@/features/community/presentation/balance/balance-detail-meta-row";
import { BalanceTodayLink } from "@/features/community/presentation/balance/balance-today-link";
import { BalanceVotePanel } from "@/features/community/presentation/balance/balance-vote-panel";
import { BeltPromptProvider } from "@/features/community/presentation/belt-prompt";
import { CommentInputBar } from "@/features/community/presentation/comment-input-bar";
import { CommentReplyProvider } from "@/features/community/presentation/comment-reply-context";
import { CommentSection } from "@/features/community/presentation/comment-section";
import { KeyboardAwareShell } from "@/features/community/presentation/keyboard-aware-shell";
import { PostDetailFooter } from "@/features/community/presentation/post-detail-footer";
import { PostDetailHeader } from "@/features/community/presentation/post-detail-header";
import { Divider } from "@/shared/ui/divider";

/**
 * 밸런스 게임 상세 레이아웃 (순수 표현 서버 컴포넌트).
 *
 * 게시글 상세(PostDetailView)와 뼈대가 같다 — KeyboardAwareShell + CommentReplyProvider +
 * 본문 + 디바이더 + 댓글 섹션 + 하단 입력 바. 본문 자리(작성자 행·제목·이미지·태그)만
 * 투표 블록으로 갈아끼운 것이다.
 *
 * 데이터 조회를 모른다 — 받은 game/comments를 배치만 한다. 상태가 필요한 투표 영역만
 * 클라이언트 leaf(BalanceVotePanel)로 내려보내고, 댓글은 서버 렌더 그대로 둔다.
 *
 * PostDetailHeader/Footer를 그대로 쓴다. 이름은 게시글을 가리키지만 하는 일은 "상세 화면에서
 * 외부 브라우저면 앱바 대신 배너 · 입력 바 감춤"이라 컨텐츠 종류와 무관하다(#72). 밸런스 상세도
 * 같은 이유로 같은 처리가 필요하다 — 세션이 없으면 댓글 전송이 반드시 401로 끝난다.
 *
 * 리액션 바에 저장(북마크)이 없다 — 업스트림이 밸런스 컨텐츠의 저장을 지원하지 않는다.
 */
export function BalanceDetailView({
  game,
  comments,
  focusedComment = null,
  todayContentId = null,
  sort,
}: {
  game: BalanceGame;
  comments: CommentList;
  /** 알림에서 연 댓글(#596) — 댓글 목록 맨 위에 먼저 보인다. */
  focusedComment?: Comment | null;
  /** 끝난 판으로 들어왔을 때 넘어갈 오늘의 판(#683). 있으면 메타 행 아래 '오늘의 밸런스 게임 보기'. */
  todayContentId?: number | null;
  sort: CommentSort;
}) {
  return (
    <CommentReplyProvider serverComments={comments} sort={sort}>
      {/* 댓글 직후 벨트를 묻는 시트(#275). */}
      <BeltPromptProvider>
        {/* 비로그인으로 보다가 로그인하면 투표 · 좋아요 · 알림 상태를 다시 읽는다(#173). */}
        <RefreshOnLogin />
        <KeyboardAwareShell
          header={
            <PostDetailHeader
              appBar={
                <BalanceDetailAppBar
                  contentId={game.contentId}
                  initialNoticeEnabled={game.noticeEnabled}
                  commented={game.commented}
                />
              }
            />
          }
          footer={
            <PostDetailFooter
              inputBar={
                <CommentInputBar
                  contentId={game.contentId}
                  contentType="balance_game"
                  isOwnPost={false}
                />
              }
            />
          }
        >
          <div>
            {/*
              본문 영역: 헤더와 간격 20, 좌우 16. 맨 위는 홈과 같은 스코어보드 판(#305) — 판이 제목·남은
              시간·선택지를 다 품으므로 원래 제목은 화면 낭독용으로만 남기고(sr-only), 조회수·날짜는 판 아래로 내린다.
            */}
            <section className="flex flex-col px-4 pt-5">
              <h1 className="sr-only">{game.title ?? "오늘의 밸런스 게임"}</h1>

              <BalanceVotePanel initialGame={game} />

              {/* 판 아래 12 */}
              <BalanceDetailMetaRow
                views={game.views}
                // 상세가 처음 그려질 때 한 번만 센다 — 마감 전환 · 투표 · 포그라운드 복귀 갱신은 세지 않는다(#523).
                viewPath={`/api/community/balance-game/${game.contentId}/views`}
                gameDate={game.gameDate}
                className="mt-3 px-1"
              />

              {todayContentId !== null ? (
                <BalanceTodayLink todayContentId={todayContentId} className="mt-5" />
              ) : null}
            </section>

            {/* 액션바: 조회수 줄 아래 40, 디바이더 없음, 우측 정렬 (게시글 상세는 13 — 별개 지정이다) */}
            <BalanceDetailActionBar
              className="mt-10"
              contentId={game.contentId}
              initialLiked={game.isLiked}
              initialLikes={game.likeCount}
              comments={game.commentCount}
              commented={game.commented}
            />

            {/* 디바이더: 풀폭(좌우 여백 없음), 높이 4 — 게시글 상세와 같은 규격 */}
            <Divider className="mt-6" />

            <CommentSection
              contentId={game.contentId}
              comments={comments}
              focusedComment={focusedComment}
              sort={sort}
            />
          </div>
        </KeyboardAwareShell>
      </BeltPromptProvider>
    </CommentReplyProvider>
  );
}
