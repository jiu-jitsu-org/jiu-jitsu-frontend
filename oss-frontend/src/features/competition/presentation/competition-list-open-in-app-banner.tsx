"use client";

import { OpenInAppBanner } from "@/features/community/presentation/open-in-app-banner";
import { useIsExternalBrowser } from "@/shared/lib/native-bridge";

/**
 * 대회 목록 맨 위 '앱 열기' 배너 — 외부 브라우저에서만 (#745).
 *
 * 앱 웹뷰의 대회 탭은 앱이 머리를 그리므로 아무것도 그리지 않는다. 브라우저는 SNS 프로필 링크 등으로 들어온
 * 첫 화면이라 홈(HomeOpenInAppBanner)처럼 배너를 두고, 고정 머리가 없어 목록과 함께 스크롤된다.
 * 서버가 User-Agent로 브라우저를 알면 첫 프레임부터 그린다(대회 목록 페이지 · 로딩의 AppClientHint, #510).
 */
export function CompetitionListOpenInAppBanner() {
  const externalBrowser = useIsExternalBrowser();
  return externalBrowser ? <OpenInAppBanner /> : null;
}
