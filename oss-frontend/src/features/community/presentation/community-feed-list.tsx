"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type AnimationEvent,
} from "react";

import {
  useOnLogin,
  useOnLogout,
} from "@/features/auth/presentation/auth-provider";
import { useOpenAuthorProfile } from "@/features/community/presentation/use-open-author-profile";
import { useOpenPostDetail } from "@/features/community/presentation/use-open-post-detail";
import {
  FEED_LIST_URL,
  type FeedScrollPosition,
  takeFeedSnapshot,
  useBoardFeed,
} from "@/features/community/presentation/use-board-feed";
import { useInfiniteScroll } from "@/features/community/presentation/use-infinite-scroll";
import { scrollContainerOf } from "@/features/community/presentation/scroll-container";
import {
  CONNECTION_LOST_MESSAGE,
  useOnline,
  useRetryWhenOnline,
} from "@/features/community/presentation/connection-lost";
import { useLoginGuard } from "@/features/community/presentation/use-login-guard";
import { useOnBlockChange } from "@/features/community/presentation/block-change-watcher";
import { useOnMyBeltChange } from "@/features/community/presentation/my-belt-watcher";
import { useFeedRevalidate } from "@/features/community/presentation/use-feed-revalidate";
import { usePostActions } from "@/features/community/presentation/use-post-actions";
import type { PostSummary } from "@/features/community/domain/post-summary";
import { FeedCard } from "@/features/community/presentation/feed/feed-card";
import { PostCompetitionCard } from "@/features/competition/presentation/post-competition-card";
import { FeedCardSkeleton } from "@/features/community/presentation/feed/feed-cards-skeleton";
import { FeedErrorState } from "@/features/community/presentation/feed-error-state";
import { FeedCardMenu } from "@/features/community/presentation/feed/feed-card-menu";
import {
  MEMBER_BLOCK_ACTION,
  useBlockMember,
} from "@/features/community/presentation/use-block-member";
import { FeedListEnd } from "@/features/community/presentation/feed/feed-list-end";
import {
  HIDE_TOAST,
  POST_HIDDEN_ACTION,
  toggleHidePost,
} from "@/features/community/presentation/hide-post";
import { trackContentHide } from "@/features/community/presentation/reaction-analytics";
import { trackErrorShown } from "@/shared/lib/analytics";
import { isNativeBridgeAvailable } from "@/shared/lib/native-bridge";
import { cn } from "@/shared/lib/cn";
import { IconButton } from "@/shared/ui/icon-button";
import { RetryIcon } from "@/shared/ui/icons";
import { Spinner } from "@/shared/ui/spinner";
import { TAB_BAR_CLEARANCE } from "@/shared/ui/tab-bar-clearance";
import {
  type PendingToastAction,
  usePendingToast,
  useToast,
} from "@/shared/ui";

/** 다음 페이지를 미리 받기 시작하는 거리 — 화면 1~1.5개 높이(#535). */
const FEED_PREFETCH_MARGIN = "1200px";

/**
 * 커뮤니티 메인 피드 목록(무한 스크롤).
 *
 * community-playground의 FeedCard 쇼케이스를 그대로 재현하되, 데모용 useState 대신
 * 서버에서 받은 실제 게시글(PostSummary)을 렌더링한다.
 * 카드 양옆 마진 16(카드 자체 px-4), 카드 사이 간격 16 — 쇼케이스와 동일.
 *
 * 초기 페이지는 Server Component가 조회해 seed로 넘기고, 하단 sentinel이 화면에 들어오면
 * useBoardFeed가 다음 페이지를 이어 붙인다(BFF GET /api/community/board). 마지막 페이지에
 * 도달하면 끝 표식(FeedListEnd)을 노출한다.
 *
 * 상세가 닫히면서 남긴 안내(신고 등)는 목록이 대신 띄운다 — 닫히는 웹뷰에 띄운 토스트는
 * 사용자가 볼 수 없기 때문. 계약: shared/ui/pending-toast
 *
 * 상세 · 작성에서 돌아오면 바뀌었을 수 있는 게시글만 서버에서 다시 읽어 반영한다(useFeedRevalidate).
 * 전체 새로고침은 하지 않는다 — 누적된 페이지와 스크롤이 날아가기 때문.
 *
 * 비로그인으로 보다가 로그인하면 불러온 카드의 viewer 상태(좋아요 · 저장 · 소유자)를 제자리에서
 * 다시 읽는다(#173). 로그인은 네이티브 모달에서 일어나고 목록은 보던 자리에 남기 때문.
 *
 * 카드가 빠지고 들어오는 것은 접힘/펼침으로 보여준다. 즉시 사라지면 아래 글들이 순간이동해
 * 무엇이 없어졌는지 알 수 없다.
 *
 * 내 커뮤니티 활동(쓴 글 · 저장)도 항목 모양이 같아 이 목록을 그대로 쓴다. 기본값은 모두 메인 피드
 * 동작이고, 다른 목록은 출처(listUrl)와 표시 옵션만 바꿔 넘긴다.
 */

/**
 * 카드 접힘/펼침 시간(ms). 아래 transition duration-200과 **같은 값이어야** 한다 —
 * 이 시간이 지난 뒤 실제로 목록에서 제거하기 때문이다.
 */
const COLLAPSE_MS = 200;

/**
 * 새로 붙은 카드가 차례로 떠오르는 간격(ms)과 상한. 한 묶음(첫 페이지 · 다음 페이지) 안에서
 * 순서마다 60ms씩 늦추되, 7번째부터는 6번째와 같이 늦춘다 — 한 페이지가 길어도 마지막 카드가
 * 한참 뒤에야 나타나지 않게.
 */
const ENTER_STAGGER_MS = 60;
const ENTER_STAGGER_CAP = 6;
/** 떠오르는 시간(ms) — motion.css의 feed-rise-in과 같은 값. */
const ENTER_MS = 280;

function enterDelay(indexInBatch: number): string {
  return `${Math.min(indexInBatch, ENTER_STAGGER_CAP) * ENTER_STAGGER_MS}ms`;
}

export function CommunityFeedList({
  posts,
  page,
  isLast: initialIsLast,
  withheldSlots = [],
  listUrl = FEED_LIST_URL,
  hideAuthor = false,
  authorLink = true,
  highlightWords,
  showListEnd = true,
  totalElements,
  onTotalChange,
  className,
}: {
  posts: PostSummary[];
  page: number;
  isLast: boolean;
  /**
   * 서버가 첫 페이지에서 회원 글을 뺀 자리(0부터, #750 — 검색에 열린 홈을 앱 밖에서 열 때). 붙은 직후 그 페이지를
   * 다시 받아 채우고, 그동안 뺀 자리마다 자리표시를 둔다 — 아래에 몰아 두면 글이 들어올 때 보던 카드가 밀려난다.
   */
  withheldSlots?: readonly number[];
  /** 목록 전체 개수(검색 결과 수). 주면 카드를 걷어 내거나 다시 읽을 때 바뀐 개수를 onTotalChange로 알린다. */
  totalElements?: number;
  onTotalChange?: (total: number) => void;
  /** 다음 페이지 · 복귀 재조회에 쓸 목록 BFF 경로. 기본은 메인 피드. */
  listUrl?: string;
  /** 카드 작성자 행을 감춘다(모든 카드가 내 글인 목록). */
  hideAuthor?: boolean;
  /**
   * 내 글 카드의 아바타·닉네임을 눌러 내 커뮤니티 활동을 열지. 그 화면 안에서는 자기 자신을
   * 다시 쌓지 않도록 끈다.
   */
  authorLink?: boolean;
  /** 검색 결과(#591) — 카드 제목 · 본문에서 이 단어가 든 자리를 표시한다. */
  highlightWords?: readonly string[];
  /**
   * 마지막 장 아래 '여기가 끝이에요, 오스!' 를 붙일지. 검색 결과는 위에 개수가 있어 끝을
   * 따로 알릴 필요가 없다 — 결과가 한두 개일 때 문구만 덩그러니 남는다.
   */
  showListEnd?: boolean;
  /** 목록 바깥 여백. 기본은 메인 피드 스펙(위 24 · 아래 FAB 여유 91). */
  className?: string;
}) {
  const toast = useToast();
  // 상세에서 신고한 뒤 목록 토스트의 [차단](#550) — 확인창 웹 폴백은 이 목록이 그린다.
  const { block: blockMember, dialog: blockDialog } = useBlockMember();
  const {
    items,
    page: loadedPage,
    isLast,
    status,
    fill,
    retryFill,
    total,
    loadMore,
    removePost,
    restorePost,
    restoreRemoved,
    replacePost,
    prependNew,
    refreshLoaded,
    reloadLoaded,
    saveSnapshot,
    restoreSnapshot,
  } = useBoardFeed(
    {
      items: posts,
      page,
      isLast: initialIsLast,
      totalElements,
      partial: withheldSlots.length > 0,
    },
    listUrl,
  );

  // 걷어 내거나(숨김 · 신고 · 삭제 · 차단) 다시 읽어 바뀐 전체 개수를 위(검색 결과 수)에 알린다.
  const reportTotal = useEffectEvent((next: number) => onTotalChange?.(next));
  useEffect(() => {
    if (total !== null) reportTotal(total);
  }, [total]);

  // 접힌 상태로 그릴 카드들. 걷어내는 중(제거 직전)과 되돌린 직후(펼치기 전)가 모두 여기 들어간다.
  const [collapsedIds, setCollapsedIds] = useState<ReadonlySet<number>>(
    () => new Set(),
  );

  const setCollapsed = useCallback((postId: number, collapsed: boolean) => {
    setCollapsedIds((prev) => {
      if (prev.has(postId) === collapsed) return prev;

      const next = new Set(prev);
      if (collapsed) next.add(postId);
      else next.delete(postId);
      return next;
    });
  }, []);

  /**
   * 접은 뒤 목록에서 걷어낸다 — 카드가 빠지는 모든 경로가 여기로 모인다.
   *
   * 목록 ⋮(삭제 · 신고 · 숨기기)와 상세에서 숨긴 신호는 즉시, 상세에서 삭제 · 신고 · 차단한 글은
   * 복귀 후 재조회 404로 뒤늦게 도착한다(#73). 어느 쪽이든 사라지는 모습은 같아야 한다.
   */
  const collapseAndRemove = useCallback(
    (postId: number) => {
      setCollapsed(postId, true);
      setTimeout(() => {
        removePost(postId);
        setCollapsed(postId, false);
      }, COLLAPSE_MS);
    },
    [removePost, setCollapsed],
  );

  /**
   * 차단한 회원의 글을 이 목록에서 걷어 낸다(#550) — 다시 읽지 않고 화면에서 바로 뺀다.
   * 저장 목록은 서버가 차단 · 신고 글을 빼지 않아 다시 읽으면 오히려 방금 신고한 카드가 되살아난다.
   * 피드는 걷어 낸 수만큼 다음 페이지 경계를 맞추므로(#522) 빠지는 글도 없다.
   */
  const removeAuthorPosts = useCallback(
    (userId: number) => {
      for (const post of items) {
        if (post.author.userId === userId) collapseAndRemove(post.id);
      }
    },
    [collapseAndRemove, items],
  );

  /** 접힌 상태로 끼워 넣은 뒤 다음 프레임에 펼친다(넣자마자 펼치면 전환이 생략된다). */
  const expandAfterInsert = useCallback(
    (postId: number) => {
      setCollapsed(postId, true);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setCollapsed(postId, false));
      });
    },
    [setCollapsed],
  );

  /**
   * 상세가 남긴 토스트 액션을 해석한다 — 지금은 "숨겼음" 하나.
   *
   * 숨긴 글의 상세는 200 + 정상 데이터로 내려와 재조회로는 판별할 수 없다(실측). 그래서 상세가
   * 남긴 이 신호로 카드를 걷어낸다. 삭제 · 신고 · 차단은 404라 재조회가 알아서 처리한다(#73).
   *
   * 인라인 함수로 넘기면 매 렌더 새 참조가 되어 소비 리스너가 계속 재등록되므로 useCallback으로 고정한다
   * (useBoardFeed의 콜백은 이미 안정적이라 의존성에 그대로 둘 수 있다).
   */
  const handlePendingAction = useCallback(
    (action: PendingToastAction) => {
      if (action.type !== POST_HIDDEN_ACTION || action.postId === undefined) {
        return;
      }

      // 토스트와 동시에 접는다 — "숨겼습니다" 안내와 카드가 사라지는 시점이 어긋나면 안 된다.
      collapseAndRemove(action.postId);
    },
    [collapseAndRemove],
  );

  /**
   * 상세에서 남긴 토스트의 버튼.
   * - 숨기기 되돌리기 — 숨김 해제 후 원래 자리에 다시 펼친다.
   * - 신고 뒤 [차단](#550) — 작성자를 차단하고 그 회원 글을 목록에서 걷어 낸다.
   */
  const handleToastAction = useCallback(
    (action: PendingToastAction) => {
      if (action.type === MEMBER_BLOCK_ACTION) {
        if (!action.userId) return;
        const userId = action.userId;
        // 상세 ⋮ 신고 뒤 목록 토스트의 [차단] — 기록의 from은 신고한 메뉴(GA, #580).
        void blockMember(
          { userId, nickname: action.name ?? "" },
          "post_menu",
        ).then(
          (blocked) => {
            if (blocked) removeAuthorPosts(userId);
          },
        );
        return;
      }
      if (action.type !== POST_HIDDEN_ACTION || action.postId === undefined) {
        return;
      }

      const postId = action.postId;
      void (async () => {
        // 토글이라 결과가 풀림(false)일 때만 되돌린 것이다 — 그 밖에는 카드를 복원하지 않는다(#530).
        const hidden = await toggleHidePost(postId);
        if (hidden !== false) {
          toast.show(HIDE_TOAST.undoFailed, { tone: "error" });
          return;
        }

        // 상세 ⋮에서 숨긴 글의 되돌리기(GA, #580).
        trackContentHide(postId, "undo", "post_menu");
        if (restoreRemoved(postId)) expandAfterInsert(postId);
      })();
    },
    [blockMember, expandAfterInsert, removeAuthorPosts, restoreRemoved, toast],
  );

  usePendingToast(handlePendingAction, handleToastAction);

  // 로그인 · 로그아웃 · 계정 전환(#511 · #516)은 좋아요 · 저장 · 내 글 메뉴뿐 아니라 차단 · 숨김에 따라 목록 구성도
  // 달라진다 — 같은 id 교체(refreshLoaded)로는 이전 계정 기준으로 빠진 글 · 남은 글이 그대로라 통째로 다시 읽는다.
  useOnLogin(() => void reloadLoaded());
  useOnLogout(() => void reloadLoaded());
  // 앱에서 벨트를 바꾸고 돌아오면 쌓아 둔 카드의 작성자 벨트도 다시 읽는다(#413).
  useOnMyBeltChange(() => void refreshLoaded());
  // 앱에서 회원을 차단·해제하고 돌아오면 그 회원의 글을 빼거나 다시 넣는다(#488) — 같은 id 교체로는 안 빠진다.
  useOnBlockChange(() => void reloadLoaded());

  // 목록 컨테이너 — 작성 후 복귀 스크롤 기준 · 뒤에 붙은 카드 모션에 함께 쓴다.
  const listRef = useRef<HTMLDivElement>(null);

  // 404로 걷어내는 카드도 접었다 제거한다 — 삭제 · 신고 · 차단은 상세에서 벌어지고 목록은
  // 복귀 후 재조회로 알게 되는데, 여기서 곧장 지우면 목록 ⋮ 경로와 달리 카드가 툭 사라진다.
  useFeedRevalidate({
    replacePost,
    removePost: collapseAndRemove,
    prependNew,
    listUrl,
    listRef,
  });

  // 첫 페이지 카드는 차례로 떠오르며 나타난다. SSR로 그려진 카드라 클래스를 렌더에서 바로 건다 —
  // 하이드레이션 뒤에 걸면 이미 보이던 카드가 한 번 사라졌다 다시 떠오른다. 끝나면 목록에서 뺀다:
  // 남겨 두면 접힘(opacity 전환) 때 애니메이션이 다시 얽힌다.
  // feed-rise-in은 끝나면 transform·opacity를 남기지 않는다(backwards) — 남은 transform은 카드 안
  // fixed 요소(메뉴 바깥 판·확인 창·시트)를 카드 안에 가둔다.
  const [enteringIds, setEnteringIds] = useState<ReadonlyMap<number, number>>(
    () => new Map(posts.map((post, index) => [post.id, index])),
  );

  const handleEnterEnd = useCallback(
    (postId: number, event: AnimationEvent<HTMLDivElement>) => {
      // animationend는 버블링되므로 카드 안쪽 아이콘 모션이 끝난 것과 구분한다.
      if (event.target !== event.currentTarget) return;
      setEnteringIds((prev) => {
        if (!prev.has(postId)) return prev;
        const next = new Map(prev);
        next.delete(postId);
        return next;
      });
    },
    [],
  );

  // 하이드레이션 전에 끝난 카드는 animationend를 놓친다(리스너가 아직 없다). 가장 늦은 카드가
  // 끝났을 시각 뒤에 한꺼번에 비운다 — 클래스가 남아도 backwards라 화면은 같지만, 목록에서 빼야
  // 접힘이 애니메이션과 얽히지 않는다.
  useEffect(() => {
    const timer = window.setTimeout(
      () => setEnteringIds((prev) => (prev.size === 0 ? prev : new Map())),
      ENTER_STAGGER_CAP * ENTER_STAGGER_MS + ENTER_MS + 100,
    );
    return () => window.clearTimeout(timer);
  }, []);

  // 무한 스크롤로 뒤에 붙은 카드만 차례로 떠오르게 한다(comment-replies의 더보기와 같은 방식).
  // 이미 있던 카드는 다시 움직이지 않고, 위에 끼어든 새 글(prependNew) · 되돌린 카드는 펼침이 따로 있어 제외한다
  // — 직전 커밋의 마지막 카드보다 뒤에 처음 보는 id만 고른다.
  const renderedIdsRef = useRef<ReadonlySet<number> | null>(null);
  useLayoutEffect(() => {
    const previous = renderedIdsRef.current;
    renderedIdsRef.current = new Set(items.map((post) => post.id));
    // 첫 커밋은 위 enteringIds가 맡는다.
    if (!previous) return;

    let lastSeenIndex = -1;
    items.forEach((post, index) => {
      if (previous.has(post.id)) lastSeenIndex = index;
    });
    const appended = items
      .slice(lastSeenIndex + 1)
      .filter((post) => !previous.has(post.id));
    if (appended.length === 0) return;
    // motion-safe와 같은 조건 — 동작 줄이기를 켠 사용자에게는 바로 보여준다.
    if (!window.matchMedia("(prefers-reduced-motion: no-preference)").matches)
      return;

    const list = listRef.current;
    appended.forEach((post, index) => {
      const el = list?.querySelector<HTMLElement>(
        `[data-feed-item="${post.id}"]`,
      );
      if (!el) return;
      // 첫 페이지와 같은 feed-rise-in — 끝난 뒤 남는 transform이 없다.
      el.style.animation = "var(--animate-feed-rise-in)";
      el.style.animationDelay = enterDelay(index);
      const clear = (event: Event) => {
        if (event.target !== el) return;
        el.style.animation = "";
        el.style.animationDelay = "";
        el.removeEventListener("animationend", clear);
      };
      el.addEventListener("animationend", clear);
    });
  }, [items]);

  // 웹에서 글을 열었다 뒤로 오면 떠날 때 남긴 목록 · 위치로 되살린다(F1-3). 위 effect가 첫 페이지 id를 적은 뒤에
  // 되살린 id로 덮어, 되살린 카드가 새로 붙은 카드처럼 떠오르지 않게 한다.
  const [restorePosition, setRestorePosition] =
    useState<FeedScrollPosition | null>(null);
  useLayoutEffect(() => {
    const snapshot = takeFeedSnapshot(listUrl);
    if (!snapshot) return;
    renderedIdsRef.current = new Set(snapshot.items.map((post) => post.id));
    restoreSnapshot(snapshot);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 브라우저 저장소는 그린 뒤에야 읽을 수 있다.
    setEnteringIds(new Map());
    setRestorePosition(snapshot.position);
    // 처음 한 번만 — 같은 목록이 다시 그려질 때만 되살린다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useLayoutEffect(() => {
    if (restorePosition === null) return;
    const list = listRef.current;
    if (!list) return;
    const scroller = scrollContainerOf(list);
    const align = () => alignToPosition(list, scroller, restorePosition);
    align();
    // 위쪽 카드가 늦게 커지면 보던 글이 밀린다 — Safari는 브라우저가 따라 밀어 주지 않아 잠깐 직접 다시 맞춘다.
    // 사용자가 손대면(누름 · 굴림 · 키) 바로 그만둔다.
    const observer = new ResizeObserver(align);
    observer.observe(list);
    const stop = () => {
      observer.disconnect();
      window.clearTimeout(timer);
      for (const type of USER_SCROLL_EVENTS)
        window.removeEventListener(type, stop, true);
    };
    const timer = window.setTimeout(stop, RESTORE_REALIGN_MS);
    for (const type of USER_SCROLL_EVENTS)
      window.addEventListener(type, stop, { capture: true, passive: true });
    // 값을 비우지 않는다 — 비우면 다시 그려지며 정리 함수가 돌아 다시 맞추기가 바로 멈춘다. 되살리기는 한 번뿐이다.
    return stop;
  }, [restorePosition]);

  /** 웹에서 글을 열기 직전 — 불러온 목록 · 위치를 남긴다. 앱은 목록 웹뷰가 그대로 남아 필요 없다. */
  const saveBeforeLeave = useCallback(() => {
    if (isNativeBridgeAvailable()) return;
    // 아직 다 채우지 못한 목록(#750)은 남기지 않는다 — 돌아왔을 때 빠진 글이 있는 채로 되살아난다.
    if (fill !== "done") return;
    const list = listRef.current;
    if (!list) return;
    saveSnapshot(readPosition(list, scrollContainerOf(list)));
  }, [fill, saveSnapshot]);

  // 에러 상태에선 자동 재요청을 멈추고, 사용자가 재시도 버튼으로만 다시 시도하게 한다.
  // 다음 페이지는 끝에서 화면 1.5개쯤 앞에서 미리 받는다 — 튕겨 내리면 200px 앞으로는 응답(0.4~0.6초)이
  // 오기 전에 끝에 닿아 스피너를 본다(#535).
  const sentinelRef = useInfiniteScroll({
    onReach: loadMore,
    enabled: !isLast && status !== "error" && fill === "done",
    // 받은 글이 모두 이미 있던 글이면 개수가 그대로라, 불러온 페이지도 함께 봐야 다시 감시한다(F1-1).
    resetKey: `${items.length}:${loadedPage}`,
    rootMargin: FEED_PREFETCH_MARGIN,
  });

  // 채우는 동안 카드마다 그 앞에 둘 자리표시 수(마지막 칸은 맨 끝). 다 채웠거나 실패하면 없다.
  const gaps =
    fill === "loading" ? withheldGaps(withheldSlots, items.length) : null;

  return (
    // 하단 91(TAB_BAR_CLEARANCE): 앱 탭 바와 우하단 플로팅 FAB(작성 버튼)이 마지막 카드를 가리지 않도록 여유를 둔 스펙값.
    // 글 사이 40 = 카드 위아래 눌림 여백 12 + 12 + 각 카드의 mb-4(16). mb는 접힐 때 간격도 함께
    // 사라져야 해서 카드가 갖는다(컨테이너 gap은 높이가 0이 돼도 그대로 남아 빈 자리가 생긴다).
    // 위 pt-3(12)도 카드 위 여백 12와 합쳐 첫 글까지 24를 유지한다.
    <div
      ref={listRef}
      aria-busy={fill === "loading" || undefined}
      className={cn("flex flex-col pt-3", TAB_BAR_CLEARANCE, className)}
    >
      {items.map((post, index) => {
        const enterIndex = enteringIds.get(post.id);

        return (
          <Fragment key={post.id}>
            <WithheldCards count={gaps?.[index] ?? 0} />
            {/* grid-rows 0fr↔1fr + overflow-hidden — 카드 높이가 이미지 유무로 제각각이라
                고정 높이를 쓸 수 없다. 아래 여백(16)도 함께 접어야 빈 자리가 남지 않는다.
                떠오르는 모션은 overflow-hidden 바깥(이 칸)에 건다 — 안쪽에 걸면 아래 8px이 잘린다. */}
            <div
              data-feed-item={post.id}
              onAnimationEnd={
                enterIndex === undefined
                  ? undefined
                  : (event) => handleEnterEnd(post.id, event)
              }
              style={
                enterIndex === undefined
                  ? undefined
                  : { animationDelay: enterDelay(enterIndex) }
              }
              className={cn(
                "grid transition-[grid-template-rows,opacity,margin-bottom] duration-200 ease-out",
                collapsedIds.has(post.id)
                  ? "mb-0 grid-rows-[0fr] opacity-0"
                  : "mb-4 grid-rows-[1fr] opacity-100",
                enterIndex !== undefined && "motion-safe:animate-feed-rise-in",
              )}
            >
              <div className="overflow-hidden">
                <FeedCardItem
                  post={post}
                  position={index + 1}
                  hideAuthor={hideAuthor}
                  authorLink={authorLink}
                  highlightWords={highlightWords}
                  onDeleted={() => collapseAndRemove(post.id)}
                  // 되돌리기로 복원할 수 있도록 걷어낸 위치를 함께 넘긴다.
                  onRestored={() => {
                    restorePost(post, index);
                    expandAfterInsert(post.id);
                  }}
                  // 신고 완료 토스트의 [차단]으로 작성자를 막으면 그 회원 글을 모두 걷어 낸다(#550).
                  onAuthorBlocked={() => removeAuthorPosts(post.author.userId)}
                  onBeforeOpen={saveBeforeLeave}
                />
              </div>
            </div>
          </Fragment>
        );
      })}

      <WithheldCards count={gaps?.[items.length] ?? 0} />
      {fill === "error" ? (
        items.length > 0 ? (
          <FeedLoadMoreError onRetry={retryFill} />
        ) : (
          // 보이는 글이 하나도 없으면 목록 조회 실패와 같은 화면으로(홈의 실패 화면과 같은 자리).
          <FeedErrorState
            onRetry={retryFill}
            className="min-h-0 justify-start pt-20"
          />
        )
      ) : null}
      {!isLast && status !== "error" && fill === "done" ? (
        <div ref={sentinelRef} aria-hidden className="h-px" />
      ) : null}

      {status === "loading" ? <FeedLoadingMore /> : null}
      {status === "error" ? <FeedLoadMoreError onRetry={loadMore} /> : null}
      {isLast && showListEnd && fill === "done" ? <FeedListEnd /> : null}
      {blockDialog}
    </div>
  );
}

/**
 * 뺀 자리(`slots`, 첫 페이지 안의 순번)를 남은 카드 `count`장의 앞 · 사이 · 뒤에 둘 개수로 바꾼다(#750).
 * 예: 10장 중 0·1·3번을 뺐고 7장이 남았으면 첫 카드 앞 2, 둘째 카드 앞 1, 나머지 0.
 */
function withheldGaps(slots: readonly number[], count: number): number[] {
  const withheld = new Set(slots);
  const gaps: number[] = [];
  let slot = 0;
  for (let card = 0; card <= count; card += 1) {
    let gap = 0;
    while (withheld.has(slot)) {
      gap += 1;
      slot += 1;
    }
    gaps.push(gap);
    slot += 1;
  }
  return gaps;
}

/** 아직 받지 않은 회원 글의 자리(#750). */
function WithheldCards({ count }: { count: number }) {
  return Array.from({ length: count }, (_, index) => (
    <FeedCardSkeleton key={index} order={index} />
  ));
}

/**
 * 단일 게시글 카드.
 *
 * 좋아요/저장은 서버 초기 상태(viewer)를 시드로 usePostActions가 낙관적 토글 + BFF 요청을 담당한다
 * (상세 화면과 동일 훅 재사용). 카드 탭/댓글 탭 → 상세 열기(네이티브면 서브뷰, 웹이면 라우터 이동).
 *
 * 저장(북마크) 카운트는 낙관적으로 ±1 한 뒤, 토글 응답의 saveCount(서버 확정값)로 덮어쓴다.
 * 0이면 FeedCard가 숫자를 숨기고 아이콘만 표시한다.
 *
 * 헤더 우측 ⋮는 소유자 여부(viewer.isOwner)로 항목이 갈려 카드가 소유할 수 없으므로 menu 슬롯으로 넘긴다.
 *
 * 비로그인(#173): 좋아요·저장은 토글 전에 로그인 알럿으로 막고(상태는 비활성 그대로), ⋮는 감춘다 —
 * 신고 · 숨기기 · 수정 · 삭제 모두 계정이 있어야 성립해 비로그인에게 열어줄 항목이 없다.
 *
 * 아바타·닉네임을 누르면 작성자 프로필을 연다 — 앱에서 내 글이면 MY 탭, 남의 글이면 그 회원 프로필 화면(#271).
 */
function FeedCardItem({
  post,
  position,
  hideAuthor,
  authorLink,
  highlightWords,
  onDeleted,
  onRestored,
  onAuthorBlocked,
  onBeforeOpen,
}: {
  post: PostSummary;
  /** 목록에서 몇 번째인가(1부터) — 열람 기록(GA, #619)에 싣는다. */
  position: number;
  hideAuthor: boolean;
  authorLink: boolean;
  highlightWords?: readonly string[];
  onDeleted: () => void;
  onRestored: () => void;
  onAuthorBlocked: () => void;
  /** 상세를 열기 직전(웹에서 목록을 떠나기 전 상태 남기기). */
  onBeforeOpen: () => void;
}) {
  const openPostDetail = useOpenPostDetail();
  const openDetail = () => {
    onBeforeOpen();
    openPostDetail(post.id, null, { position });
  };
  const openAuthorProfile = useOpenAuthorProfile();
  const { liked, bookmarked, likes, saves, toggleLike, toggleBookmark } =
    usePostActions(post.id, {
      liked: post.viewer.liked,
      bookmarked: post.viewer.bookmarked,
      likes: post.counts.likes,
      saves: post.counts.saves,
    });
  // 비로그인이면 앱 · 외부 브라우저 모두 ⋮(신고 · 숨기기 · 차단)를 감춘다 — 고른 뒤에야 로그인 필요로 실패하지 않게(상세와 같다).
  const { signedOut, guard } = useLoginGuard();

  return (
    <FeedCard
      author={{
        name: post.author.nickname,
        avatarUrl: post.author.avatarUrl ?? undefined,
        belt: post.author.belt,
        isCoach: post.author.isCoach,
        isOperator: post.author.isOperator,
      }}
      createdAt={post.createdAt}
      categoryName={post.categoryName}
      title={post.title}
      body={post.body}
      images={post.images.map((image) => ({ url: image.imageUrl }))}
      counts={{
        comments: post.counts.comments,
        likes,
        bookmarks: saves,
      }}
      commented={post.viewer.commented}
      liked={liked}
      bookmarked={bookmarked}
      hideAuthor={hideAuthor}
      highlightWords={highlightWords}
      attachment={
        post.competition ? (
          <PostCompetitionCard
            competition={post.competition}
            from="feed_competition_card"
          />
        ) : undefined
      }
      onPressAuthor={
        authorLink
          ? openAuthorProfile(post.author.userId, post.viewer.isOwner)
          : undefined
      }
      onPress={openDetail}
      onPressComment={openDetail}
      onToggleLike={guard(
        toggleLike,
        "like",
        "좋아요는 OSS 앱에서 로그인 후 누를 수 있어요.",
      )}
      onToggleBookmark={guard(
        toggleBookmark,
        "save",
        "북마크는 OSS 앱에서 로그인 후 저장할 수 있어요.",
      )}
      menu={
        signedOut ? undefined : (
          <FeedCardMenu
            postId={post.id}
            commentCount={post.counts.comments}
            isOwner={post.viewer.isOwner}
            author={{
              userId: post.author.userId,
              nickname: post.author.nickname,
            }}
            onDeleted={onDeleted}
            onRestored={onRestored}
            onAuthorBlocked={onAuthorBlocked}
          />
        )
      }
    />
  );
}

/**
 * 다음 페이지 로딩 표시(끝 표식과 동일 높이·정렬). 스크롤 끝에서 툭 끼어들지 않게 옅게 나타난다.
 * 내 커뮤니티 활동 '밸런스 게임' 목록도 같은 모양을 쓴다(label만 다르다).
 */
export function FeedLoadingMore({
  label = "게시글 불러오는 중",
}: {
  label?: string;
}) {
  return (
    <div className="flex h-[69px] items-center justify-center px-4 motion-safe:animate-fade-in">
      <Spinner label={label} className="size-5" />
    </div>
  );
}

/**
 * 다음 페이지 로드 실패 — 안내 + 재시도. 로딩 표시와 같이 옅게 나타난다.
 * 망이 끊겨 있으면 연결 문구로 바꾸고, 연결이 돌아오면 한 번 저절로 다시 불러온다(#543).
 * 붙을 때 오류 기록(`error_shown`, #583)을 한 번 남긴다.
 */
export function FeedLoadMoreError({
  onRetry,
  message = "게시글을 더 불러오지 못했어요",
}: {
  onRetry: () => void;
  message?: string;
}) {
  const online = useOnline();
  useRetryWhenOnline(onRetry);
  useEffect(() => {
    trackErrorShown();
  }, []);

  return (
    // 높이 69 = 문구 줄(21) + 아이콘 버튼(40). 아이콘(24)이 버튼 안에서 위로 8 비어 문구와 눈으로는 8 떨어진다.
    // data-nosnippet: 검색 로봇은 /api/를 못 읽어 이 안내를 보게 된다 — 검색 결과 설명에 쓰이지 않게(#750).
    <div
      data-nosnippet=""
      className="flex h-[69px] flex-col items-center justify-center px-4 motion-safe:animate-fade-in"
    >
      <p className="text-body-s text-feed-card-body-text">
        {online ? message : CONNECTION_LOST_MESSAGE}
      </p>
      {/* 다시 시도: kit 아이콘 버튼(ghost — 평소 면 없음, 누르는 동안 둥근 옅은 면) + 글쓰기 사진 업로드 실패와 같은 재시도 아이콘. */}
      <IconButton
        data-ga="retry"
        onClick={onRetry}
        aria-label="다시 시도"
        className="text-feed-card-body-text"
      >
        <RetryIcon size={24} />
      </IconButton>
    </div>
  );
}

/** 굴리는 상자(없으면 페이지) 맨 위에서 목록 시작점까지의 거리 — 지금 굴린 정도와 상관없는 값. */
function listTopIn(list: HTMLElement, scroller: HTMLElement | null): number {
  const top = list.getBoundingClientRect().top;
  return scroller
    ? top - scroller.getBoundingClientRect().top + scroller.scrollTop
    : top + window.scrollY;
}

/** 되살린 뒤 위쪽 카드 높이가 바뀌면 다시 맞추는 시간 — 사진 · 대회 카드가 그려질 만큼. */
const RESTORE_REALIGN_MS = 2000;
const USER_SCROLL_EVENTS = [
  "touchstart",
  "wheel",
  "keydown",
  "pointerdown",
] as const;

/** 지금 보는 자리 — 화면(또는 굴리는 상자) 맨 위에 걸친 글과 그 글의 위치. */
function readPosition(
  list: HTMLElement,
  scroller: HTMLElement | null,
): FeedScrollPosition {
  const viewTop = scroller ? scroller.getBoundingClientRect().top : 0;
  const scrollTop = scroller ? scroller.scrollTop : window.scrollY;
  const anchor = [
    ...list.querySelectorAll<HTMLElement>("[data-feed-item]"),
  ].find((el) => el.getBoundingClientRect().bottom > viewTop);
  return {
    anchorPostId: anchor ? Number(anchor.dataset.feedItem) : null,
    anchorTop: anchor ? anchor.getBoundingClientRect().top - viewTop : 0,
    offsetFromList: scrollTop - listTopIn(list, scroller),
  };
}

/** 남긴 자리로 옮긴다 — 그 글이 있으면 같은 화면 높이에, 없으면 목록 시작점 기준 거리로. */
function alignToPosition(
  list: HTMLElement,
  scroller: HTMLElement | null,
  position: FeedScrollPosition,
): void {
  const target = scroller ?? window;
  const scrollTop = scroller ? scroller.scrollTop : window.scrollY;
  const anchor =
    position.anchorPostId === null
      ? null
      : list.querySelector<HTMLElement>(
          `[data-feed-item="${position.anchorPostId}"]`,
        );
  if (anchor) {
    const viewTop = scroller ? scroller.getBoundingClientRect().top : 0;
    const drift =
      anchor.getBoundingClientRect().top - viewTop - position.anchorTop;
    if (Math.abs(drift) >= 1) target.scrollTo({ top: scrollTop + drift });
    return;
  }
  target.scrollTo({
    top: listTopIn(list, scroller) + position.offsetFromList,
  });
}
