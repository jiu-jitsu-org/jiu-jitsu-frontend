"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";

import {
  FEED_PAGE_SIZE,
  type PostList,
  type PostSummary,
} from "@/features/community/domain/post-summary";
import { readBlockChangedAt } from "@/features/community/presentation/block-change-watcher";
import { track } from "@/shared/lib/analytics";
import { bffFetch } from "@/shared/lib/http/bff-fetch";

/**
 * 메인 피드 무한 스크롤 상태 훅.
 *
 * Server Component가 조회한 첫 페이지(items/page/isLast)를 시드로 받아, 이후 페이지는
 * BFF(GET /api/community/board)로 이어 붙인다(Browser → app/api → application → infrastructure).
 * 다음 페이지 로드는 loadMore로 트리거하며, 뷰포트 감지는 useInfiniteScroll이 담당한다.
 *
 * - 동시/중복 로드는 진행 플래그(loadingRef)로 막는다.
 * - 페이지 사이에 새 글이 끼어들면 page 기준 오프셋이 겹칠 수 있어 id로 중복 제거한다(키 충돌 방지).
 * - 게시글 목록(`GET /api/community/board` — 피드 · 카테고리 · 대회 글 · 검색)은 다음 페이지를 커서(서버가 마지막으로 준
 *   글 id)로 받는다(#723, backend#324). 페이지 번호로 받으면 그 사이 지워지거나(남이 지움 · 운영에서 뺌 · 내가 걷어 냄)
 *   빠진 글만큼 서버 목록이 당겨져 경계의 글을 건너뛴다. 커서는 그 글 다음부터라 당겨져도 흔들리지 않는다.
 * - 커서가 없는 목록(내 활동 — 쓴 글 · 저장)은 페이지 번호로 받는다. 카드를 걷어 내면(숨기기 · 신고 · 삭제 · 차단)
 *   서버 목록도 그만큼 당겨지므로, 걷어 낸 뒤 첫 loadMore는 당겨진 만큼 앞 페이지까지 다시 받아 메운다(#522).
 * - 실패하면 status="error"로 두고 loadMore 재호출(재시도)로 같은 페이지를 다시 시도한다.
 * - 서버가 첫 페이지에서 회원 글을 뺐으면(`partial`, #750) 붙은 직후 그 페이지를 다시 읽어 채운다(`fill`). 채우기 전
 *   목록은 빠진 글이 있어 이어 받지 않는다.
 * - 받은 페이지가 비었으면 끝으로 본다 — 서버가 빈 페이지를 "끝 아님"으로 줘도 같은 자리에서 계속 부르지 않게.
 *
 * listUrl은 목록 출처(BFF 경로)다. 기본은 메인 피드이고, 내 커뮤니티 활동(쓴 글 · 저장)처럼
 * 항목 모양이 같은 다른 목록은 경로만 바꿔 같은 훅을 쓴다. 문자열이라 참조가 안정적이다.
 */
type FeedStatus = "idle" | "loading" | "error";

/** 서버가 글을 빼고 준 첫 페이지를 채우는 중인지(#750). 온전한 목록이면 처음부터 done. */
type FeedFill = "done" | "loading" | "error";

/** 메인 피드 목록 BFF 경로(쿼리스트링 포함). page/size는 feedPageUrl이 덧붙인다. */
export const FEED_LIST_URL = "/api/community/board?boardListType=FEED";

/** 커서로 이어 받는 목록의 BFF 경로 머리 — 게시글 목록(`GET /board`)만 커서가 있다(`/board/mine` 등은 없음). */
const CURSOR_LIST_PREFIX = "/api/community/board?";

/** 이 목록을 커서(마지막 글 id)로 이어 받는지(#723). */
function usesCursor(listUrl: string): boolean {
  return listUrl.startsWith(CURSOR_LIST_PREFIX);
}

export function useBoardFeed(
  initial: {
    items: PostSummary[];
    page: number;
    isLast: boolean;
    /** 목록 전체 개수(검색 결과 수). 주면 걷어 낸 만큼 뺀 개수를 `total`로 돌려준다. */
    totalElements?: number;
    /** 서버가 첫 페이지에서 회원 글을 뺐는지(#750) — page · isLast는 빼기 전 값 그대로다. */
    partial?: boolean;
  },
  listUrl: string = FEED_LIST_URL,
) {
  const [items, setItems] = useState<PostSummary[]>(initial.items);
  const [page, setPage] = useState(initial.page);
  const [isLast, setIsLast] = useState(initial.isLast);
  // 전체 개수 — 서버가 준 값에서 지금 걷어 낸 글 수를 뺀다. 통째로 다시 읽으면(reloadLoaded) 서버 값으로 맞춘다.
  const [baseTotal, setBaseTotal] = useState(initial.totalElements ?? null);
  const [removedIds, setRemovedIds] = useState<ReadonlySet<number>>(
    () => new Set(),
  );
  const [status, setStatus] = useState<FeedStatus>("idle");
  // setState는 비동기라 연속 호출 사이 가드가 새므로, 진행 여부는 ref로 즉시 판정한다.
  const loadingRef = useRef(false);
  // reloadLoaded용 — 다음 페이지가 붙었는지를 await 뒤에 바로 알아야 해서 setPage와 같은 자리에서 맞춘다.
  const pageRef = useRef(initial.page);
  // reloadLoaded가 늦게 온 응답을 버리는 기준 — 마지막 다시 읽기 순번.
  const reloadSeqRef = useRef(0);
  // 커서 목록에서 다음에 이어 받을 자리 — 서버가 마지막으로 준 글 id(#723). 화면 카드가 아니라 서버 응답 기준이라
  // 걷어 내거나 되돌린 카드에 흔들리지 않는다. 목록 경로가 바뀌면 목록이 새로 붙으므로(key) 처음 값으로 충분하다.
  const cursorRef = useRef<number | null>(initial.items.at(-1)?.id ?? null);
  // 같은 값의 렌더 사본 — 떠날 때 기록(saveSnapshot)은 렌더된 items와 짝이 맞아야 한다. ref는 응답 즉시 바뀌어, 다시
  // 그려지기 전에 글을 열면 옛 목록에 새 커서가 붙어 돌아온 뒤 그 사이 글을 건너뛴다.
  const [cursorId, setCursorId] = useState(cursorRef.current);
  // 마지막으로 페이지 경계를 맞춘 뒤 걷어 낸 글 — 서버 목록이 이만큼 당겨져 있다(#522). 되돌리면 뺀다.
  // 페이지 번호 목록(내 활동)에서만 쓴다. 커서 목록은 당겨져도 커서 다음부터라 메울 게 없다.
  const shiftedIdsRef = useRef(new Set<number>());
  // 통째로 다시 읽기(reloadLoaded)가 실패해 아직 서버와 못 맞춘 상태 — 다시 보이거나 연결이 돌아오면 다시 읽는다.
  const reloadPendingRef = useRef(false);
  const [fill, setFill] = useState<FeedFill>(
    initial.partial ? "loading" : "done",
  );
  // 같은 값의 즉시 사본 — 되살리기(restoreSnapshot)와 붙은 직후 채우기가 같은 커밋에서 일어나 렌더를 기다릴 수 없다.
  const fillPendingRef = useRef(initial.partial === true);

  // 걷어낸 항목을 원래 위치와 함께 기억한다 — 되돌리기가 복원할 데이터를 목록만 알고 있기 때문.
  // (상세에서 숨긴 경우 상세는 이미 닫혀 있어 게시글 데이터를 들고 있지 않다.)
  const removedRef = useRef(new Map<number, { post: PostSummary; index: number }>());
  // 되살린 기록의 표식 — 되살린 뒤 목록이 바뀌면(복귀 재조회로 걷어 낸 글 · 바뀐 글, 숨김 등) 그 기록도 맞춘다.
  // 되살리는 setState와 같은 렌더에 반영되도록 state로 둔다(ref면 되살리기 전 첫 페이지로 기록을 덮는다).
  const [restoredEntryId, setRestoredEntryId] = useState<string | null>(null);

  const loadMore = useCallback(async () => {
    if (loadingRef.current || isLast || fillPendingRef.current) return;

    loadingRef.current = true;
    setStatus("loading");
    const nextPage = page + 1;

    if (usesCursor(listUrl)) {
      try {
        // page도 같이 보낸다 — 서버는 커서가 있으면 page를 무시하지만, page 0일 때만 조회 · 검색어 기록을 남겨
        // 0으로 보내면 이어 받기마다 첫 조회로 세진다. 커서가 없으면(빈 첫 목록) 페이지 번호로 받는다.
        // 받는 사이 다시 읽기(reloadLoaded)가 목록을 통째로 바꿔 커서가 옮겨졌으면 새 커서로 다시 받는다 — 옛 커서
        // 다음 글을 붙이면 새 목록 끝과 옛 커서 사이 글을 건너뛴다. 버리기만 하면 항목 수가 그대로일 때 바닥 감지가
        // 다시 걸리지 않아 멈춘다.
        let from: number | null;
        let list: PostList | null;
        do {
          from = cursorRef.current;
          list = await fetchFeedPage(listUrl, nextPage, {
            cursorId: from ?? undefined,
          });
        } while (cursorRef.current !== from);
        if (!list) throw new Error("board list request failed");

        // 걷어 낸 글은 다시 붙이지 않는다 — 받는 사이 걷어 낸 글은 서버가 아직 빼기 전일 수 있다.
        const removed = removedRef.current;
        setItems((prev) =>
          mergeUnique(
            prev,
            list.items.filter((post) => !removed.has(post.id)),
          ),
        );
        const last = list.items.at(-1);
        if (last) {
          cursorRef.current = last.id;
          setCursorId(last.id);
        }
        // 커서 응답의 page는 늘 0이라 쓰지 않고 이어 받은 순번으로 센다.
        pageRef.current = nextPage;
        setPage(nextPage);
        setIsLast(list.isLast || list.items.length === 0);
        setStatus("idle");
        track("list_load_more", { page: nextPage + 1 });
      } catch {
        setStatus("error");
      } finally {
        loadingRef.current = false;
      }
      return;
    }

    // 걷어 낸 k개만큼 서버 목록이 당겨져, 건너뛸 글은 서버 기준 (nextPage·size − k)번째부터다 — 그 페이지부터
    // 다시 받아 중복 제거로 붙인다. 걷어 낸 게 없으면 다음 페이지 하나만(지금과 같다).
    const shifted = [...shiftedIdsRef.current];
    const firstPage = Math.max(
      0,
      Math.floor((nextPage * FEED_PAGE_SIZE - shifted.length) / FEED_PAGE_SIZE),
    );

    try {
      const lists = await Promise.all(
        Array.from({ length: nextPage - firstPage + 1 }, (_, index) =>
          fetchFeedPage(listUrl, firstPage + index),
        ),
      );
      if (lists.some((list) => list === null)) {
        throw new Error("board list request failed");
      }
      const loaded = lists as PostList[];
      const list = loaded[loaded.length - 1];

      // 걷어 낸 글은 다시 붙이지 않는다 — 다시 받은 앞 페이지에 남아 있을 수 있다(저장 목록은 숨김 · 신고 글을
      // 빼지 않고, 받는 사이 걷어 낸 글은 서버가 아직 빼기 전일 수 있다).
      const removed = removedRef.current;
      setItems((prev) =>
        loaded.reduce(
          (merged, each) =>
            mergeUnique(
              merged,
              each.items.filter((post) => !removed.has(post.id)),
            ),
          prev,
        ),
      );
      // 이제 당겨진 서버 목록 기준으로 이어지므로 메운 만큼 비운다. 받는 사이 걷어 낸 글은 남긴다.
      for (const id of shifted) shiftedIdsRef.current.delete(id);
      pageRef.current = list.page;
      setPage(list.page);
      setIsLast(list.isLast || list.items.length === 0);
      setStatus("idle");
      // 이어 받기 기록(GA, #619) — page는 첫 묶음을 1로 센 순번(서버 page는 0부터).
      track("list_load_more", { page: list.page + 1 });
    } catch {
      setStatus("error");
    } finally {
      loadingRef.current = false;
    }
  }, [isLast, listUrl, page]);

  // 카드 ⋮ 메뉴에서 삭제가 성공하면 목록에서 걷어낸다(서버 재조회 없이 즉시 반영).
  // page/isLast는 건드리지 않는다. 서버 목록은 그만큼 당겨지므로 걷어 낸 글을 기억해 두고, 다음 loadMore가
  // 당겨진 만큼 앞 페이지까지 다시 받아 경계의 글을 메운다(#522).
  const removePost = useCallback((postId: number) => {
    setItems((prev) => {
      const at = prev.findIndex((post) => post.id === postId);
      if (at < 0) return prev;

      // 같은 값을 두 번 써도 결과가 같아 updater가 재실행돼도 안전하다.
      removedRef.current.set(postId, { post: prev[at], index: at });
      shiftedIdsRef.current.add(postId);
      return prev.filter((post) => post.id !== postId);
    });
    setRemovedIds((prev) => (prev.has(postId) ? prev : new Set(prev).add(postId)));
  }, []);

  /**
   * 숨기기 되돌리기 — 걷어냈던 카드를 원래 자리에 다시 끼워 넣는다.
   *
   * 맨 뒤에 붙이면 시간순 피드에서 글이 엉뚱한 위치로 튀므로 인덱스를 받아 같은 자리에 복원한다.
   * 그 사이 다음 페이지가 붙어 인덱스가 밀렸어도 대략 같은 구간에 놓이면 충분하다(정확한 정렬은
   * 다음 새로고침이 맞춘다). 이미 같은 id가 있으면 중복 삽입하지 않는다.
   */
  const restorePost = useCallback((post: PostSummary, index: number) => {
    setItems((prev) => {
      if (prev.some((item) => item.id === post.id)) return prev;
      // 되돌린 글은 서버 목록에도 돌아온다 — 경계를 맞추기 전이면 당겨진 수에서 뺀다.
      shiftedIdsRef.current.delete(post.id);
      const at = Math.min(Math.max(index, 0), prev.length);
      return [...prev.slice(0, at), post, ...prev.slice(at)];
    });
    setRemovedIds((prev) => {
      if (!prev.has(post.id)) return prev;
      const next = new Set(prev);
      next.delete(post.id);
      return next;
    });
  }, []);

  /**
   * 서버에서 다시 읽은 게시글을 원래 자리에 그대로 끼워 넣는다(순서 · 스크롤 유지).
   *
   * 목록에 없는 id면 아무것도 하지 않는다 — 이미 걷어냈거나 아직 안 불러온 페이지의 글이라,
   * 여기서 새로 끼워 넣으면 시간순 피드에 엉뚱한 위치로 나타난다.
   */
  const replacePost = useCallback((post: PostSummary) => {
    setItems((prev) => {
      const at = prev.findIndex((item) => item.id === post.id);
      if (at < 0) return prev;

      const next = [...prev];
      next[at] = post;
      return next;
    });
  }, []);

  /**
   * 첫 페이지를 다시 읽어 새 글만 앞에 붙인다 — 작성 후 복귀용(#38).
   *
   * 누적된 items · page를 리셋하지 않는 이유: 리셋하면 그동안 이어붙인 페이지와 스크롤이 전부
   * 날아간다. 이미 있는 id는 건너뛰므로 페이지 경계가 겹쳐도 중복되지 않는다.
   */
  const prependNew = useCallback((fresh: PostSummary[]) => {
    setItems((prev) => {
      const seen = new Set(prev.map((post) => post.id));
      const added = fresh.filter((post) => !seen.has(post.id));
      return added.length > 0 ? [...added, ...prev] : prev;
    });
  }, []);

  /**
   * 걷어낸 카드를 기억해 둔 위치로 되돌린다 — 상세에서 숨긴 뒤의 되돌리기용.
   *
   * @returns 복원했으면 true. 기억이 없으면(아직 걷어내기 전이거나 이미 복원됨) false.
   */
  const restoreRemoved = useCallback(
    (postId: number): boolean => {
      const kept = removedRef.current.get(postId);
      if (!kept) return false;

      removedRef.current.delete(postId);
      restorePost(kept.post, kept.index);
      return true;
    },
    [restorePost],
  );

  /**
   * 지금까지 불러온 페이지를 다시 읽어 카드를 제자리에서 갈아 끼운다 — 로그인 직후 viewer 갱신용(#173).
   *
   * 첫 페이지로 리셋하지 않는 이유: 로그인은 카드의 좋아요를 누르다 뜬 알럿에서 시작되는데, 돌아왔을 때
   * 목록이 맨 위로 튀면 보던 글을 잃는다. 순서 · 추가 · 제거는 건드리지 않고 같은 id만 교체한다.
   * 실패한 페이지는 옛 값으로 남긴다(다음 복귀 재조회나 새로고침이 맞춘다).
   */
  const refreshLoaded = useCallback(async () => {
    const lists = await fetchLoaded(listUrl, page);
    const fresh = new Map(
      lists.flatMap((list) => list?.items ?? []).map((post) => [post.id, post]),
    );
    if (fresh.size === 0) return;

    setItems((prev) => prev.map((post) => fresh.get(post.id) ?? post));
  }, [listUrl, page]);

  /**
   * 지금까지 불러온 페이지를 다시 읽어 목록을 서버 기준으로 통째로 바꾼다 — 앱에서 회원 차단이 바뀐 뒤용(#488).
   *
   * refreshLoaded와 달리 빠지고 더해진 글도 반영한다. 차단은 그 회원의 글이 목록에서 빠지고(해제면 다시 나타나고)
   * 카드의 author.userId는 목록 응답에 없을 수 있어(0) 웹이 직접 골라낼 수 없다. 불러온 페이지 수는 그대로 둔다 —
   * 해제로 글이 늘면 끝의 몇 장은 다음 페이지로 밀려 빠지고(다음 loadMore가 다시 붙인다), 위에서 글이 빠지거나 끼면
   * 보던 카드도 그만큼 밀린다. 메시지는 피드가 가려진 동안 오고 다시 보일 때 한 번 반영되므로 감수한다.
   * 한 페이지라도 실패하면 손대지 않는다 — 일부만 바꾸면 페이지 사이 글이 빠지거나 겹친다. 대신 "아직 못 맞춤"으로 남겨
   * 다음에 화면이 다시 보이거나 연결이 돌아올 때 다시 읽는다(아래 effect).
   * 더 새 다시 읽기가 시작됐으면 이 결과는 버리고, 다시 읽는 사이 다음 페이지가 붙었으면 늘어난 범위로 다시 읽는다
   * (붙은 페이지는 차단 전 기준일 수 있고, 지금 결과로 바꾸면 그 페이지가 빠진다).
   */
  const reloadLoaded = useCallback(async () => {
    const seq = ++reloadSeqRef.current;

    for (;;) {
      const lastPage = pageRef.current;
      const lists = await fetchLoaded(listUrl, lastPage);
      if (seq !== reloadSeqRef.current) return;
      if (pageRef.current !== lastPage) continue;
      if (lists.some((list) => list === null)) {
        reloadPendingRef.current = true;
        if (fillPendingRef.current) setFill("error");
        return;
      }

      const loaded = lists as PostList[];
      // 페이지 경계에서 같은 글이 두 번 올 수 있어 먼저 온 쪽만 남긴다.
      setItems(
        loaded.reduce<PostSummary[]>(
          (merged, list) => mergeUnique(merged, list.items),
          [],
        ),
      );
      setIsLast(loaded[loaded.length - 1].isLast);
      // 커서도 다시 읽은 목록의 끝으로 — 이어 받기가 바뀐 목록 기준으로 이어진다.
      cursorRef.current = loaded[loaded.length - 1].items.at(-1)?.id ?? null;
      setCursorId(cursorRef.current);
      // 서버 기준으로 통째로 바꿨으니 페이지 경계 · 전체 개수도 맞춰졌다.
      shiftedIdsRef.current.clear();
      setBaseTotal((prev) =>
        prev === null ? prev : loaded[loaded.length - 1].totalElements,
      );
      setRemovedIds(new Set());
      reloadPendingRef.current = false;
      fillPendingRef.current = false;
      setFill("done");
      return;
    }
  }, [listUrl]);

  // 서버가 뺀 글을 채운다(#750). 뒤로 와 남긴 목록을 되살렸으면(레이아웃 단계, 이 effect보다 먼저) 이미 온전해 건너뛴다.
  useEffect(() => {
    if (fillPendingRef.current) void reloadLoaded();
  }, [reloadLoaded]);
  const retryFill = useCallback(() => {
    setFill("loading");
    void reloadLoaded();
  }, [reloadLoaded]);

  // 못 맞춘 다시 읽기는 화면이 다시 보이거나 연결이 돌아올 때 다시 시도한다 — 차단한 회원 글이 새로고침 전까지 남지 않게.
  const retryPendingReload = useEffectEvent(() => {
    if (reloadPendingRef.current) void reloadLoaded();
  });
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "visible") retryPendingReload();
    };
    const handleOnline = () => retryPendingReload();
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("online", handleOnline);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  /** 웹에서 글을 열어 목록을 떠나기 전에 불러온 목록 · 위치를 남긴다(F1-3). */
  const saveSnapshot = useCallback(
    (position: FeedScrollPosition) => {
      saveFeedSnapshot({
        listUrl,
        items,
        page,
        isLast,
        cursorId,
        baseTotal,
        removedIds: [...removedIds],
        position,
        savedAt: Date.now(),
      });
    },
    [baseTotal, cursorId, isLast, items, listUrl, page, removedIds],
  );

  /** 남겨 둔 목록으로 되돌린다 — 뒤로 와 첫 페이지만 다시 그려졌을 때. */
  const restoreSnapshot = useCallback((snapshot: FeedSnapshot) => {
    setItems(snapshot.items);
    pageRef.current = snapshot.page;
    setPage(snapshot.page);
    setIsLast(snapshot.isLast);
    // 커서 칸이 없는 옛 기록(#723 배포 전)은 남긴 목록의 끝 글로 잇는다.
    cursorRef.current =
      snapshot.cursorId !== undefined
        ? snapshot.cursorId
        : (snapshot.items.at(-1)?.id ?? null);
    setCursorId(cursorRef.current);
    // 검색 결과 수도 떠날 때 값으로 — 첫 페이지 값으로 돌아가면 보이는 카드와 수가 어긋난다.
    setBaseTotal(snapshot.baseTotal);
    setRemovedIds(new Set(snapshot.removedIds));
    shiftedIdsRef.current.clear();
    fillPendingRef.current = false;
    setFill("done");
    setRestoredEntryId(snapshot.entryId);
  }, []);

  // 되살린 목록이 바뀌면 남긴 기록도 같이 바꾼다 — 앞으로 갔다 다시 뒤로 오면 글 열기(saveSnapshot) 없이 같은
  // 기록을 또 되살리므로, 안 바꾸면 복귀 재조회로 걷어 낸 글이 두 번째 뒤로에 돌아온다. 자리 · 저장 시각은 그대로다.
  useEffect(() => {
    if (restoredEntryId === null) return;
    updateFeedSnapshot(restoredEntryId, listUrl, {
      items,
      page,
      isLast,
      cursorId,
      baseTotal,
      removedIds: [...removedIds],
    });
  }, [
    baseTotal,
    cursorId,
    isLast,
    items,
    listUrl,
    page,
    removedIds,
    restoredEntryId,
  ]);

  return {
    items,
    page,
    isLast,
    status,
    fill,
    retryFill,
    total: baseTotal === null ? null : Math.max(0, baseTotal - removedIds.size),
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
  };
}

/**
 * 웹에서 글을 열었다 뒤로 오면 목록이 서버가 준 첫 페이지로 다시 그려져 내려 보던 글 · 위치를 잃는다(F1-3).
 * 떠날 때 불러온 목록 · 위치를 이 탭(sessionStorage)에 남기고, 뒤로 와 같은 목록이 다시 그려지면 되살린다.
 * 앱은 상세가 새 웹뷰라 목록이 그대로 남아 쓰지 않는다.
 */
export type FeedSnapshot = {
  listUrl: string;
  items: PostSummary[];
  page: number;
  isLast: boolean;
  /** 커서 목록이 이어 받을 자리(#723). 이 칸이 생기기 전 기록에는 없다. */
  cursorId?: number | null;
  baseTotal: number | null;
  removedIds: number[];
  position: FeedScrollPosition;
  savedAt: number;
  /** 떠난 방문 기록 칸에 단 표식 — 그 칸으로 돌아왔을 때만 되살린다. */
  entryId: string;
};

/**
 * 떠날 때 보던 자리 — 화면 맨 위에 걸친 글과 그 글의 화면 속 높이. 픽셀(scrollTop)로 남기지 않는 이유: 뒤로 오면
 * 위쪽 카드들(사진 · 대회 카드)이 처음엔 낮게 그려졌다 커져, 같은 픽셀이면 1000px 넘게 아래 글이 보였다.
 * 글이 없으면(빈 목록) 목록 시작점에서 내려온 거리로 맞춘다.
 */
export type FeedScrollPosition = {
  anchorPostId: number | null;
  anchorTop: number;
  offsetFromList: number;
};

const FEED_SNAPSHOT_KEY = "community-feed-snapshot";
/** 이보다 오래 지나 돌아오면 새 목록이 낫다. */
const FEED_SNAPSHOT_TTL_MS = 30 * 60 * 1000;

/** 목록을 떠날 때 그 방문 기록 칸(history.state)에 다는 표식 이름. */
const FEED_ENTRY_MARK = "ossFeedSnapshot";

function saveFeedSnapshot(snapshot: Omit<FeedSnapshot, "entryId">): void {
  try {
    const entryId = `${snapshot.savedAt}-${Math.random().toString(36).slice(2, 8)}`;
    // 떠나는 목록의 방문 기록 칸에 표식을 단다 — 뒤로 오면 브라우저가 이 칸(과 표식)을 되돌려 준다.
    // Next가 쓰는 값은 그대로 두고 표식만 더한다.
    window.history.replaceState(
      { ...(window.history.state ?? {}), [FEED_ENTRY_MARK]: entryId },
      "",
    );
    sessionStorage.setItem(
      FEED_SNAPSHOT_KEY,
      JSON.stringify({ ...snapshot, entryId } satisfies FeedSnapshot),
    );
  } catch {
    // 저장소를 못 쓰면(사생활 모드 · 용량) 되살리지 않을 뿐이다.
  }
}

/** 되살린 그 기록(entryId · listUrl이 같을 때)의 목록만 바꾼다 — 그 사이 다른 글을 열어 새로 남겼으면 그대로 둔다. */
function updateFeedSnapshot(
  entryId: string,
  listUrl: string,
  list: Pick<
    FeedSnapshot,
    "items" | "page" | "isLast" | "cursorId" | "baseTotal" | "removedIds"
  >,
): void {
  try {
    const raw = sessionStorage.getItem(FEED_SNAPSHOT_KEY);
    if (!raw) return;
    const snapshot = JSON.parse(raw) as FeedSnapshot;
    if (snapshot.entryId !== entryId || snapshot.listUrl !== listUrl) return;
    sessionStorage.setItem(
      FEED_SNAPSHOT_KEY,
      JSON.stringify({ ...snapshot, ...list } satisfies FeedSnapshot),
    );
  } catch {
    // 저장소를 못 쓰면 옛 기록이 남을 뿐이다.
  }
}

/**
 * 이 목록의 기록이 있고 뒤로 와서 다시 그려진 것이면 꺼낸다.
 * 꺼내도 지우지 않는다 — 뒤로 온 뒤 앞으로 갔다 다시 뒤로 와도 같은 칸이면 또 되살린다(지우면 두 번째 뒤로에서 첫 페이지만 남았다). 되살린 뒤 바뀐 목록은 그 기록에 다시 적는다.
 * 다른 글을 열면 그때 새로 남긴다. 오래됐거나 떠난 사이 차단이 바뀌었으면 지운다.
 */
export function takeFeedSnapshot(listUrl: string): FeedSnapshot | null {
  try {
    const raw = sessionStorage.getItem(FEED_SNAPSHOT_KEY);
    if (!raw) return null;
    const snapshot = JSON.parse(raw) as FeedSnapshot;
    // 다른 목록(홈이 바꾸기 전 탭을 먼저 그린 경우)이면 남겨 둔다 — 주소의 탭 목록이 곧 다시 그려진다.
    if (snapshot.listUrl !== listUrl) return null;
    // 떠난 그 방문 기록 칸으로 돌아온 게 아니면(탭 바 '홈'처럼 새로 온 목록) 꺼내지 않는다 — 뒤로 올 때를 위해 남겨 둔다.
    if (!cameBackTo(snapshot)) return null;
    // 떠난 사이 차단을 바꿨으면(상세에서 글쓴이 · 댓글 작성자 차단) 남긴 목록에 그 회원 글이 있을 수 있다 — 새 목록으로.
    if (
      Date.now() - snapshot.savedAt > FEED_SNAPSHOT_TTL_MS ||
      readBlockChangedAt() > snapshot.savedAt
    ) {
      sessionStorage.removeItem(FEED_SNAPSHOT_KEY);
      return null;
    }
    return snapshot;
  } catch {
    return null;
  }
}

/**
 * 떠난 그 방문 기록 칸으로 뒤로 · 앞으로 돌아왔는지 — 같은 문서 안(Next 라우터)이든 문서째 다시 열렸든 브라우저가
 * 그 칸의 history.state를 되돌려 준다. popstate로 알아채려 하면 Next가 먼저 화면을 그려 늦는다.
 * 같은 칸을 새로고침한 경우는 새 목록이 낫다.
 */
function cameBackTo(snapshot: FeedSnapshot): boolean {
  const state = window.history.state as Record<string, unknown> | null;
  if (state?.[FEED_ENTRY_MARK] !== snapshot.entryId) return false;
  const navigation = performance.getEntriesByType("navigation")[0] as
    | PerformanceNavigationTiming
    | undefined;
  return !(navigation?.type === "reload" && performance.timeOrigin > snapshot.savedAt);
}

/** 페이지 조건 밖의 선택 — 커서(이전 응답의 마지막 글 id, #723) · 한 번에 받을 개수(기본 FEED_PAGE_SIZE). */
type FeedPageOptions = { cursorId?: number; size?: number };

/** 목록 BFF 경로에 페이지 조건을 붙인다(page는 0부터). listUrl에 쿼리스트링이 없어도 동작한다. */
export function feedPageUrl(
  listUrl: string,
  page: number,
  { cursorId, size = FEED_PAGE_SIZE }: FeedPageOptions = {},
): string {
  const separator = listUrl.includes("?") ? "&" : "?";
  const cursor = cursorId === undefined ? "" : `&cursorId=${cursorId}`;
  return `${listUrl}${separator}page=${page}&size=${size}${cursor}`;
}

/** 한 페이지를 읽는다. 실패하면 null — 호출부가 옛 값을 유지한다. 홈 카테고리 탭(#590)이 첫 페이지를 읽을 때도 쓴다. */
export async function fetchFeedPage(
  listUrl: string,
  page: number,
  options?: FeedPageOptions,
): Promise<PostList | null> {
  try {
    // 멈춘 연결에서 불러오는 중이 끝나지 않게 15초가 넘으면 실패로 본다.
    const response = await bffFetch(feedPageUrl(listUrl, page, options), {
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return null;

    const body = (await response.json().catch(() => null)) as
      | { data?: PostList }
      | null;
    return body?.data ?? null;
  } catch {
    return null;
  }
}

/**
 * 지금까지 불러온 범위(0..lastPage)를 다시 읽는다. 하나라도 실패하면 그 자리가 null이다.
 * 커서 목록은 맨 위부터 불러온 만큼을 요청 하나로 받는다(#723) — 페이지 번호로 나눠 받으면 그 사이 빠진 글만큼 경계가
 * 당겨져 글을 건너뛰고, 커서로 이어 받으면 요청이 하나씩 차례로 늘어난다. 페이지 번호 목록은 페이지마다 받는다.
 */
async function fetchLoaded(
  listUrl: string,
  lastPage: number,
): Promise<(PostList | null)[]> {
  if (usesCursor(listUrl)) {
    return [
      await fetchFeedPage(listUrl, 0, {
        size: (lastPage + 1) * FEED_PAGE_SIZE,
      }),
    ];
  }
  const pages = Array.from({ length: lastPage + 1 }, (_, index) => index);
  return Promise.all(pages.map((index) => fetchFeedPage(listUrl, index)));
}

/** 이미 있는 id는 건너뛰고 새 항목만 이어 붙인다(페이지 경계 중복 방지). */
function mergeUnique(
  prev: PostSummary[],
  next: PostSummary[],
): PostSummary[] {
  const seen = new Set(prev.map((post) => post.id));
  const fresh = next.filter((post) => !seen.has(post.id));
  return fresh.length > 0 ? [...prev, ...fresh] : prev;
}
