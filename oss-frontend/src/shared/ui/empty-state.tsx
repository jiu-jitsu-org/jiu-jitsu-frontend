import type { ReactNode } from "react";

import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";

/**
 * 빈 상태 공통 표현 — (그림) + 제목 + (설명) + (버튼).
 *
 * 메인 피드·검색·알림함·댓글·내 커뮤니티 활동·차단한 회원·대회 목록이 같은 모양을 쓴다.
 * 세로 자리는 layout으로 고른다.
 * - page: 앱바 아래가 통째로 빈 서브뷰(검색 0건·알림함). 제목이 늘 화면 높이 35% 자리에 온다 —
 *   그림은 제목 위 16에 얹어(제목 묶음 기준 absolute) 그림이 있든 없든, 크기가 얼마든 제목 자리가 같다.
 * - section: 화면 한 구역 안(글 상세 댓글). 위 12 · 아래 32만 띄운다.
 * - 생략: 호출부가 className으로 정한다(피드는 밸런스 판 · 탭 줄 아래 80, 활동 화면은 탭 아래 96 등).
 * 버튼 동작(onClick)을 넘기는 호출부는 클라이언트 컴포넌트여야 한다 — 이 컴포넌트는 상태가 없어
 * 서버 · 클라이언트 어디서든 그릴 수 있다.
 * 색상은 empty-state / button-neutral 토큰만 사용한다(하드코딩 색상 없음).
 */
export function EmptyState({
  illustration,
  title,
  description,
  action,
  layout,
  className,
}: {
  /** 제목 위 그림(선택) — 제목 위 16에 가운데로 놓는다. 크기는 그림마다 제 크기 그대로(억지로 맞추지 않는다). 장식이라 읽어 주지 않는다. */
  illustration?: ReactNode;
  title: string;
  /** 줄을 직접 나눠야 하면 <br />을 넣는다. */
  description?: ReactNode;
  /** ga: 이름 없는 누름 기록의 요소 이름(`data-ga`, #584). 글쓰기처럼 이름 붙은 기록이 나는 버튼엔 주지 않는다. */
  action?: { label: string; onClick: () => void; ga?: string };
  layout?: "page" | "section";
  className?: string;
}) {
  return (
    // 빈 화면은 8px 아래에서 올라오며 나타난다 — 목록이 비었다는 걸 "자리 잡는" 움직임으로 알린다.
    <div
      className={cn(
        "flex flex-col items-center px-6 text-center motion-safe:animate-rise-in",
        layout === "page" && "pt-[35vh]",
        layout === "section" && "pt-3 pb-8",
        className,
      )}
    >
      {illustration && layout !== "page" ? (
        // 그림: 제 크기 그대로, 제목과 간격 16. 댓글 손 · 알림 종처럼 화면마다 그림만 바꿔 넣는다.
        <div aria-hidden className="mb-4 flex justify-center">
          {illustration}
        </div>
      ) : null}
      {/* 제목 묶음 — page에선 그림을 이 묶음 위(bottom-full)에 얹어 제목 자리가 그림 크기와 상관없게 한다. */}
      <div className="relative flex flex-col items-center">
        {illustration && layout === "page" ? (
          <div
            aria-hidden
            className="absolute bottom-full left-1/2 mb-4 flex -translate-x-1/2 justify-center"
          >
            {illustration}
          </div>
        ) : null}
        {/* 제목: Body M(16 Medium), 한 줄 · 마침표 없이 */}
        <p className="text-body-m text-empty-state-default-title-text">{title}</p>
      {description ? (
        // 부제목: Body S(14 Medium), 제목과 간격 4
        <p className="mt-1 text-body-s text-empty-state-default-description-text">
          {description}
        </p>
      ) : null}
      {action ? (
        // 버튼: 재시도 버튼과 동일한 neutral 규격(38/rounded 10/px16), 부제목과 간격 13.
        // 누르는 동안 neutral 눌림 색으로 짙어진다(재시도 버튼과 같은 눌림).
        <Button
          variant="neutral"
          size="m"
          data-ga={action.ga}
          onClick={action.onClick}
          className="mt-[13px]"
        >
          {action.label}
        </Button>
      ) : null}
      </div>
    </div>
  );
}
