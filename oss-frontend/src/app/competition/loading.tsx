import { Suspense } from "react";

import { CompetitionListSkeleton } from "@/features/competition/presentation/competition-list-skeleton";
import { AppClientHint } from "@/shared/lib/app-client/app-client-hint";

/**
 * 대회 탭 첫 화면 로딩 — 목록을 받는 동안 같은 틀(필터 줄 · 대회 줄)의 스켈레톤을 보인다(#452).
 *
 * 브라우저면 맨 위에 '앱으로 보기' 배너(#745) — 첫 프레임부터 그리도록 힌트(User-Agent)를 이 안에서 기다린다(#510).
 * 기다리는 동안은 앱 기준(배너 없음) 스켈레톤이다. 대회 상세 로딩과 같이 따로 Suspense로 감싸 상위 스켈레톤
 * (루트 — 홈 피드)으로 번지지 않게 한다. 페이지가 이미 요청마다 그려지는 동적 페이지라 헤더를 읽어도 렌더 방식은 그대로다.
 */
export default function Loading() {
  return (
    <Suspense fallback={<CompetitionListSkeleton />}>
      <AppClientHint>
        <CompetitionListSkeleton />
      </AppClientHint>
    </Suspense>
  );
}
