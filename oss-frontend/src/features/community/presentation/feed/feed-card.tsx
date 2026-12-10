"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

import type { Belt } from "@/features/community/domain/belt";
import { BeltAvatar } from "@/features/community/presentation/belt-avatar";
import { CoachBadge } from "@/features/community/presentation/coach-badge";
import { OperatorBadge } from "@/features/community/presentation/operator-badge";
import {
  IMAGE_MAX_HEIGHT,
  IMAGE_MIN_HEIGHT,
} from "@/features/community/presentation/image-aspect";
import {
  ImageLoadError,
  type ImageReveal,
  imageRevealClassName,
  readSettledImage,
  revealOnAttach,
  revealOnLoad,
  withRetryParam,
} from "@/features/community/presentation/image-fallback";
import {
  REACTION_HIT_AREA,
  REACTION_ICON_SIZE,
  REACTION_POP_MOTION,
  REACTION_PRESS_MOTION,
} from "@/features/community/presentation/comment-reaction-styles";
import { HighlightedText } from "@/features/community/presentation/search/highlighted-text";
import { usePopOnActivate } from "@/features/community/presentation/use-pop-on-activate";
import { cn } from "@/shared/lib/cn";
import { IMAGE_OUTLINE_CLASS } from "@/features/community/presentation/image-outline";
import {
  AVATAR_IMAGE_TRANSFORM,
  FEED_IMAGE_TRANSFORM,
  resizeImageKitUrl,
} from "@/shared/lib/image-resize";
import {
  BookmarkIcon,
  CommentIcon,
  HeartIcon,
  MoreVerticalIcon,
  PersonIcon,
} from "@/shared/ui/icons";
import { RelativeTime } from "@/shared/ui/relative-time";

// 본문 말줄임 줄 수는 Tailwind 정적 클래스 `line-clamp-3`이 단일 출처다.
// (Tailwind는 동적 클래스명을 감지하지 못하므로 상수 보간 대신 클래스로 고정)

export type FeedAuthor = {
  name: string;
  /** 프로필 이미지 URL. 없으면 빈 원 플레이스홀더. */
  avatarUrl?: string;
  /** 벨트·그랄(#265). 사진 둘레에 벨트를 그린다(BeltAvatar). 없으면 회색 점선. */
  belt?: Belt | null;
  /** 관장·사범 인증(#272). true면 닉네임 뒤에 인증 배지를 붙인다. */
  isCoach?: boolean;
  /** 운영자 계정(#595). true면 닉네임(관장·사범 인증이 있으면 그 뒤)에 '운영자' 배지를 붙인다. */
  isOperator?: boolean;
};

export type FeedImage = {
  url: string;
  /** 대체 텍스트(접근성). 장식이면 빈 문자열. */
  alt?: string;
  /** 원본 픽셀 크기. 있으면 CLS(레이아웃 시프트) 예방에 사용. */
  width?: number;
  height?: number;
};

export type FeedReactionCounts = {
  comments: number;
  likes: number;
  bookmarks: number;
};

export type FeedCardProps = {
  author: FeedAuthor;
  /** 작성 시각(ISO 8601, 오프셋 명시). 공통 상대 시간 규칙으로 표시한다(#188). */
  createdAt: string;
  /** 카테고리명(#177). 제목 아래 메타행에서 날짜 앞에 표시. 빈 값이면 생략. */
  categoryName?: string;
  title: string;
  body: string;
  /** 0개=없음 / 1개=단일 / N개=대표 1장 + "+N" 뱃지. */
  images?: FeedImage[];
  counts: FeedReactionCounts;
  // 상태는 상위가 소유(controlled). 카드는 표현만 하고 토글 결과를 콜백으로 위임한다.
  /** 내가 댓글을 남겼는지 — 활성 시 댓글 아이콘이 채워진다(토글 아님, 상태 표시). */
  commented?: boolean;
  liked?: boolean;
  bookmarked?: boolean;
  /** 카드 탭 → 상세 진입. 카드 전체 영역이 대상이고, 내부 버튼(더보기·리액션·⋮)은 제외된다. */
  onPress?: () => void;
  onPressComment?: () => void;
  onToggleLike?: () => void;
  onToggleBookmark?: () => void;
  onPressMore?: () => void;
  /**
   * 헤더 우측 ⋮ 슬롯. 메뉴 항목은 소유자 여부·삭제/신고 API를 알아야 해 카드가 소유하지 않는다
   * → 호출부가 트리거+드롭다운을 통째로 넘긴다(FeedCardMenu). 없으면 onPressMore 버튼으로 폴백.
   */
  menu?: ReactNode;
  /**
   * 작성자 행(아바타·닉네임)을 감춘다. 모든 카드가 내 글인 목록(내 커뮤니티 활동 · 쓴 글)용 —
   * 같은 이름이 카드마다 반복될 뿐이라 뺀다. ⋮는 제목행 우측으로 올라간다. 기본 false.
   */
  hideAuthor?: boolean;
  /**
   * 작성자(아바타·닉네임) 탭. 있으면 그 묶음이 버튼이 되고, 카드 전체 탭(onPress)과 분리된다.
   * 어디로 갈지(내 커뮤니티 활동 등)는 호출부가 정한다 — 카드는 화면 이동을 모른다.
   */
  onPressAuthor?: () => void;
  /** 본문·사진 아래에 붙는 카드(글이 고른 대회, #379). 카드 속 링크·버튼은 글 상세로 가지 않는다. */
  attachment?: ReactNode;
  /** 검색 결과(#591) — 제목 · 본문에서 이 단어가 든 자리를 표시한다(HighlightedText). */
  highlightWords?: readonly string[];
  className?: string;
};

/**
 * 커뮤니티 피드 카드.
 *
 * 기본 사용은 단일 props(`<FeedCard ... />`)로 단순하게. 내부 구성요소(Header/Body/Images/Reactions)는
 * 함께 export해 두어, 투표·공지 등 카드 변형이 생기면 합성으로 확장할 수 있다.
 *
 * 색상은 `feed-card-*` / `reaction-bar-*` 토큰만 사용한다(하드코딩 색상 없음).
 */
export function FeedCard({
  author,
  createdAt,
  categoryName,
  title,
  body,
  images,
  counts,
  commented = false,
  liked = false,
  bookmarked = false,
  onPress,
  onPressComment,
  onToggleLike,
  onToggleBookmark,
  onPressMore,
  menu,
  hideAuthor = false,
  onPressAuthor,
  attachment,
  highlightWords,
  className,
}: FeedCardProps) {
  const hasImages = images !== undefined && images.length > 0;

  // 카드 전체 영역(본문·이미지·여백) 탭으로 상세에 들어간다.
  // 카드를 <button>으로 감싸면 내부 버튼(더보기·리액션·⋮)이 중첩되므로, article에 클릭만 얹고
  // 이벤트 출처가 버튼/링크면 무시한다 — 예외 영역을 호출부가 따로 표시할 필요가 없다.
  // 키보드·스크린리더 진입점은 제목 버튼이 그대로 담당한다(article에 role/tabIndex를 더하면
  // 같은 동작의 탭 스톱이 중복되고, 그 안의 버튼들과 위젯 중첩이 된다).
  function handleCardPress(event: MouseEvent<HTMLElement>) {
    if (!onPress) return;
    if (event.target instanceof Element && event.target.closest("button, a")) {
      return;
    }
    onPress();
  }

  return (
    <article
      onClick={onPress ? handleCardPress : undefined}
      className={cn(
        // 글은 화면 좌우 16에 그대로 두고, 눌림 면만 글 바깥으로 위아래 12·좌우 8 넓힌다(mx-2 + px-2 + py-3).
        // 면은 화면 끝에서 8 떨어지고 모서리는 20(안쪽 이미지 16 + 여백 8에 맞춘 값)이다.
        "mx-2 flex flex-col rounded-20 bg-surface-container px-2 py-3",
        // 누르는 동안 바탕이 옅게 어두워지며 98%로 살짝 눌렸다가(100ms) 놓으면 스프링으로 돌아온다(500ms).
        // :active는 눌린 요소의 조상에도 걸려 안쪽 버튼(리액션·⋮·더보기)을 눌러도 카드가 반응한다
        // → 안에 눌린 버튼/링크가 있으면(not-has) 빼서, 카드 자체를 누를 때만 반응하게 한다.
        onPress && [
          "cursor-pointer",
          "active:not-has-[:is(button,a):active]:bg-surface-container-pressed",
          // 크기는 스프링으로 튀지만 바탕색에 스프링을 걸면 색이 넘쳐 번쩍이므로 색은 120ms 감속으로 따로 둔다.
          "motion-safe:[transition:scale_500ms_var(--ease-spring-wobbly),background-color_120ms_ease-out]",
          "motion-safe:active:[transition:scale_100ms_ease-out,background-color_120ms_ease-out]",
          "motion-safe:active:not-has-[:is(button,a):active]:scale-[0.98]",
        ],
        className,
      )}
    >
      {hideAuthor ? null : (
        <FeedCardHeader
          author={author}
          onPressMore={onPressMore}
          onPressAuthor={onPressAuthor}
          menu={menu}
        />
      )}
      {/* 헤더행 → 제목행 8(mt-2). 헤더 높이는 벨트 아바타(32)가 정한다. 붙여 두면 제목이 작성자 줄에 딸려 보여서,
          제목→메타(4)보다 넓게 띄워 "누가"와 "무엇"을 가른다.
          작성자 행을 감추면 제목행이 카드 맨 위이고 ⋮가 그 우측에 붙는다.
          시각 보정: 동그란 벨트 아바타는 왼쪽 끝이 한 점이라 같은 x에 둔 글줄이 왼쪽으로 튀어 보인다 → 글줄만 2 들인다. */}
      <FeedCardBody
        className={hideAuthor ? undefined : "mt-2 pl-0.5"}
        title={title}
        body={body}
        categoryName={categoryName}
        createdAt={createdAt}
        onPress={onPress}
        highlightWords={highlightWords}
        trailing={
          hideAuthor ? (
            <FeedCardMoreSlot menu={menu} onPressMore={onPressMore} />
          ) : undefined
        }
      />
      {hasImages ? <FeedCardImages images={images} className="mt-3" /> : null}
      {/* 글이 고른 대회 카드(#379) — 본문·사진 아래, 리액션 위. 사진과 같은 간격(12)으로 붙인다. */}
      {attachment ? <div className="mt-3">{attachment}</div> : null}
      {/* 본문행 → 리액션행: 여백 없음. 아이콘(20)을 감싼 버튼(32)의 위쪽 6이 보이는 간격이 된다.
          사진 → 리액션행: 6을 더해(mt-1.5) 보이는 간격 12 — 본문→사진(mt-3)과 같다.
          사진은 면이 꽉 차 있어 글자보다 경계가 뚜렷하므로, 6만 두면 아이콘이 사진에 붙어 보인다. */}
      <FeedCardReactions
        className={hasImages || attachment ? "mt-1.5" : undefined}
        counts={counts}
        commented={commented}
        liked={liked}
        bookmarked={bookmarked}
        onPressComment={onPressComment}
        onToggleLike={onToggleLike}
        onToggleBookmark={onToggleBookmark}
      />
    </article>
  );
}

/**
 * 카드 헤더 아바타 (size-6, 폴백 아이콘 16).
 *
 * src가 없거나 이미지 로드에 실패하면(onError) 기본 아이콘(PersonIcon)으로 폴백한다 — 엑박 방지.
 * SSR로 그려진 <img>는 하이드레이션 전에 error가 나 onError를 놓칠 수 있어, 마운트 시
 * 이미 로드 실패한(complete && naturalWidth===0) 상태를 직접 감지해 폴백 처리한다.
 */
function FeedCardAvatar({
  avatarUrl,
  className = "size-6",
}: {
  avatarUrl?: string;
  /** 크기. 벨트 아바타 안에서는 사진 칸을 꽉 채운다(size-full). */
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [reveal, setReveal] = useState<ImageReveal>(undefined);

  // 받는 중이던 사진만 다 불러온 뒤에 옅게 나타나게 한다. 하이드레이션 전에 끝난 이미지는 이벤트를
  // 놓치므로 부착 시점에 직접 확인한다.
  const detectSettledImage = useCallback((img: HTMLImageElement | null) => {
    if (!img) return;
    if (readSettledImage(img) === "failed") setFailed(true);
    setReveal(revealOnAttach(img));
  }, []);

  const showImage = Boolean(avatarUrl) && !failed;

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-feed-card-header-avatar-bg text-icon-subtle",
        className,
      )}
    >
      {showImage ? (
        // 공통 컴포넌트라 호출처 이미지 도메인이 다양 → next/image 설정 의존을 피해 plain img 사용.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={detectSettledImage}
          // 24px로 보이는 사진을 1024px 원본(약 290KB)으로 받지 않게 줄여 받는다(jiu-jitsu-ios#261).
          src={
            avatarUrl
              ? resizeImageKitUrl(avatarUrl, AVATAR_IMAGE_TRANSFORM)
              : undefined
          }
          alt=""
          // 남의 프로필 사진을 꾹 눌러 저장·공유하지 못하게 iOS 기본 메뉴와 끌기를 막는다(#306).
          draggable={false}
          onContextMenu={(e) => e.preventDefault()}
          className={cn(
            "size-full select-none object-cover [-webkit-touch-callout:none]",
            imageRevealClassName(reveal),
          )}
          onLoad={() => setReveal(revealOnLoad)}
          onError={() => setFailed(true)}
        />
      ) : (
        // 동그라미 배경은 유지하고 기본 아이콘만 16x16으로(가운데 정렬은 span이 담당)
        <PersonIcon size={16} />
      )}
    </span>
  );
}

export function FeedCardHeader({
  author,
  onPressMore,
  onPressAuthor,
  menu,
}: {
  author: FeedAuthor;
  onPressMore?: () => void;
  onPressAuthor?: () => void;
  menu?: ReactNode;
}) {
  const authorContent = (
    <>
      {/* key=URL: 아바타 URL이 바뀌면 컴포넌트를 재마운트해 폴백 상태(failed)를 초기화한다.
          사진 둘레에 벨트를 그린다(#265, 사진 24 · 틈 1 · 테두리 3 = 32). 벨트가 없으면 회색 점선.
          36은 닉네임(14)보다 너무 커 보여 한 단계 줄였다 — 글 상세·댓글도 같은 32로 맞춘다(#299). */}
      <BeltAvatar belt={author.belt ?? null} size="card">
        <FeedCardAvatar
          key={author.avatarUrl ?? "none"}
          avatarUrl={author.avatarUrl}
          className="size-full"
        />
      </BeltAvatar>
      {/* 아바타→닉네임 6. 닉네임: Body S(Pretendard Medium 14), text-primary — 글 상세 작성자 줄(PostAuthorRow)과
          같은 크기·색으로 맞춰 목록에서 상세로 넘어가도 이름 글자가 바뀌지 않는다.
          본문·제목을 키울 때 함께 키우지 않는다 — 본문(16)보다 작아야 "누가"가 "무엇"보다 앞서지 않는다. */}
      <span className="ml-1.5 text-body-s text-text-primary">
        {author.name}
      </span>
      {/* 관장·사범 배지(#272): 닉네임에 붙여 둔다(간격 2). */}
      {author.isCoach ? (
        <span className="ml-0.5 flex">
          <CoachBadge />
        </span>
      ) : null}
      {/* 운영자 배지(#595): 앞 글자 · 인증 배지와 6 — 댓글의 '작성자' 배지와 같은 간격. */}
      {author.isOperator ? (
        <span className="ml-1.5 flex">
          <OperatorBadge />
        </span>
      ) : null}
    </>
  );

  return (
    // 헤더는 items-start: user-header 묶음을 카드 헤더 좌상단에 붙인다.
    // 벨트 아바타(32)가 헤더 높이를 결정하고, 더보기 버튼(28)은 위쪽 정렬로 남는다.
    <header className="flex items-start">
      {/* user-header: 아바타·닉네임 묶음. 좌상단 정렬, 묶음 내부는 수직 가운데.
          날짜는 제목 아래 메타행(카테고리·날짜)으로 이동했다(#177).
          작성자 탭이 있으면 묶음 전체가 버튼이다 — 카드 탭(handleCardPress)은 버튼 출처를 무시하고,
          전파도 여기서 끊어 상세가 함께 열리지 않게 한다. */}
      {onPressAuthor ? (
        <button
          type="button"
          data-ga="author"
          onClick={(event) => {
            event.stopPropagation();
            onPressAuthor();
          }}
          className="flex items-center text-left"
        >
          {authorContent}
        </button>
      ) : (
        <div className="flex items-center">{authorContent}</div>
      )}
      <FeedCardMoreSlot
        menu={menu}
        onPressMore={onPressMore}
        className="ml-auto"
      />
    </header>
  );
}

/**
 * 카드 ⋮ 자리. 헤더 우측이 기본이고, 작성자 행을 감춘 카드(hideAuthor)는 제목행 우측에 놓는다.
 * menu 슬롯이 우선이고, 없으면 onPressMore 버튼으로 폴백한다.
 */
function FeedCardMoreSlot({
  menu,
  onPressMore,
  className,
}: {
  menu?: ReactNode;
  onPressMore?: () => void;
  className?: string;
}) {
  // 드롭다운을 버튼 기준으로 띄우려면 앵커가 필요해 relative 래퍼로 감싼다.
  if (menu) return <div className={cn("relative", className)}>{menu}</div>;
  if (!onPressMore) return null;

  return (
    <button
      type="button"
      data-ga="feed_menu"
      onClick={onPressMore}
      aria-label="게시물 메뉴 열기"
      className={cn(
        // 보이는 크기는 28x32 그대로, 누르는 자리만 보이지 않게 44x44로 넓힌다.
        "relative inline-flex h-7 w-8 items-center justify-center text-feed-card-header-more-icon before:absolute before:-inset-x-1.5 before:-inset-y-2 before:content-['']",
        className,
      )}
    >
      <MoreVerticalIcon size={16} />
    </button>
  );
}

export function FeedCardBody({
  title,
  body,
  categoryName,
  createdAt,
  onPress,
  trailing,
  highlightWords,
  className,
}: {
  title: string;
  body: string;
  categoryName?: string;
  createdAt: string;
  onPress?: () => void;
  /** 찾은 말 표시(#591). 없으면 글 그대로. */
  highlightWords?: readonly string[];
  /** 제목행 우측 요소(작성자 행을 감춘 카드의 ⋮). 제목은 그 앞에서 말줄임된다. */
  trailing?: ReactNode;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const bodyRef = useRef<HTMLParagraphElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);

  // 3줄 클램프가 한 번에 툭 풀리지 않게, 접힌 높이 → 전체 높이로 600ms 동안 늘린다(400ms는 빨랐다).
  // 시작 높이는 본문 위 끝부터 "더보기" 아래 끝까지 — 버튼이 사라지는 자리를 본문이 그대로 이어받아
  // 아래 리액션행이 위로 튀었다 내려오지 않는다. 클램프를 풀어야 전체 높이를 잴 수 있어
  // flushSync로 펼친 상태를 먼저 그린 뒤 잰다.
  function handleExpand() {
    const el = bodyRef.current;
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (!el || reduceMotion) {
      setExpanded(true);
      return;
    }
    const top = el.getBoundingClientRect().top;
    const bottom = (moreRef.current ?? el).getBoundingClientRect().bottom;
    flushSync(() => setExpanded(true));
    el.animate(
      [
        { height: `${bottom - top}px`, overflow: "hidden" },
        { height: `${el.scrollHeight}px`, overflow: "hidden" },
      ],
      // = ease-smooth-out 토큰(motion.css). WAAPI는 CSS 변수를 못 읽어 값을 그대로 쓴다.
      { duration: 600, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
  }

  // 카드는 끝 공백 · 빈 줄을 그리지 않는다(#677) — whitespace-pre-wrap이라 보이는 글이 3줄이어도
  // 끝 빈 줄이 4번째 줄로 재져 펼칠 것 없는 '더보기'가 붙었다. 상세 본문은 그대로 둔다.
  const shownBody = body.trimEnd();

  // 클램프된 상태에서 실제 높이가 보이는 높이를 넘으면 "더보기"를 노출한다.
  // 폭이 바뀔 때마다(첫 표시 · 회전 · 넓은 화면) 다시 잰다(#677) — 한 번만 재면, 앱이 화면에 붙이기 전
  // 미리 불러 둔 웹뷰(폭 0 · 임시 폭)에서 잰 '넘침'이 그대로 남았다. 폭이 0이면 판정을 미룬다(붙으면 다시 불림).
  // 펼친 뒤에는 재측정하지 않는다(early return) — 깜빡임/불필요 측정 방지.
  useEffect(() => {
    if (expanded) return;
    const el = bodyRef.current;
    // 본문 줄이 없으면(내용 없는 글로 수정됨) 남아 있던 '더보기'도 내린다.
    if (!el) {
      setOverflowing(false);
      return;
    }
    const measure = () => {
      if (el.clientWidth === 0) return;
      setOverflowing(el.scrollHeight > el.clientHeight + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [shownBody, expanded]);

  // 제목은 목록에서 글마다 하나뿐인 제목줄이라 h2로 둔다(모양은 그대로). 누를 수 있으면 h2 안에 버튼을 둔다.
  const titleTextClass =
    "line-clamp-2 text-left text-title-3 wrap-anywhere break-keep text-feed-card-body-title-text";
  const renderTitle = (className: string) =>
    onPress ? (
      <h2 className={className}>
        <button
          type="button"
          onClick={onPress}
          className={cn(titleTextClass, "w-full")}
        >
          <HighlightedText text={title} words={highlightWords} />
        </button>
      </h2>
    ) : (
      <h2 className={cn(titleTextClass, className)}>
        <HighlightedText text={title} words={highlightWords} />
      </h2>
    );

  return (
    // 제목행 → 메타행 4 (gap-1), 메타행 → 본문행 8 (gap-1 + 본문 mt-1)
    <div className={cn("flex flex-col gap-1", className)}>
      {/* 제목: Title 3(18/28/600) — 글 상세 제목과 같은 토큰이라 목록에서 상세로 넘어가도 글자가 바뀌지 않는다.
          카드에서 가장 먼저 읽히는 줄. 본문(15 Regular)과 크기·굵기 둘 다로 가른다. 넘치면 2줄까지 보이고 그 뒤는 말줄임. */}
      {trailing ? (
        // 제목 첫 줄 높이(28)가 ⋮(28)와 같아 위쪽 정렬만으로 첫 줄 세로 가운데에 맞는다.
        // 제목은 min-w-0 + flex-1이라 ⋮ 앞에서 줄이 바뀌고 그 아래로 파고들지 않는다.
        <div className="flex items-start">
          {renderTitle("min-w-0 flex-1")}
          <div className="ml-2 shrink-0">{trailing}</div>
        </div>
      ) : (
        // 오른쪽 32(pr-8)는 바로 위 헤더 ⋮(32) 폭 — 긴 제목이 ⋮ 바로 아래까지 달려 붙지 않고
        // ⋮ 안쪽 선에서 줄이 바뀐다.
        renderTitle("pr-8")
      )}
      {/* 메타행: 카테고리·날짜. Pretendard Regular 13/18, 항목 간격 10(gap-2.5). 12는 홈 목록에서 작게 읽혀 한 칸 올렸다
          (12/02 상세처럼 12로 맞춰 봤다가 너무 작아 13으로 되돌림).
          카테고리는 한 칸 진하게(category-text), 날짜는 옅게 — "무엇"과 "언제"가 한 단어처럼 읽히지 않게. */}
      <div className="flex items-center gap-2.5 text-[13px] leading-[18px] font-normal text-feed-card-header-date-text">
        {categoryName ? (
          <span className="text-feed-card-header-category-text">
            {categoryName}
          </span>
        ) : null}
        <RelativeTime iso={createdAt} />
      </div>
      {/* 본문: Regular 15/22, 메타행 아래 8 — 글 상세 본문과 같은 크기(16은 크게 읽혀 12/02 둘 다 15로). 위계는 제목의 굵기가 맡는다.
          색은 제목 다음 칸(text-secondary-strong). 내용 없는 글(#589)은 줄째 빼 빈 자리가 남지 않게 한다. */}
      {shownBody.trim() ? (
        <p
          ref={bodyRef}
          className={cn(
            "mt-1 whitespace-pre-wrap wrap-anywhere break-keep text-[15px] leading-[22px] font-normal text-feed-card-body-text",
            !expanded && "line-clamp-3",
          )}
        >
          <HighlightedText text={shownBody} words={highlightWords} />
        </p>
      ) : null}
      {!expanded && overflowing ? (
        <button
          ref={moreRef}
          type="button"
          data-ga="body_more"
          onClick={handleExpand}
          // 본문과 같은 15/22. 누르는 자리만 위아래 11 · 좌우 8 넓혀 44 높이로(보이는 글자 자리는 그대로).
          className="relative self-start text-[15px] leading-[22px] font-normal text-feed-card-body-more-text before:absolute before:-inset-x-2 before:-inset-y-[11px] before:content-['']"
        >
          더보기
        </button>
      ) : null}
    </div>
  );
}

export function FeedCardImages({
  images,
  className,
}: {
  images: FeedImage[];
  className?: string;
}) {
  const [cover, ...rest] = images;
  if (!cover) return null;

  return (
    // key=URL: 대표 이미지가 바뀌면 재마운트해 폴백·재시도 상태를 초기화한다(아바타와 동일 패턴).
    <FeedCardCover
      key={cover.url}
      // 대체 텍스트를 따로 받지 않았으면 장수로 읽힌다 — 대표 1장만 보여도 몇 장짜리 글인지 알게.
      image={{ ...cover, alt: cover.alt ?? `사진 ${images.length}장` }}
      // 목록은 대표 1장만 노출하므로, 나머지 장수는 대표 위 +N 오버레이로만 알린다.
      extraCount={rest.length}
      className={className}
    />
  );
}

/**
 * 대표 이미지 1장 + `+N` 오버레이 + 로드 실패 폴백.
 *
 * 실패하면 빈 회색 박스 대신 안내와 재시도를 보여준다 — 아바타(FeedCardAvatar)와 같은 원칙이되,
 * 본문 이미지는 대체 아이콘으로 끝낼 수 없어 복구 수단(재시도)까지 준다.
 * 재시도는 이 이미지만 다시 받고(cache-bust), 성공하면 폴백이 풀린다.
 */
function FeedCardCover({
  image,
  extraCount,
  className,
}: {
  image: FeedImage;
  extraCount: number;
  className?: string;
}) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  // 등장(투명→옅게)은 자리 잡기(loaded)와 따로 둔다 — 이미 받은 사진은 자리는 풀되 숨기지 않는다.
  const [reveal, setReveal] = useState<ImageReveal>(undefined);

  // 커버는 성공도 봐야 한다 — 로드 전 자리를 잡아둔 플레이스홀더를 성공 시점에 풀기 때문이다.
  // 재시도는 실패 폴백을 거쳐 새 img로 붙으므로 여기서 등장 상태도 새로 정해진다.
  const detectSettledImage = useCallback((img: HTMLImageElement | null) => {
    if (!img) return;
    const settled = readSettledImage(img);
    if (settled === "failed") setFailed(true);
    else if (settled === "loaded") setLoaded(true);
    setReveal(revealOnAttach(img));
  }, []);

  function handleRetry() {
    setFailed(false);
    // 다시 받는 동안에도 자리는 잡혀 있어야 하므로 플레이스홀더 상태로 되돌린다.
    setLoaded(false);
    setAttempt((value) => value + 1);
  }

  if (failed) {
    return (
      <ImageLoadError
        onRetry={handleRetry}
        className={className}
        // 로드 전 플레이스홀더와 같은 343:220 — 실패해도 확보한 영역이 그대로 유지된다.
        sizeClassName="aspect-[343/220]"
      />
    );
  }

  return (
    // 로드 전 자리 색은 이 칸이 깐다 — 사진은 다 불러오기 전까지 투명했다가 옅게 나타난다.
    <div
      className={cn(
        "relative overflow-hidden rounded-2xl bg-surface-secondary",
        IMAGE_OUTLINE_CLASS,
        className,
      )}
    >
      {/* 가로는 카드 내용 폭(= 화면 폭 − 32)에 꽉 채운다. */}
      {/* 높이는 원본 비율대로 자동. 허용 비율 4:5 ~ 1.91:1 밖이면 object-cover가 center crop. */}
      {/* 규격은 상세 1장과 같고 상수는 image-aspect.ts가 단일 출처다(#121). */}
      {/* 비어 있을 때 채움색: Color/Cool Gray/50(= surface/secondary) — 바깥 칸의 바탕 */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={detectSettledImage}
        // 카드 폭만큼만 받는다(jiu-jitsu-ios#261). 화면 밖 카드의 사진은 스크롤해 다가갈 때 받는다 —
        // 앱은 첫 화면을 띄울 때 이 사진들까지 기다리지 않게 된다(lazy는 load 이벤트를 붙잡지 않는다).
        // '다시 시도'부터는 원본 주소로 받는다 — 줄인 주소가 실패한 경우 같은 주소만 다시 부르면 끝내 못 받는다.
        src={
          attempt === 0
            ? resizeImageKitUrl(image.url, FEED_IMAGE_TRANSFORM)
            : withRetryParam(image.url, attempt)
        }
        loading="lazy"
        decoding="async"
        alt={image.alt ?? ""}
        // 서버는 원본 치수를 내려주지 않고, 요청도 접었다(jiu-jitsu-org/jiu-jitsu-backend#116
        // — 기능 결함이 아니라 시프트 품질 문제라 감수하기로 확정). 그래서 실사용에서는 늘
        // undefined이고, 로드 전 높이는 아래 343:220 플레이스홀더가 근사로 잡는다. 원본 비율이
        // 다른 장은 로드 순간 한 번 보정 시프트가 남는다.
        // 값을 넘기는 호출부가 생기면 아래 플레이스홀더 분기가 속성 비율을 덮어쓰지 않게 손봐야 한다.
        width={image.width}
        height={image.height}
        onLoad={() => {
          setLoaded(true);
          setReveal(revealOnLoad);
        }}
        onError={() => setFailed(true)}
        // 로드 전에는 아래 aspect 클래스가 높이를 잡는다 — 같이 주면 서로 싸우므로 그때는 걸지 않는다.
        style={
          loaded
            ? { minHeight: IMAGE_MIN_HEIGHT, maxHeight: IMAGE_MAX_HEIGHT }
            : undefined
        }
        className={cn(
          // block: inline 이미지의 baseline 여백을 없애 뱃지가 이미지 하단에 정확히 붙게 한다.
          "block w-full object-cover object-center",
          imageRevealClassName(reveal),
          // 로드 전에는 기준 비율 343:220으로 자리를 잡는다. 높이 0으로 시작해 로드 순간
          // 아래 요소를 밀어내는 시프트를 막는 게 목적이고, 실패 폴백도 같은 343:220이라
          // 어느 쪽으로 끝나든 확보한 영역이 그대로 유지된다.
          !loaded && "aspect-[343/220]",
        )}
      />
      {extraCount > 0 ? (
        // 이미지 우하단에 여백 없이 붙는 36x36 뱃지. 이미지 안쪽으로 파고드는 좌상단만 8로 깎고,
        // 우하단은 이미지 모서리 곡률(16)을 따른다 — iOS 웹뷰에서 부모 overflow-hidden이
        // 절대배치 자식을 라운드대로 못 자르는 경우가 있어 부모 클리핑에만 기대지 않는다.
        // 장수는 대표 사진의 대체 텍스트("사진 n장")가 읽으므로 "+4"는 읽지 않는다.
        <span
          aria-hidden
          className="text-body-s absolute bottom-0 right-0 inline-flex size-9 items-center justify-center rounded-br-2xl rounded-tl-lg bg-feed-card-image-badge-bg text-feed-card-image-badge-text"
        >
          +{extraCount}
        </span>
      ) : null}
    </div>
  );
}

export function FeedCardReactions({
  counts,
  commented = false,
  liked = false,
  bookmarked = false,
  onPressComment,
  onToggleLike,
  onToggleBookmark,
  className,
}: {
  counts: FeedReactionCounts;
  commented?: boolean;
  liked?: boolean;
  bookmarked?: boolean;
  onPressComment?: () => void;
  onToggleLike?: () => void;
  onToggleBookmark?: () => void;
  className?: string;
}) {
  // 우측 정렬. 항목 간 간격은 각 버튼의 좌우 패딩이 담당하므로 별도 gap을 두지 않는다.
  return (
    <div className={cn("flex items-center justify-end", className)}>
      <ReactionButton
        icon={<CommentIcon size={REACTION_ICON_SIZE} filled={commented} />}
        count={counts.comments}
        // 댓글은 상세로 가는 버튼이라 켜짐(aria-pressed) 대신 라벨로 내 댓글이 있음을 알린다.
        label={
          commented
            ? `댓글 ${counts.comments}개, 내 댓글 있음`
            : `댓글 ${counts.comments}개`
        }
        active={commented}
        activeColorClass="text-reaction-bar-active-comment-icon"
        onClick={onPressComment}
      />
      <ReactionButton
        icon={<HeartIcon size={REACTION_ICON_SIZE} filled={liked} />}
        count={counts.likes}
        label={`좋아요 ${counts.likes}개`}
        active={liked}
        activeColorClass="text-reaction-bar-active-like-icon"
        popOnActivate
        onClick={onToggleLike}
      />
      <ReactionButton
        icon={<BookmarkIcon size={REACTION_ICON_SIZE} filled={bookmarked} />}
        count={counts.bookmarks}
        label={`북마크 ${counts.bookmarks}개`}
        active={bookmarked}
        activeColorClass="text-reaction-bar-active-bookmark-icon"
        popOnActivate
        onClick={onToggleBookmark}
      />
    </div>
  );
}

/**
 * 댓글 수 표시 전용 — 리액션 행의 댓글 버튼과 같은 모양이되 누를 수 없다(span).
 *
 * 내 커뮤니티 활동 '밸런스 게임' 목록이 쓴다. 항목 전체가 상세로 가는 버튼이라 안에 버튼을
 * 또 둘 수 없다. 내가 댓글을 남겼으면 아이콘이 filled + active 색이다(피드 카드와 같은 규칙).
 */
export function FeedCardCommentCount({
  count,
  commented = false,
}: {
  count: number;
  commented?: boolean;
}) {
  return (
    <ReactionButton
      icon={<CommentIcon size={REACTION_ICON_SIZE} filled={commented} />}
      count={count}
      label={`댓글 ${count}개`}
      active={commented}
      activeColorClass="text-reaction-bar-active-comment-icon"
      displayOnly
    />
  );
}

/**
 * 좋아요 수 표시 전용 — 리액션 행의 좋아요 버튼과 같은 모양이되 누를 수 없다(span).
 *
 * FeedCardCommentCount와 같은 이유로 내 커뮤니티 활동 '밸런스 게임' 목록이 쓴다. 내가 좋아요를
 * 눌렀으면 아이콘이 filled + active 색이다(피드 카드와 같은 규칙).
 */
export function FeedCardLikeCount({
  count,
  liked = false,
}: {
  count: number;
  liked?: boolean;
}) {
  return (
    <ReactionButton
      icon={<HeartIcon size={REACTION_ICON_SIZE} filled={liked} />}
      count={count}
      label={`좋아요 ${count}개`}
      active={liked}
      activeColorClass="text-reaction-bar-active-like-icon"
      displayOnly
    />
  );
}

/**
 * 리액션 단일 버튼(아이콘 + 카운트). 높이 32 고정, 아이콘 20x20, 누르는 영역 높이 44.
 * - 카운트가 0이면 숫자를 숨기고 버튼을 36x32(아이콘 가운데)로 둔다.
 * - 카운트가 있으면 폭은 유동: 아이콘 좌측 8 · 아이콘↔숫자 4 · 숫자 우측 8.
 * active 시 토큰 활성 색상으로 전환.
 */
function ReactionButton({
  icon,
  count,
  label,
  active = false,
  activeColorClass,
  popOnActivate = false,
  displayOnly = false,
  onClick,
}: {
  icon: ReactNode;
  count: number;
  label: string;
  active?: boolean;
  activeColorClass?: string;
  /** 켜지는 순간 아이콘이 톡 부푼다(좋아요·저장). 댓글은 상세로 가는 버튼이라 끈다. */
  popOnActivate?: boolean;
  /** 표시 전용 — 같은 모양의 span으로 그리고 눌림 반응을 뺀다(FeedCardCommentCount). */
  displayOnly?: boolean;
  onClick?: () => void;
}) {
  const showCount = count > 0;
  // 상세 리액션바와 같은 움직임 — 마운트 때 이미 켜진 카드는 튀지 않고, 끌 때도 조용하다.
  const pop = usePopOnActivate(popOnActivate && active);
  const Root = displayOnly ? "span" : "button";

  return (
    <Root
      {...(displayOnly
        ? // 아이콘 + 숫자를 "댓글 n개" 한 덩어리로 읽힌다(span의 aria-label은 role 없이는 읽히지 않는다).
          { role: "img" }
        : {
            type: "button" as const,
            onClick,
            // 켜고 끄는 버튼(좋아요 · 저장)만 스위치로 읽힌다 — 댓글은 상세로 가는 버튼이다.
            "aria-pressed": popOnActivate ? active : undefined,
          })}
      aria-label={label}
      className={cn(
        "inline-flex h-8 items-center text-reaction-bar-default-icon",
        showCount ? "gap-1 pl-2 pr-2" : "w-9 justify-center",
        active && activeColorClass,
        !displayOnly && [REACTION_HIT_AREA, REACTION_PRESS_MOTION],
      )}
    >
      {/* 팝은 아이콘만 — 버튼의 눌림(scale)과 transform이 겹치지 않게 감싼다. 색은 currentColor 상속. */}
      <span className={cn("inline-flex", pop && REACTION_POP_MOTION)}>
        {icon}
      </span>
      {showCount ? (
        // 숫자: Body S(14/21)
        <span
          className={cn(
            "text-body-s text-reaction-bar-default-count-text",
            active && "text-reaction-bar-active-count-text",
          )}
        >
          {count}
        </span>
      ) : null}
    </Root>
  );
}
