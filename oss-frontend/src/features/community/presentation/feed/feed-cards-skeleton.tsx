import type { CSSProperties } from "react";

import { cn } from "@/shared/lib/cn";

/** 자리표시 막대 색 — 아바타 빈 자리와 같은 옅은 회색. */
const BAR = "bg-feed-card-header-avatar-bg";

/**
 * 피드 카드 자리표시 4장 — 홈 첫 로딩(app/loading.tsx)과 카테고리 탭을 바꿔 읽는 동안(#590)이 같은 모양을 쓴다.
 *
 * 한 장 높이를 사진 없는 실제 FeedCard(작성자 줄 · 제목 1줄 · 메타 · 본문 3줄 · 반응 줄)와 같은 220으로 맞춘다 —
 * 다르면 글이 들어오는 순간 카드마다 키가 바뀌어 목록이 출렁인다(QA 12/4, 예전 뼈대 132).
 * 바깥 틀도 실제와 같다: 목록 위 12(pt-3) · 카드 위아래 12 · 카드 사이 16(mb-4) · 글 좌우 16(mx-2 + px-2).
 * 줄마다 실제 줄 높이 칸(작성자 32 · 제목 28 · 메타 18 · 본문 22×3 · 반응 32)에 회색 막대를 세로 가운데로 얹는다.
 *
 * 깜빡임(pulse)은 카드마다 150ms씩 늦춰 위에서 아래로 물결치게 하고, 동작 줄이기면 멈춘다. firstDelay는 위에 다른
 * 자리표시(홈 첫 로딩의 칩 줄)가 있으면 1 — 물결이 그 아래에서 이어진다.
 */
export function FeedCardsSkeleton({
  firstDelay = 0,
  className,
}: {
  firstDelay?: number;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col pt-3", className)} aria-hidden>
      {Array.from({ length: 4 }, (_, index) => (
        <FeedCardSkeleton key={index} order={index + firstDelay} />
      ))}
    </div>
  );
}

/** 자리표시 한 장 — 홈 목록에서 아직 안 받은 글의 자리(#750)에도 쓴다. order는 깜빡이는 차례. */
export function FeedCardSkeleton({ order }: { order: number }) {
  return (
    <div
      aria-hidden
      style={pulseDelay(order)}
      className="mx-2 mb-4 flex flex-col px-2 py-3 motion-safe:animate-pulse"
    >
      {/* 작성자 줄 — 벨트 아바타(32) · 이름 */}
      <div className="flex h-8 items-center gap-2">
        <div className={cn("size-8 rounded-full", BAR)} />
        <div className={cn("h-4 w-24 rounded", BAR)} />
      </div>
      {/* 제목(28) — 작성자 줄 아래 8 */}
      <div className="mt-2 flex h-7 items-center pr-8">
        <div className={cn("h-4 w-2/3 rounded", BAR)} />
      </div>
      {/* 메타(18) — 제목 아래 4 */}
      <div className="mt-1 flex h-[18px] items-center">
        <div className={cn("h-3 w-20 rounded", BAR)} />
      </div>
      {/* 본문 3줄(22×3) — 메타 아래 8 */}
      <div className="mt-2 flex flex-col">
        {["w-full", "w-full", "w-4/5"].map((width, line) => (
          <div key={line} className="flex h-[22px] items-center">
            <div className={cn("h-3 rounded", width, BAR)} />
          </div>
        ))}
      </div>
      {/* 반응 줄(32) — 오른쪽 끝 */}
      <div className="flex h-8 items-center justify-end">
        <div className={cn("h-4 w-28 rounded", BAR)} />
      </div>
    </div>
  );
}

/** 위에서부터 차례로 깜빡이도록 순서만큼 늦춘다. */
export function pulseDelay(order: number): CSSProperties {
  return { animationDelay: `${order * 150}ms` };
}
