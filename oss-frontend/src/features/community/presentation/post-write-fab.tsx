"use client";

import { useState } from "react";

import { REACTION_PRESS_MOTION } from "@/features/community/presentation/comment-reaction-styles";
import { useOpenPostWrite } from "@/features/community/presentation/use-open-post-write";
import { cn } from "@/shared/lib/cn";
import { EditIcon } from "@/shared/ui/icons";

/**
 * 게시글 작성 진입 FAB (우측 하단 고정, 여백 12px).
 *
 * 네이티브 웹뷰에선 OPEN_SUBVIEW로 작성 화면을 풀스크린 서브뷰로 띄우고(useOpenPostWrite),
 * 웹 단독에선 라우터 이동한다. 작성 화면 닫기는 CLOSE_SUBVIEW로 pop된다.
 * 브릿지 분기를 위해 클라이언트 컴포넌트로 둔다(서버 페이지에 끼워 넣는 작은 island).
 *
 * 홈에서 카테고리 탭을 고른 채 누르면 그 카테고리가 골라진 글쓰기를 연다(#588 · #590).
 * 이 대회 글만 보는 중이면(#598) '대회' + 그 대회로 연다.
 *
 * 아래 여백 12px은 앱의 떠 있는 탭 바 위에서 잰다(#704). iOS는 웹뷰에 탭 바를 가려진 영역으로 알려
 * 창 바닥이 이미 탭 바 위라 변수가 없다(0). 안드로이드 WebView는 그런 설정이 없어, 앱이 탭 바 높이를
 * `--app-tab-bar-reserved-height`로 넣어 준다(키보드 · 웹 시트가 떠 있으면 0). 브라우저는 0.
 */
export function PostWriteFab({
  categoryId,
  competitionId,
}: { categoryId?: number; competitionId?: number } = {}) {
  const openWrite = useOpenPostWrite({
    from: "feed_button",
    ...(competitionId !== undefined ? { competitionId } : { categoryId }),
  });
  // 누를 때마다 1씩 — 연필 key로 써서 흔들림을 처음부터 다시 재생한다.
  const [taps, setTaps] = useState(0);

  return (
    <button
      type="button"
      onClick={() => {
        setTaps((n) => n + 1);
        openWrite();
      }}
      aria-label="게시글 작성"
      // 반응 버튼과 같은 눌림·튐 + 놓을 때 연필이 좌우로 한 번 흔들린다.
      className={cn(
        "fixed bottom-[calc(var(--app-tab-bar-reserved-height,0px)_+_0.75rem)] right-[calc(var(--app-gutter)_+_0.75rem)] flex h-12 w-12 items-center justify-center rounded-full bg-button-filled-default-bg text-button-filled-default-text",
        REACTION_PRESS_MOTION,
      )}
    >
      <span
        key={taps}
        className={cn(
          "inline-flex",
          taps > 0 && "motion-safe:animate-pen-wiggle",
        )}
      >
        <EditIcon size={20} />
      </span>
    </button>
  );
}
