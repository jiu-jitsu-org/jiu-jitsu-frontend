import { isSearchEngineOpen } from "@/config/env";
import {
  getSearchSitemapPosts,
  type SearchSitemapPost,
} from "@/features/community/application/get-search-sitemap-posts";
import { getRequestOrigin } from "@/shared/lib/request-origin";

/**
 * 사이트맵(#750) — 검색에 여는 글(지금은 운영자 글)의 주소와 마지막 수정일. 주소는 robots.txt가 알려 준다.
 *
 * Next의 `app/sitemap.ts` 대신 라우트로 두는 이유: dev 서버에서는 없는 주소(404)여야 하고, 목록을 못 읽었을 때 빈 사이트맵
 * (글이 모두 지워졌다는 뜻)이 아니라 503으로 "나중에 다시"를 알려야 한다. 같은 빌드가 dev · 운영에 올라가 요청 때 정한다.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const origin = isSearchEngineOpen() ? await getRequestOrigin() : null;
  if (!origin) return new Response(null, { status: 404 });

  const posts = await getSearchSitemapPosts();
  if (!posts) {
    return new Response(null, { status: 503, headers: { "Retry-After": "60" } });
  }

  return new Response(sitemapXml(origin, posts), {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}

/** 글 상세의 canonical과 같은 주소(쿼리 없음)를 싣는다. id는 숫자, 수정일은 ISO라 그대로 넣어도 된다. */
function sitemapXml(origin: URL, posts: SearchSitemapPost[]): string {
  const urls = posts.map(({ id, lastModified }) =>
    [
      "<url>",
      `<loc>${escapeXml(new URL(`/community/${id}`, origin).href)}</loc>`,
      lastModified ? `<lastmod>${lastModified}</lastmod>` : "",
      "</url>",
    ].join(""),
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    "</urlset>",
    "",
  ].join("\n");
}

/** 도메인은 요청 헤더에서 온다 — XML을 깨는 글자가 섞여도 안전하게. */
function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
