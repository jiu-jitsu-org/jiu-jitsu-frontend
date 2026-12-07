"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import type { CommentSort } from "@/features/community/domain/post";
import { FOCUSED_COMMENT_PARAM } from "@/features/community/presentation/focused-comment-param";
import { track } from "@/shared/lib/analytics";
import {
  MenuBox,
  MenuItem,
} from "@/features/community/presentation/menu-box";
import { cn } from "@/shared/lib/cn";
import { ChevronDownIcon } from "@/shared/ui/icons";

const SORT_OPTIONS: { value: CommentSort; label: string }[] = [
  { value: "latest", label: "최신순" },
  { value: "oldest", label: "작성된 순" },
];

/**
 * 댓글 정렬 드롭다운 (클라이언트 leaf).
 *
 * 선택 시 `?sort=`만 갱신(router.replace)해 서버가 정렬된 목록을 다시 렌더하게 한다.
 * 정렬 상태를 클라이언트에 따로 들고 있지 않아 단일 출처(URL)를 유지한다.
 */
export function CommentSortSelect({ sort }: { sort: CommentSort }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);

  const current =
    SORT_OPTIONS.find((option) => option.value === sort) ?? SORT_OPTIONS[0];

  // 메뉴는 MenuBox가 미끄러져 들어간 뒤 onClose로 닫는다 — 여기서 open을 끄면 나가는 모션이 없다.
  function selectSort(next: CommentSort) {
    if (next === sort) return;
    track("comment_sort_change", { sort: next });

    const params = new URLSearchParams(searchParams.toString());
    params.set("sort", next);
    // 알림에서 연 댓글(#596)은 맨 위 묶음을 없앤다 — 정렬을 바꾸면 목록을 처음부터 새로 본다.
    params.delete(FOCUSED_COMMENT_PARAM);
    // scroll 위치 유지 — 댓글 섹션 정렬만 바뀐다.
    router.replace(`?${params.toString()}`, { scroll: false });
  }

  return (
    <div className="relative">
      {/* 텍스트(Label M = 12 Medium) + chevron 16, 간격 2(gap-0.5). 높이 32, 너비 콘텐츠 맞춤.
          좌 8(pl-2)/우 4(pr-1). 색 text-secondary(아이콘은 currentColor로 동일) — 왼쪽 제목 "댓글"보다 한 단계 낮춘다.
          누르는 영역만 위아래 6씩 보이지 않게 넓혀 44를 만든다(보이는 크기는 그대로).
          읽어 줄 때는 무엇을 고르는 버튼인지 앞에 붙인다("정렬: 최신순").
          누르는 동안 comment-sort-select/pressed 면·글자색 — radius 10은 옆 반응 버튼(comment-reaction-styles)과 맞춘다. */}
      <button
        type="button"
        data-ga="comment_sort"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`정렬: ${current.label}`}
        className="relative inline-flex h-8 items-center before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] gap-0.5 rounded-10 pl-2 pr-1 text-label-m text-text-secondary active:bg-comment-sort-select-pressed-bg active:text-comment-sort-select-pressed-text"
      >
        {current.label}
        {/* 메뉴가 열려 있는 동안 위를 향한다 — 살짝 넘쳤다 돌아오는 스프링으로 돌려 열림/닫힘을 손에 느끼게. */}
        <ChevronDownIcon
          size={16}
          className={cn(
            "motion-safe:transition-transform motion-safe:duration-400 motion-safe:ease-spring-gentle",
            open && "rotate-180",
          )}
        />
      </button>

      {open ? (
        <MenuBox
          placement="bottom-right"
          role="listbox"
          onClose={() => setOpen(false)}
        >
          {SORT_OPTIONS.map((option) => (
            <MenuItem
              key={option.value}
              role="option"
              selected={option.value === sort}
              onClick={() => selectSort(option.value)}
            >
              {option.label}
            </MenuItem>
          ))}
        </MenuBox>
      ) : null}
    </div>
  );
}
