import { FeedCardsSkeleton } from "@/features/community/presentation/feed/feed-cards-skeleton";
import { HomeOpenInAppBanner } from "@/features/community/presentation/feed/home-open-in-app-banner";

/**
 * 메인 피드 로딩 스켈레톤.
 *
 * Server Component가 GET /board 응답을 기다리는 동안 노출된다(Next.js route loading).
 * 칩 줄 자리와 실제 FeedCard와 같은 높이의 자리표시 카드만 둔다.
 *
 * 오늘의 밸런스 게임 자리(먹색 판)는 두지 않는다. 판이 있는지는 page가 목록과 함께 받아야 알 수 있어(병렬 조회)
 * 이 화면에서는 모른다 — 늘 깔면 판이 없는 날 먹색 판이 보였다 사라진다(QA 12/4). 판이 있는 날도 판과 목록이
 * 같은 순간에 한 번에 바뀌어 들어오므로, 이미 그려진 글이 뒤늦게 밀려 내려가는 일은 없다.
 * (밸런스만 따로 Suspense로 늦게 받으면 판이 있는 날 먼저 보인 글 목록 위에 판이 끼어들어 글이 통째로 밀린다.)
 *
 * 깜빡임(pulse)은 카드마다 150ms씩 늦춰 위에서 아래로 물결치게 하고, 동작 줄이기면 멈춘다.
 *
 * 브라우저면 홈처럼 맨 위에 '앱으로 보기' 배너(#518). 서버 힌트(AppClientHint)는 깔지 않는다 — 루트 loading이라
 * 요청 헤더를 읽으면 모든 라우트(정책 문서 등 정적 페이지까지)가 동적으로 바뀐다. 하이드레이션 뒤 브릿지 유무로 그린다.
 */
export default function Loading() {
  return (
    <main className="min-h-screen bg-surface-container" aria-hidden>
      <HomeOpenInAppBanner />
      {/* 홈처럼 앱 머리줄 뒤까지 깔린 웹이면 맨 위를 머리줄 높이만큼 비운다 — 밸런스 판 자리를 빼서, 비우지 않으면
          칩 줄 자리가 머리줄 아래에 숨는다. 브라우저 · 옛 앱은 0. */}
      <div aria-hidden className="top-glass-spacer" />
      <div className="home-sheet relative bg-surface-container">
        <CategoryTabsSkeleton />
        <FeedCardsSkeleton firstDelay={1} />
      </div>
    </main>
  );
}

/** 카테고리 탭 줄 자리(#590) — 탭 줄과 같은 높이 · 여백이라 목록이 오면 아래가 밀리지 않는다. */
function CategoryTabsSkeleton() {
  return (
    <div className="flex gap-2 overflow-hidden px-4 py-3">
      {[48, 96, 48, 88, 80].map((width, index) => (
        <div
          key={index}
          style={{ width }}
          className="h-8 shrink-0 rounded-full bg-feed-card-header-avatar-bg motion-safe:animate-pulse"
        />
      ))}
    </div>
  );
}
