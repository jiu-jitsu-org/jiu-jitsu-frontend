"use client";

import { useCallback, useEffect, useEffectEvent } from "react";

import { useRouteRefresh } from "@/features/community/presentation/use-checked-refresh";

const COMMENT_REFRESH_EVENT = "oss:comment-refresh";

/**
 * 댓글을 등록 · 삭제 · 되돌리기 · 신고 · 차단한 뒤 댓글 목록에 다시 읽으라고 알린다.
 *
 * WHY router.refresh를 부르지 않는가: 서버 렌더 요청이 망 오류로 실패하면 Next가 문서를 통째로 다시
 * 불러온다 — 스크롤이 맨 위로 튀고 조회가 한 번 더 세지고, 끊겨 있으면 브라우저 오류 화면이 뜬다.
 * 그래서 댓글 목록(CommentList)이 BFF로 댓글만 다시 받아 바꿔 끼우고, 받기에 성공해 서버에 닿는 것이 확인되면
 * useRefreshDetail로 서버 렌더를 다시 돌려 댓글 수 같은 나머지 값을 맞춘다.
 *
 * 입력 바 · ⋮ 메뉴와 목록은 트리상 떨어져 있어 창 이벤트로 잇는다. 한 문서에 상세는 하나라 대상을 가리지 않는다.
 */
export function requestCommentRefresh(): void {
  window.dispatchEvent(new Event(COMMENT_REFRESH_EVENT));
}

/** requestCommentRefresh를 받는다 — 댓글 목록이 쓴다. */
export function useOnCommentRefresh(onRefresh: () => void): void {
  const handleRefresh = useEffectEvent(onRefresh);
  useEffect(() => {
    const listener = () => handleRefresh();
    window.addEventListener(COMMENT_REFRESH_EVENT, listener);
    return () => window.removeEventListener(COMMENT_REFRESH_EVENT, listener);
  }, []);
}

/**
 * 상세의 서버 렌더를 다시 돌리는 함수를 준다(router.refresh 대신). Server Action으로 돌려, 망에서 끊겨도 문서 전체
 * 이동 없이 false만 돌려준다 — 화면은 그대로다. 끊겨 있으면 요청을 보내지 않는다.
 * 서버가 응답했는데 액션만 실패하면(배포 뒤 액션 id 불일치 등) router.refresh로 넘긴다 — useRouteRefresh 참고.
 * 상세가 화면에서 빠진 뒤에는 부르지 않는다.
 */
export function useRefreshDetail(): () => Promise<boolean> {
  const refreshRoute = useRouteRefresh();
  return useCallback(async () => {
    if (!navigator.onLine) return false;
    return refreshRoute();
  }, [refreshRoute]);
}
