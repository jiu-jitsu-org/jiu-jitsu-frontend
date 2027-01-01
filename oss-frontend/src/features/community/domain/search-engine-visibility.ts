import type { PostAuthor } from "@/features/community/domain/post";

/**
 * 이 글을 검색 엔진에 여는지(#750) — 검색 노출은 모두 이 한곳에서 정한다.
 *
 * 지금은 운영자가 쓴 글만 연다. 회원 글은 처리방침이 말하는 공개 범위("서비스 내 다른 이용자")보다 넓어져 열지 않는다(#513).
 * 회원 글도 열게 되면 이 조건만 바꾼다 — 아래가 모두 같은 값을 쓴다.
 * - 글 상세의 robots · canonical (`app/community/[id]/page.tsx`)
 * - 사이트맵에 실을 글 (`get-search-sitemap-posts.ts`)
 * - 검색에 열린 화면의 서버 HTML에 남길 글 (홈 피드 · '○○의 다른 글')
 *
 * 글이 아니라 그 글에 달린 회원 댓글은 여는 대상이 아니다 — 여는 글이면 오히려 서버 HTML에서 뺀다
 * (`get-post-detail-page-data.ts`). 대회 이야기도 글마다 가르지 않고 통째로 뺀다
 * (`get-competition-detail-page-data.ts`). 회원 글을 열 때 이 둘도 열지는 따로 정한다.
 *
 * 앱 안 글 검색(`post-search.ts`)과는 다른 일이다.
 */
export function isPostOpenToSearch(post: {
  author: Pick<PostAuthor, "isOperator">;
}): boolean {
  return post.author.isOperator === true;
}
