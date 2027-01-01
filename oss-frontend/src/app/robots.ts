import type { MetadataRoute } from "next";

import { isSearchEngineOpen } from "@/config/env";
import { getRequestOrigin } from "@/shared/lib/request-origin";

/**
 * robots.txt (#513) — 검색 엔진이 들어오지 않을 경로.
 *
 * 로그인해야 의미가 있는 화면(내 활동 · 알림함 · 차단 목록 · 글쓰기 · 수정)과 BFF(`/api`), 디자인 시스템(`/ds`)은 막는다.
 * `/api`를 막으면 로봇이 화면을 실행해도 회원 글 · 댓글을 읽지 못한다 — 검색에 열린 화면은 이것들을 `/api`로만 받는다(#750).
 * 글 · 밸런스 게임 상세는 여기서 막지 않고 페이지 메타의 noindex로 뺀다(community/layout.tsx) — robots.txt로 막으면
 * 검색 엔진이 noindex를 읽지 못해 주소만 결과에 남을 수 있다. 홈 · 대회 · 정책은 연다.
 * 카카오톡 등 링크 미리보기는 robots.txt를 보지 않는다.
 *
 * 사이트맵(#750)은 운영 서버만 알린다 — 같은 빌드가 dev · 운영에 올라가 요청 때 정한다(도메인을 헤더에서 읽어 요청마다 만든다).
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = await getRequestOrigin();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/ds",
        "/community/me",
        "/community/notifications",
        "/community/blocked-users",
        "/community/write",
        "/community/*/edit",
      ],
    },
    ...(origin && isSearchEngineOpen()
      ? { sitemap: new URL("/sitemap.xml", origin).href }
      : {}),
  };
}
