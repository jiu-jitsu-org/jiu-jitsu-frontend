"use client";

import { useEffect } from "react";

import {
  CONNECTION_LOST_MESSAGE,
  useOnline,
  useRetryWhenOnline,
} from "@/features/community/presentation/connection-lost";
import { useCheckedRefresh } from "@/features/community/presentation/use-checked-refresh";

import {
  trackErrorShown,
  type ErrorShownDetail,
} from "@/shared/lib/analytics/error-shown";
import { Button } from "@/shared/ui/button";

/**
 * 상세(게시글 · 밸런스 게임) 조회 실패 상태 — 안내 문구 + 다시 시도 버튼(화면 중앙).
 *
 * 모양 · 등장 · 재시도 방식은 메인 피드의 FeedErrorState와 같다. 그것을 그대로 쓰지 않는 이유는
 * 문구가 고정("잠시 문제가 생겼어요")이라 무엇을 못 불러왔는지 말할 수 없어서다.
 *
 * 상세 조회도 Server Component가 하므로 재시도는 라우트를 다시 렌더시킨다.
 * 조회가 세션 쿠키에 의존해 동적이라 refresh가 실제 재요청으로 이어진다. 먼저 서버에 닿는지 확인하고(useCheckedRefresh),
 * 닿지 않으면 이 화면에 연결 문구를 띄운다. 확인 · 재요청 동안은 연타를 막는다.
 * 서버가 준 오류 원문은 보여주지 않는다 — 사용자가 할 수 있는 일은 재시도뿐이라 읽을 이유가 없다.
 *
 * 붙을 때 오류 기록(`error_shown`, #583)을 한 번 남긴다(실패 상태 · 코드 · 대상 종류는 `error`로).
 */
export function DetailErrorState({
  title,
  error,
}: {
  title: string;
  error?: ErrorShownDetail;
}) {
  const { refresh, pending, unreachable } = useCheckedRefresh();
  // 망이 끊겨 있으면 연결 문구로 바꾸고, 돌아오면 한 번 저절로 다시 불러온다(#543).
  // 끊긴 채 router.refresh를 부르면 Next가 문서 이동으로 넘어가 브라우저 오프라인 화면이 뜬다 — 재시도는 연결을 기다린다.
  const online = useOnline();
  useRetryWhenOnline(refresh);

  // 붙을 때 한 번 — 다시 시도가 또 실패해 이 화면이 남아 있으면 다시 세지 않는다.
  useEffect(() => {
    trackErrorShown(error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    // 뷰포트 전체 기준 가운데 정렬. 빈 화면에서 툭 튀지 않게 옅게 나타난다(피드 실패와 같은 fade-in).
    <div className="flex min-h-dvh flex-col items-center justify-center gap-[13px] px-4 text-center motion-safe:animate-fade-in">
      <p className="text-body-m text-feed-card-body-text">
        {online && !unreachable ? title : CONNECTION_LOST_MESSAGE}
      </p>
      {/* 피드 재시도 버튼과 같은 규격 · 같은 눌림(neutral 눌림 색). */}
      <Button
        variant="neutral"
        size="m"
        disabled={pending}
        data-ga="retry"
        onClick={() => {
          if (navigator.onLine) refresh();
        }}
      >
        다시 시도
      </Button>
    </div>
  );
}
