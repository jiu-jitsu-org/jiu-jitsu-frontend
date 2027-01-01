import { createGetPostListUseCase } from "@/features/community/application/community-use-case-factory";
import type { PostSummary } from "@/features/community/domain/post-summary";
import { isPostOpenToSearch } from "@/features/community/domain/search-engine-visibility";

/** 사이트맵 한 줄 — 검색에 연 글. */
export type SearchSitemapPost = {
  id: number;
  /** 마지막 수정일(ISO 8601, UTC). 서버 값을 읽지 못하면 null — 사이트맵에서 수정일만 뺀다. */
  lastModified: string | null;
};

const PAGE_SIZE = 100;
/** 넘겨 볼 페이지 상한(글 10,000개) — 닿으면 운영자 글만 주는 API가 필요하다는 뜻이라 로그를 남긴다. */
const MAX_PAGES = 100;
/** 새 글 · 지운 글이 사이트맵에 반영되는 데 걸리는 시간. */
const CACHE_MS = 60 * 60 * 1000;
/** 받기에 실패하면 이만큼 뒤에 다시 시도한다 — 장애 동안 요청마다 백엔드를 두드리지 않게. */
const RETRY_MS = 30 * 1000;

let cached: { posts: SearchSitemapPost[]; at: number } | null = null;
let failedAt: number | null = null;
let inflight: Promise<SearchSitemapPost[] | null> | null = null;

/**
 * 사이트맵에 실을 글(#750) — 검색에 여는 글(isPostOpenToSearch)만.
 *
 * 운영자 글만 주는 목록 API가 없어 피드(GET /board)를 커서로 끝까지 넘기며 고른다. 숨긴 글 · 지운 글은 서버 목록에 없다.
 * 늘 비로그인으로 읽는다 — 보는 사람의 차단 · 숨김에 따라 목록이 달라지지 않고, 기억한 값을 모두에게 같이 쓴다.
 * 새로 받기에 실패하면 지난 목록을 그대로 쓰고, 지난 목록도 없으면 null이다.
 */
export async function getSearchSitemapPosts(): Promise<
  SearchSitemapPost[] | null
> {
  const now = Date.now();
  if (cached && now - cached.at < CACHE_MS) return cached.posts;
  if (failedAt !== null && now - failedAt < RETRY_MS) {
    return cached?.posts ?? null;
  }
  return (await refreshPosts()) ?? cached?.posts ?? null;
}

function refreshPosts(): Promise<SearchSitemapPost[] | null> {
  inflight ??= loadOpenPosts()
    .then((posts) => {
      cached = { posts, at: Date.now() };
      failedAt = null;
      return posts;
    })
    .catch((error: unknown) => {
      failedAt = Date.now();
      console.error("[community:search-sitemap] 글 목록 조회 실패:", error);
      return null;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** 피드를 끝까지 넘긴다. 한 페이지라도 실패하면 던진다 — 일부만 실으면 빠진 글이 지워진 것으로 읽힌다. */
async function loadOpenPosts(): Promise<SearchSitemapPost[]> {
  const getPostList = createGetPostListUseCase(null);
  const posts = new Map<number, SearchSitemapPost>();
  let cursorId: number | undefined;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const list = await getPostList.execute({
      boardListType: "FEED",
      page,
      size: PAGE_SIZE,
      cursorId,
    });
    for (const post of list.items) {
      if (!isPostOpenToSearch(post)) continue;
      posts.set(post.id, { id: post.id, lastModified: lastModifiedOf(post) });
    }

    const last = list.items.at(-1);
    if (list.isLast || !last) return [...posts.values()];
    cursorId = last.id;
  }

  console.warn(
    `[community:search-sitemap] 글이 ${PAGE_SIZE * MAX_PAGES}개를 넘어 오래된 글은 사이트맵에서 빠졌습니다.`,
  );
  return [...posts.values()];
}

/** 서버 updatedAt은 글을 고치거나 숨김을 바꿀 때만 바뀐다(조회 · 좋아요 · 댓글로는 안 바뀜). */
function lastModifiedOf(post: PostSummary): string | null {
  const time = Date.parse(post.updatedAt ?? post.createdAt);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}
