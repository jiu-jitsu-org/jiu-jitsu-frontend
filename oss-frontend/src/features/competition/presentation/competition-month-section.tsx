import type { ReactNode } from "react";

import type {
  CompetitionListItem,
  CompetitionListMonth,
} from "@/features/competition/application/get-competition-list-page-data";
import type {
  Competition,
  CompetitionDivision,
} from "@/features/competition/domain/competition";
import { HotMark } from "@/features/competition/presentation/competition-hot-flame";
import type { RegistrationStatus } from "@/features/competition/domain/competition-registration";
import { CompetitionDetailLink } from "@/features/competition/presentation/competition-detail-link";
import { RegistrationIcon } from "@/features/competition/presentation/competition-icons";
import {
  REACTION_POP_MOTION,
  REACTION_PRESS_MOTION,
} from "@/features/community/presentation/comment-reaction-styles";
import { usePopOnActivate } from "@/features/community/presentation/use-pop-on-activate";
import type { CompetitionInterestFrom } from "@/features/competition/presentation/competition-analytics";
import type { CompetitionInterest } from "@/features/competition/presentation/use-competition-interest";
import { cn } from "@/shared/lib/cn";
import { HeartIcon } from "@/shared/ui/icons";
import { SURFACE_PRESS } from "@/shared/ui/press-styles";

/** 달 머리 한 줄의 틀. 달 사이는 위 16으로 띄우고, 맨 첫 달은 필터 줄에 붙어 있어 위 4만 둔다(칩 줄과 16 간격). */
const MONTH_HEADING_CLASS =
  "relative flex items-center gap-2 pt-4 pb-3 [section:first-child>&]:pt-1";

/** 올해는 "11월", 해가 바뀌면 "2027년 1월" — 연말에 다음 해 대회가 섞여도 헷갈리지 않게. */
export function monthLabel(
  month: { year: number; month: number },
  currentYear: number,
) {
  return month.year === currentYear
    ? `${month.month}월`
    : `${month.year}년 ${month.month}월`;
}

/** 달 머리 속 — 줄 위 작은 점 + "12월". `onLine`이면 점 둘레를 바탕색으로 둘러 지나가는 세로 줄을 끊어 보이게 한다. */
export function MonthHeadingContent({
  label,
  onLine = true,
}: {
  label: string;
  onLine?: boolean;
}) {
  return (
    <>
      <span aria-hidden className="relative flex w-9 flex-none justify-center">
        <span
          className={cn(
            "size-1.5 rounded-full bg-icon-disabled",
            onLine && "ring-4 ring-surface-container",
          )}
        />
      </span>
      <span
        data-month-label
        className="text-[13px] leading-[18px] font-semibold text-text-secondary"
      >
        {label}
      </span>
    </>
  );
}

/**
 * 한 달 묶음 — 세로 타임라인 (#348, 캐롯 주행 기록 참고).
 *
 * 왼쪽 세로 줄 위에 날짜·요일(면 없이 흰 바탕), 오른쪽에 대회마다 회색 박스. 달이 바뀌는 자리는 줄 위 작은 점 + "12월".
 * 줄은 날짜 칸 가운데(36 칸의 18)를 지나 흰 날짜 칸 뒤로 숨는다 — 박스를 넓히려 날짜 칸·틈을 좁게 둔다.
 * 줄은 흐름만 알려 주는 보조 표시라 칩·글자보다 연한 회색 1px로 둔다.
 * 상태가 없어 서버·클라이언트 어디서든 그릴 수 있다(필터 화면이 클라이언트에서 그린다).
 */
export function MonthSection({
  month,
  currentYear,
  interest,
  hideHeading = false,
}: {
  month: CompetitionListMonth;
  currentYear: number;
  /** 넘기면 대회마다 이름 줄 끝에 관심(하트)과 관심 수를 단다(#335). */
  interest?: CompetitionInterest;
  /**
   * 달 머리를 눈에서만 감춘다(#396) — 맨 위 필터 줄 왼쪽에 지금 달이 늘 떠 있어, 첫 달 머리를 두면 같은 달이 두 번 보인다.
   * 섹션 이름(aria-labelledby)은 남겨 스크린리더는 그대로 달을 읽는다.
   */
  hideHeading?: boolean;
}) {
  const headingId = `competition-month-${month.year}-${month.month}`;

  return (
    <section
      aria-labelledby={headingId}
      className={cn("relative px-4", hideHeading && "pt-1")}
    >
      {/* 스크롤해 이 머리가 필터 줄 밑으로 지나가면 필터 줄 왼쪽의 달 이름이 이 달로 바뀐다(목록 화면). */}
      <h2
        id={headingId}
        className={hideHeading ? "sr-only" : MONTH_HEADING_CLASS}
      >
        {/* 세로 줄은 달 머리 칸과 날짜 아래 칸에만 긋는다 — 날짜 뒤는 비워 둬, 날짜 칸에 바탕을 깔지 않아도
            줄이 날짜에서 끊겨 보인다(맨 위 벨트 색 그라데이션 위에서 흰 네모가 생기지 않게). */}
        {!hideHeading && (
          <span
            aria-hidden
            className="absolute inset-y-0 left-[17.5px] w-px bg-surface-secondary"
          />
        )}
        <MonthHeadingContent label={monthLabel(month, currentYear)} />
      </h2>
      <ul className="relative flex flex-col gap-3 pb-3">
        {month.items.map((item) => (
          <CompetitionRow
            key={item.competition.id}
            item={item}
            currentYear={currentYear}
            interest={interest}
            timeline
          />
        ))}
      </ul>
    </section>
  );
}

/**
 * 대회 한 줄 (#348). 달력 보기의 그날 대회 목록도 같은 줄을 쓴다.
 *
 * 왼쪽 날짜·요일, 오른쪽 회색 박스 — 대회 이름(굵게)·HOT · 관심(하트) → "장소 · 부문 · 대상"(회색) → 접수 칩.
 * 하트는 이름 줄 오른쪽 위에 둔다(#396) — 칩 줄 끝에 두면 접수 칩과 한 줄에서 다퉈, 이름에 붙은 '내 대회' 표시로 읽히게 올린다.
 * HOT은 칩 면 없이 이름 바로 뒤 글자로 붙인다 — 면을 두면 접수 칩과 색 면이 둘이 된다. 긴 이름이면 함께 줄을 넘는다.
 * 박스 어디를 눌러도 대회 상세가 열린다(#361) — 관심 하트만 따로 눌린다.
 * 남은 날(D-day)은 내가 관심 등록한 대회에만 접수 칩 안에 작게 붙인다(2026-11) — 모든 대회에 큰 숫자를 두면
 * 이름 자리를 빼앗는데, 챙겨 볼 날짜는 관심 대회뿐이다.
 */
export function CompetitionRow({
  item: { competition, registration },
  currentYear,
  interest,
  interestFrom = "competition_list",
  timeline = false,
}: {
  item: CompetitionListItem;
  currentYear: number;
  interest?: CompetitionInterest;
  /** 관심 기록(GA)의 자리 — 목록 · 달력 보기. */
  interestFrom?: Extract<
    CompetitionInterestFrom,
    "competition_list" | "competition_calendar"
  >;
  /** 목록 화면의 세로 타임라인 — 날짜 아래에서 다음 줄 날짜 위까지 세로 줄을 잇는다. */
  timeline?: boolean;
}) {
  const meta = metaLine(competition);
  const weekday = weekdayOf(competition.date);
  const interested = interest?.isInterested(competition.id) ?? false;

  return (
    <li className="relative flex items-start gap-2">
      {/* 세로 줄은 날짜 아래(top-14)에서 시작해 줄 사이 간격(gap-3·pb-3)까지 이어, 다음 날짜 위에서 멈춘다.
          날짜 칸은 바탕 없이 글자만 — 바탕을 깔면 맨 위 벨트 색 그라데이션 위에서 흰 네모로 보인다. */}
      {timeline && (
        <span
          aria-hidden
          className="absolute top-14 -bottom-3 left-[17.5px] w-px bg-surface-secondary"
        />
      )}
      <time
        dateTime={competition.date}
        className="relative flex h-14 w-9 flex-none flex-col items-center justify-center"
      >
        <span className="text-[18px] leading-[22px] font-bold text-text-primary tabular-nums">
          {Number(competition.date.slice(8, 10))}
        </span>
        <span
          className={cn(
            "text-[12px] leading-[16px] font-medium",
            weekday.index === 0 && "text-text-error",
            weekday.index === 6 && "text-primary",
            weekday.index > 0 && weekday.index < 6 && "text-text-secondary",
          )}
        >
          {weekday.label}
        </span>
      </time>
      <div className="relative min-w-0 flex-1 rounded-20 bg-surface-field px-4 pt-3.5 pb-3 transition-colors duration-120 has-[[data-detail-link]:active]:bg-surface-container-pressed">
        <div className="flex items-start gap-2">
          <h3 className="min-w-0 flex-1 text-[16px] leading-[22px] font-bold break-keep text-text-primary [overflow-wrap:anywhere]">
            <CompetitionDetailLink competitionId={competition.id}>
              {competition.name}
            </CompetitionDetailLink>
            {competition.popular ? (
              <span className="ml-0.5 inline-flex items-center align-[-3px] text-[13px] leading-none font-bold whitespace-nowrap text-text-error">
                {/* 불꽃과 HOT 글자가 한 자리에서 번갈아 나온다. 읽어 주는 이름은 뜻 그대로.
                    align -3px = 18px 불꽃의 가운데를 16px 이름 글자의 가운데(실측)에 맞춘 값. */}
                <HotMark size={18} />
                <span className="sr-only">관심 많은 대회</span>
              </span>
            ) : null}
          </h3>
          {interest ? (
            <InterestButton
              competitionName={competition.name}
              interested={interested}
              count={interest.countOf(competition.id)}
              onToggle={() =>
                interest.toggle(competition, { from: interestFrom })
              }
            />
          ) : null}
        </div>
        {meta ? (
          <p className="mt-0.5 text-[14px] leading-[20px] text-text-secondary">
            {meta}
          </p>
        ) : null}
        {registration ? (
          <div className="mt-2.5 flex">
            <RegistrationChip
              status={registration}
              // 남은 날은 관심 대회에만 — 챙겨 볼 날짜만 숫자로 띄운다.
              dday={interested}
              currentYear={currentYear}
            />
          </div>
        ) : null}
      </div>
    </li>
  );
}

/**
 * 접수 칩 끝에 붙는 남은 날 — 관심 대회에만 그린다.
 * 접수 중: "D-2"(당일은 "오늘 마감", 얼리버드 마감이 먼저면 "얼리버드 D-2") · 접수 예정: 여는 날 "11.10 오픈"
 * (해가 다르면 "2027.1.5 오픈"). 마감 대회는 없다.
 */
export function deadlineLabel(
  status: Exclude<RegistrationStatus, { kind: "closed" }>,
  currentYear: number,
): { text: string; urgent: boolean } {
  switch (status.kind) {
    case "open": {
      const earlyBird = status.deadline === "early-bird";
      const days = status.daysLeft === 0 ? "오늘 마감" : `D-${status.daysLeft}`;
      return { text: earlyBird ? `얼리버드 ${days}` : days, urgent: earlyBird };
    }
    case "upcoming": {
      const [year, month, day] = status.opensOn.split("-").map(Number);
      // 12월에 보는 내년 1월 오픈이 지난 날짜로 읽히지 않게 해가 다르면 연도를 붙인다.
      const date =
        year === currentYear ? `${month}.${day}` : `${year}.${month}.${day}`;
      return { text: `${date} 오픈`, urgent: false };
    }
  }
}

/**
 * 상태 칩 — 박스 아래 칩 줄의 알약.
 *
 * 칩은 모두 회색 박스 위에 흰 면으로 띄우고 글자색으로 나눈다 — 옅은 파랑·옅은 빨강 면은 회색 위에서 묻혀서,
 * 접수 중은 파랑 글자, HOT은 굵은 빨강 글자, 마감은 흐린 글자다.
 * 누르는 칩(필터 줄)과 헷갈리지 않게 테두리 없이 면만 쓴다. 폰에서 앞 아이콘이 읽히게 아이콘 16 · 높이 26 · 글자 13.
 * 앞 아이콘은 글자색을 따른다 — HOT의 불꽃만 제 색(빨강 + 노랑 속불)을 갖는다.
 */
export function StatusChip({
  tone,
  icon,
  children,
  size = "m",
  onDark,
}: {
  tone: "primary" | "neutral" | "disabled" | "hot";
  icon: ReactNode;
  children: ReactNode;
  /** s: 글 속 축소 카드(#379·#380) — 높이 22 · 글자 12 · 아이콘 14. */
  size?: "m" | "s";
  /**
   * 진한 면 위(곧 마감 배너, #396) — 밝은 면 칩은 진한 카드에서 혼자 튀어, 반투명 흰 면 + 흰 글자로 얹는다.
   * urgent(얼리버드 마감)는 목록처럼 빨강으로 읽히게 옅은 빨강 면 + 빨강 글자다.
   */
  onDark?: "plain" | "urgent";
}) {
  return (
    <span
      className={cn(
        "inline-flex h-[26px] items-center gap-1 rounded-full pr-2.5 pl-1.5 text-[13px] leading-none font-semibold whitespace-nowrap",
        !onDark &&
          tone === "primary" &&
          "bg-surface-container text-primary",
        !onDark &&
          tone === "neutral" &&
          "bg-surface-container text-text-secondary-strong",
        !onDark &&
          tone === "disabled" &&
          "bg-surface-container text-text-disabled",
        !onDark &&
          tone === "hot" &&
          "bg-surface-container font-bold text-text-error",
        onDark === "plain" && "bg-[var(--opacity-white-20)] text-text-on-dark",
        onDark === "urgent" &&
          "bg-[color-mix(in_srgb,var(--error)_12%,var(--bw-white))] text-text-error",
        // 작은 크기는 위 기본 크기를 덮어쓴다(cn이 뒤의 값을 남긴다).
        size === "s" && "h-[22px] gap-0.5 pr-2 pl-1 text-[12px] leading-none",
      )}
    >
      {icon}
      {children}
    </span>
  );
}

/**
 * 접수 상태 칩 — 모두 흰 면, 글자색으로 나눈다: 접수 중(파랑) · 접수 예정(진회색) · 접수 마감(흐린 글자).
 * 회색 카드 위에서 옅은 파랑 면은 카드와 섞여 칩 모양이 안 보여, 다른 칩과 같은 흰 면으로 띄운다.
 * `dday`면 칩 끝에 남은 날을 붙인다(가는 점으로 띄움). 얼리버드 마감은 칩 글자를 "얼리버드 D-2"로 바꾼다.
 * `surface="dark"`면 진한 카드(곧 마감 배너) 위 모양으로 그린다 — 같은 말·같은 아이콘이라 목록 줄과 같은 칩으로 읽힌다.
 */
export function RegistrationChip({
  status,
  dday,
  currentYear,
  size = "m",
  surface = "light",
}: {
  status: RegistrationStatus;
  dday: boolean;
  currentYear: number;
  size?: "m" | "s";
  surface?: "light" | "dark";
}) {
  const iconSize = size === "m" ? 16 : 14;
  const deadline =
    dday && status.kind !== "closed"
      ? deadlineLabel(status, currentYear)
      : null;
  const onDark =
    surface === "dark" ? (deadline?.urgent ? "urgent" : "plain") : undefined;
  const suffix = deadline ? (
    <>
      <span aria-hidden className="opacity-40">
        ·
      </span>
      <span className="font-bold tabular-nums">{deadline.text}</span>
    </>
  ) : null;
  switch (status.kind) {
    case "upcoming":
      return (
        <StatusChip
          size={size}
          onDark={onDark}
          tone="neutral"
          icon={<RegistrationIcon stage="before" size={iconSize} />}
        >
          접수 예정
          {suffix}
        </StatusChip>
      );
    case "closed":
      return (
        <StatusChip
          size={size}
          onDark={onDark}
          tone="disabled"
          icon={<RegistrationIcon stage="closed" size={iconSize} />}
        >
          접수 마감
        </StatusChip>
      );
    case "open":
      return (
        <StatusChip
          size={size}
          onDark={onDark}
          tone="primary"
          icon={<RegistrationIcon stage="open" size={iconSize} />}
        >
          {/* 얼리버드 마감이 먼저면 "얼리버드 D-2"만 — 칩이 한 줄에 들어가게 줄이고, 파란 칩 안에 빨강을 섞지 않는다. */}
          {deadline?.urgent ? (
            <span className="font-bold tabular-nums">{deadline.text}</span>
          ) : (
            <>접수 중{suffix}</>
          )}
        </StatusChip>
      );
  }
}

/**
 * 관심 버튼 (#335·#348) — 칩 줄 끝의 하트와 익명 관심 수.
 *
 * 커뮤니티 글의 좋아요와 같은 하트·색 토큰을 쓴다: 등록 전 옅은 회색 선, 등록하면 빨강 채움.
 * 관심 수는 아무도 없으면 빼서 "0"이 줄마다 늘어서지 않게 한다. 누가 눌렀는지는 보여 주지 않는다.
 * 보이는 크기는 칩 줄 높이에 맞추고, 누를 자리는 음수 여백으로 44×44를 지킨다.
 * 움직임도 커뮤니티 좋아요와 같다: 누르는 동안 살짝 눌렸다 놓으면 스프링으로 돌아오고, 켜지는 순간 하트가 톡 부푼다.
 */
export function InterestButton({
  competitionName,
  interested,
  count,
  onToggle,
}: {
  competitionName: string;
  interested: boolean;
  count: number;
  onToggle: () => void;
}) {
  const pop = usePopOnActivate(interested);
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={interested}
      aria-label={`${competitionName} 관심 등록${count > 0 ? `, 관심 ${count}명` : ""}`}
      className={cn(
        "relative -my-2.5 -mr-2 flex min-h-11 min-w-11 flex-none items-center justify-center gap-1 rounded-10 px-2",
        SURFACE_PRESS,
        REACTION_PRESS_MOTION,
      )}
    >
      <span className={cn("inline-flex", pop && REACTION_POP_MOTION)}>
        <HeartIcon
          size={18}
          filled={interested}
          className={
            interested
              ? "text-reaction-bar-active-like-icon"
              : "text-reaction-bar-default-icon"
          }
        />
      </span>
      {count > 0 ? (
        <span
          className={cn(
            "text-[12px] leading-[15px] tabular-nums",
            interested
              ? "text-reaction-bar-active-count-text"
              : "text-reaction-bar-default-count-text",
          )}
        >
          {count}
        </span>
      ) : null}
    </button>
  );
}

const WEEKDAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"] as const;

/** "YYYY-MM-DD" → 요일. 날짜만 있는 값이라 UTC로 계산해 실행 환경 타임존과 무관하게 같다. */
export function weekdayOf(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const index = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return { index, label: WEEKDAY_LABELS[index] };
}

const DIVISION_LABELS: Record<CompetitionDivision, string> = {
  gi: "도복",
  nogi: "노기",
};

/** "도복 · 노기" 순서의 부문 이름들 — 상세의 종목 줄도 같은 순서를 쓴다. */
export function divisionLabels(competition: Competition): string[] {
  return (["gi", "nogi"] as const)
    .filter((division) => competition.divisions.includes(division))
    .map((division) => DIVISION_LABELS[division]);
}

/** "서울 송파 · 도복 · 노기 · 키즈" — 부문은 도복 → 노기 순, 대상은 제한된 대회만. */
export function metaLine(competition: Competition) {
  const divisions = divisionLabels(competition);

  return [competition.place.trim(), ...divisions, competition.audience?.trim()]
    .filter(Boolean)
    .join(" · ");
}
