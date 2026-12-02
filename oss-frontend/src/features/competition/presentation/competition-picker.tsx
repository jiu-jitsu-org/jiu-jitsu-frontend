"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";

import { BottomSheetFrame } from "@/features/community/presentation/bottom-sheet-frame";
import type { CompetitionPickerOption } from "@/features/competition/application/get-competition-picker-options";
import {
  hasNameQuery,
  matchesCompetitionName,
} from "@/features/competition/domain/competition-filter";
import { searchCompetitionPickerAction } from "@/features/competition/presentation/actions/search-competition-picker-action";
import { longDateLabel } from "@/features/competition/presentation/competition-detail-format";
import { cn } from "@/shared/lib/cn";
import { CheckIcon, ChevronDownIcon, CloseIcon } from "@/shared/ui/icons";
import { SURFACE_PRESS } from "@/shared/ui/press-styles";
import { SearchField } from "@/shared/ui/search-field";

/**
 * 글쓰기 대회 고르기 (#367) — '대회' 카테고리를 골랐을 때 접힌 카테고리 칩 줄에서 '대회' 칩 오른쪽 남은 폭에 들어오는 한 칸.
 *
 * 고른 대회는 그 대회 상세의 '대회 이야기'에 이 글을 띄우는 데 쓴다. 대회 전반 질문도 있어 고르지 않아도 된다.
 * 칸은 검색칸과 같은 옅은 회색 면이고, 누르면 바텀시트에서 이름으로 찾아 고른다 — 고르면 바로 닫힌다.
 * 다가오는 대회가 가까운 순으로 먼저, 최근 끝난 대회(후기 글)가 그 뒤에 온다.
 * 이름을 치면 서버에서도 찾는다(#421) — 펼친 목록 밖의 지난 대회까지 나온다. 답이 오기 전에는 펼친 목록에서 거른다.
 *
 * 홈 피드 '대회' 탭도 같은 칸으로 대회별 글을 고른다 — 고르기 전 묻는 말(placeholder)만 다르다.
 */
export function CompetitionPicker({
  options,
  value,
  onChange,
  currentYear,
  trackClicks = true,
  open: openProp,
  onOpenChange,
  // 글쓰기 — 고르지 않아도 된다는 건 화면엔 빼고 읽어 줄 때만 붙인다.
  placeholder = (
    <>
      대회 찾기<span className="sr-only"> (선택)</span>
    </>
  ),
}: {
  options: CompetitionPickerOption[];
  value: number | null;
  /**
   * pickedBy: 펼친 목록에서 골랐나, 이름을 쳐서 찾아 골랐나 — 글 등록 기록(GA, #619)의 competition_pick.
   * option: 고른 대회(지우면 없음) — 검색으로 찾은 대회도 이름 · 날짜를 알 수 있게.
   */
  onChange: (
    competitionId: number | null,
    pickedBy?: "list" | "search",
    option?: CompetitionPickerOption,
  ) => void;
  currentYear: number;
  /** 고르기 전 칸에 보이는 묻는 말. */
  placeholder?: ReactNode;
  /** 이름 없는 누름 기록(data-ga) — 고르기 · 지우기에 이름 붙은 이벤트를 따로 남기는 화면(홈 피드)은 끈다. */
  trackClicks?: boolean;
  /**
   * 시트 열림을 밖에서 쥘 때(글쓰기) — 뒤로가기가 화면보다 시트를 먼저 닫게 한다(사진 추가 창과 같이).
   * 주지 않으면 칸이 스스로 쥔다.
   */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  function setOpen(next: boolean) {
    setOpenState(next);
    onOpenChange?.(next);
  }
  const [query, setQuery] = useState("");
  // 서버에서 찾은 결과 — 어떤 검색어의 답인지 함께 들어, 검색어가 바뀌면 지난 답을 쓰지 않는다.
  const [found, setFound] = useState<{
    query: string;
    options: CompetitionPickerOption[];
  } | null>(null);
  // 고른 대회가 검색으로만 찾은 대회여도 칸에 이름이 보이게 기억해 둔다.
  const [picked, setPicked] = useState<CompetitionPickerOption | null>(null);
  const selected =
    options.find((option) => option.id === value) ??
    (picked?.id === value ? picked : null);
  const searching = hasNameQuery(query);
  useEffect(() => {
    if (!searching) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      // 찾기에 실패하면(연결 끊김 포함) 펼친 목록 안에서 거른 결과를 그대로 둔다.
      void searchCompetitionPickerAction(query)
        .catch(() => null)
        .then((result) => {
          if (!cancelled && result) setFound({ query, options: result });
        });
    }, SEARCH_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, searching]);
  const shown = useMemo(
    () =>
      found && found.query === query
        ? found.options
        : options.filter((option) =>
            matchesCompetitionName(option.name, query),
          ),
    [found, options, query],
  );
  // 목록 위 · 아래로 더 내릴 줄이 있나 — 끝을 흐리게 지울지 정한다. 시트는 연 뒤 한 프레임 늦게 붙으므로 목록이 붙는 순간,
  // 키보드로 목록 키가 줄 때(ResizeObserver는 붙자마자 한 번 부른다), 거른 목록이 바뀔 때 다시 잰다.
  const [list, setList] = useState<HTMLUListElement | null>(null);
  const [edges, setEdges] = useState<ScrollEdges>({
    top: false,
    bottom: false,
  });
  // 닫히면(밖에서 닫아도) 다음에 열 때 지난번 흐림이 한 번 비치지 않게 처음 값으로 돌린다(목록은 닫히면 맨 위로 돌아간다).
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) {
      setEdges({ top: false, bottom: false });
      setQuery("");
    }
  }
  useEffect(() => {
    if (!list) return;
    const observer = new ResizeObserver(() => measureEdges(list));
    observer.observe(list);
    return () => observer.disconnect();
  }, [list, shown]);

  // 끝이 그대로면 같은 값을 둬 다시 그리지 않는다 — 스크롤마다 목록 전체가 다시 그려지지 않게.
  function measureEdges(target: HTMLElement) {
    const next = scrollEdges(target);
    setEdges((prev) =>
      prev.top === next.top && prev.bottom === next.bottom ? prev : next,
    );
  }

  function close() {
    setOpen(false);
  }

  return (
    <>
      {/* 칩처럼 글자만큼의 폭 · 높이 32 · 둥근 끝 — 줄을 꽉 채운 회색 칸은 검색칸에 글자를 친 것처럼 읽혔다.
          고르기 전: 옅은 회색 면(안 고른 칩과 같은 surface-field) + 묻는 말 + 펼침 표시(▾) — 목록에서 고르는 칸임을 보인다.
          고른 뒤: 고른 칩(Chip tone="tint")과 같은 옅은 파랑 면 + 파랑 굵은 이름 + 지우기(✕) — 목록에서 고른 값으로 읽힌다. */}
      <div
        className={cn(
          "inline-flex h-8 max-w-full items-center rounded-full align-top",
          selected ? "bg-surface-primary-subtle-strong" : "bg-surface-field",
        )}
      >
        <button
          type="button"
          data-ga={trackClicks ? "competition_picker" : undefined}
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          // 고르기 전에는 칸 글자(묻는 말)를 그대로 읽는다.
          aria-label={selected ? `${selected.name}, 대회 바꾸기` : undefined}
          className={cn(
            "flex h-full min-w-0 items-center gap-1 rounded-full text-left text-[14px] leading-[20px]",
            PRESS_COLOR,
            selected
              ? "pr-1 pl-3 active:bg-surface-primary-subtle-strong-pressed"
              : "pr-2.5 pl-3 active:bg-surface-container-pressed",
          )}
        >
          {selected ? (
            <span className="min-w-0 truncate font-semibold text-primary">
              {selected.name}
            </span>
          ) : (
            <>
              <span className="min-w-0 truncate text-text-secondary">
                {placeholder}
              </span>
              <ChevronDownIcon
                size={16}
                className="flex-none text-icon-secondary"
              />
            </>
          )}
        </button>
        {selected ? (
          <button
            type="button"
            data-ga={trackClicks ? "competition_clear" : undefined}
            onClick={() => onChange(null)}
            aria-label={`${selected.name} 고른 것 지우기`}
            className={cn(
              "flex h-full w-8 flex-none items-center justify-center rounded-full text-primary active:bg-surface-primary-subtle-strong-pressed",
              PRESS_COLOR,
            )}
          >
            <CloseIcon size={14} />
          </button>
        ) : null}
      </div>

      <BottomSheetFrame open={open} title="대회 고르기" onDismiss={close}>
        <SearchField
          value={query}
          onValueChange={setQuery}
          // Esc는 시트(BottomSheetFrame)가 받아 닫는다 — 여기서도 닫으면 한 번에 두 번 닫힌다.
          placeholder="대회 이름으로 찾기"
          aria-label="대회 이름으로 찾기"
          className="mt-1"
        />
        {/* 목록 높이는 고정 — 검색으로 결과가 줄어도 시트 키가 그대로라 검색칸이 손가락 밑에서 내려가지 않는다(#467).
            키보드가 떠서 보이는 영역이 모자라면 시트가 줄어드는 만큼 이 목록이 줄어든다(min-h-0).
            더 내릴 게 있으면 아래 끝을, 내려 왔으면 위 끝을 흐리게 지운다 — 칸 끝에서 줄이 딱 끊겨 목록이 끝난 것처럼 보였다. */}
        <ul
          ref={setList}
          onScroll={(event) => measureEdges(event.currentTarget)}
          style={{
            WebkitMaskImage: fadeMask(edges),
            maskImage: fadeMask(edges),
          }}
          className="-mx-2 mt-3 h-[50dvh] min-h-0 overflow-y-auto overscroll-contain"
        >
          {shown.length === 0 ? (
            <li className="py-8 text-center text-[14px] leading-[20px] text-text-secondary">
              찾는 대회가 없어요
            </li>
          ) : (
            shown.map((option) => {
              const on = option.id === value;
              return (
                <li key={option.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setPicked(option);
                      onChange(
                        option.id,
                        searching ? "search" : "list",
                        option,
                      );
                      close();
                    }}
                    className={cn(
                      "flex min-h-16 w-full items-center gap-3 rounded-10 px-2 py-3.5 text-left",
                      SURFACE_PRESS,
                    )}
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span
                        className={cn(
                          "text-[15px] leading-[21px] font-semibold break-keep",
                          on ? "text-primary" : "text-text-primary",
                        )}
                      >
                        {option.name}
                      </span>
                      <span className="text-[13px] leading-[18px] text-text-secondary">
                        {[
                          option.date
                            ? longDateLabel(option.date, currentYear)
                            : null,
                          option.place.trim(),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    {on ? (
                      <CheckIcon size={20} className="flex-none text-primary" />
                    ) : null}
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </BottomSheetFrame>
    </>
  );
}

/** 치는 동안 서버를 매 글자 부르지 않게 잠깐 기다린다(ms). */
const SEARCH_DELAY_MS = 300;

/** 칸 색이 바뀔 때의 짧은 전환 — 눌림 면은 호출부가 면 색에 맞춰 고른다. */
const PRESS_COLOR = "motion-safe:transition-colors motion-safe:duration-120";

type ScrollEdges = { top: boolean; bottom: boolean };

/** 위로 · 아래로 더 내릴 줄이 있나. 1px 오차는 끝으로 친다. */
function scrollEdges(list: HTMLElement): ScrollEdges {
  return {
    top: list.scrollTop > 1,
    bottom: list.scrollTop + list.clientHeight < list.scrollHeight - 1,
  };
}

/** 더 있는 쪽 끝만 흐리게 — 위 16px · 아래 48px(다음 줄이 반쯤 비쳐 보이는 높이). */
function fadeMask({ top, bottom }: ScrollEdges) {
  if (!top && !bottom) return undefined;
  return `linear-gradient(to bottom, ${top ? "transparent" : "black"}, black 16px, black calc(100% - 48px), ${bottom ? "transparent" : "black"})`;
}
