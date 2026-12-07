"use client";

import { EmptyState } from "@/shared/ui/empty-state";
import { useOpenPostWrite } from "@/features/community/presentation/use-open-post-write";

/**
 * 메인 피드 빈 상태 — 안내 문구 + 글쓰기 진입 버튼(화면 중앙).
 *
 * 게시글이 하나도 없을 때 노출한다. 글쓰기 버튼은 FAB(PostWriteFab)과 동일하게
 * useOpenPostWrite로 작성 화면을 연다(네이티브면 서브뷰, 웹이면 라우터 이동).
 * 모양은 공통 EmptyState가 그린다.
 */
export function FeedEmptyState() {
  const openWrite = useOpenPostWrite({ from: "feed_button" });

  return (
    // 위 밸런스 판 · 탭 줄 아래에 이어 붙는다 — 화면 높이 35%를 더 띄우면 안내 · 버튼이 화면 밖으로 밀려
    // 카테고리 빈 화면과 같은 여백으로 둔다.
    <EmptyState
      title="아직 등록된 글이 없어요"
      description="가장 먼저 글을 작성해보세요!"
      action={{ label: "글쓰기", onClick: openWrite }}
      className="pt-20 pb-[91px]"
    />
  );
}
