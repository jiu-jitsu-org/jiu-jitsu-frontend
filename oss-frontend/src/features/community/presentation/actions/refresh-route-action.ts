"use server";

import { refresh } from "next/cache";

/**
 * 지금 보는 화면의 서버 렌더를 다시 돌리는 Server Action — router.refresh 대신 쓴다.
 *
 * WHY: router.refresh는 요청이 망 오류로 실패하면 문서를 통째로 다시 불러온다(스크롤이 맨 위로 튀고 조회가
 * 한 번 더 세지고, 끊겨 있으면 브라우저 오류 화면). Server Action 안의 refresh()는 같은 서버 렌더를 응답에
 * 실어 오되, 요청이 실패하면 호출한 쪽 promise만 실패하고 화면은 그대로 남는다.
 * 상세 댓글 갱신(comment-refresh)과 오류 화면의 다시 시도(use-checked-refresh)가 쓴다.
 */
export async function refreshRouteAction(): Promise<void> {
  refresh();
}
