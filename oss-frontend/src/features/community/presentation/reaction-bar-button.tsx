"use client";

import type { ReactNode } from "react";

import { cn } from "@/shared/lib/cn";

import {
  REACTION_POP_MOTION,
  REACTION_PRESS_MOTION,
} from "./comment-reaction-styles";
import { usePopOnActivate } from "./use-pop-on-activate";

/**
 * 액션바 단일 버튼.
 *
 * 높이 28(h-7), radius 10, 좌우 패딩 8(px-2), 아이콘↔텍스트 4(gap-1).
 * 텍스트 Body S(14/21).
 *
 * 표시 우선순위: count가 1 이상이면 숫자 → 아니면 label(hideLabel이면 아이콘만).
 * 상태 우선순위: Pressed(:active) > Active > Default. Tailwind가 variant 유틸리티를 base 뒤에
 * 배치하므로 pressed 클래스가 Active 색을 덮어쓴다.
 */
export function ReactionBarButton({
  icon,
  label,
  a11yLabel,
  count,
  hideLabel = false,
  active = false,
  pressable = false,
  activeIconColorClass,
  onClick,
  ga,
}: {
  icon: ReactNode;
  label: string;
  /** 스크린리더용 라벨. 없으면 label을 쓴다(숫자만 보이는 버튼의 의미를 잃지 않게). */
  a11yLabel?: string;
  count?: number;
  /** 카운트가 없을 때 텍스트 없이 아이콘만 둘지 — 북마크·공유가 여기 해당. */
  hideLabel?: boolean;
  active?: boolean;
  /** 토글 버튼인지 — aria-pressed를 붙일지 결정한다(댓글쓰기·공유는 토글이 아니다). */
  pressable?: boolean;
  activeIconColorClass?: string;
  onClick?: () => void;
  /** 이름 없는 누름 기록의 요소 이름(`data-ga`, #584). 좋아요 · 저장 · 공유처럼 이름 붙은 기록이 나는 버튼엔 주지 않는다. */
  ga?: string;
}) {
  const showCount = typeof count === "number" && count > 0;
  const text = showCount ? String(count) : hideLabel ? null : label;
  const pop = usePopOnActivate(pressable && active);

  return (
    <button
      type="button"
      data-ga={ga}
      onClick={onClick}
      aria-label={a11yLabel ?? label}
      aria-pressed={pressable ? active : undefined}
      className={cn(
        // group: :active는 눌린 요소와 조상에만 매칭돼 자식 span이 안 걸린다 → group-active로 전달.
        "group inline-flex h-7 items-center rounded-10 px-2",
        // 누르는 영역만 위아래 8씩 보이지 않게 넓혀 44를 만든다(보이는 높이 28은 그대로).
        "relative before:absolute before:inset-x-0 before:-inset-y-2 before:content-['']",
        // Active는 배경을 Default 그대로 두고, 눌린 동안에만 pressed 배경으로 바뀐다.
        "bg-reaction-bar-detail-default-bg active:bg-reaction-bar-detail-pressed-bg",
        text !== null && "gap-1",
        REACTION_PRESS_MOTION,
      )}
    >
      <span
        className={cn(
          "inline-flex text-reaction-bar-detail-default-icon group-active:text-reaction-bar-detail-pressed-icon",
          active && activeIconColorClass,
          pop && REACTION_POP_MOTION,
        )}
      >
        {icon}
      </span>
      {text !== null ? (
        <span
          className={cn(
            "text-body-s",
            "text-reaction-bar-detail-default-count-text group-active:text-reaction-bar-detail-pressed-count-text",
            active && "text-reaction-bar-detail-active-count-text",
          )}
        >
          {text}
        </span>
      ) : null}
    </button>
  );
}
