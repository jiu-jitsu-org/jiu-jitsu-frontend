"use client";

import { useSyncExternalStore } from "react";

import {
  APP_STORE_URL,
  buildAndroidOpenInAppUrl,
  buildOpenInAppUrl,
  isAndroidUserAgent,
} from "@/shared/lib/app-link";

// 현재 주소는 클라이언트 전용(window) 외부 상태다.
// useSyncExternalStore로 읽어 SSR 하이드레이션 불일치와 effect 내 setState를 피한다.
const subscribeNoop = () => () => {};

const getCurrentUrl = () => window.location.href;

const getServerSnapshot = () => null;

const getIsAndroid = () => isAndroidUserAgent(navigator.userAgent);

const getIsAndroidOnServer = () => false;

/**
 * "지금 보고 있는 페이지를 앱에서 열기" 링크의 href.
 *
 * 반드시 `<a href>`에 꽂아야 한다 — iOS는 사용자의 실제 링크 탭에만 반응하고
 * onClick + router.push 같은 스크립트 내비게이션에는 반응하지 않는다(#72 실측).
 * 탭 시 미설치 폴백(scheduleAppStoreFallback)은 호출부가 onClick으로 건다.
 *
 * 주소를 아직 못 읽었으면(서버 스냅샷) App Store로 보낸다 — 탭이 빨라도 최소한 설치 경로로는 이어진다.
 * 브라우저면 배너가 서버 HTML부터 그려지지만(#510) 하이드레이션 전에는 미설치 폴백(onClick)이 붙지 않아,
 * 스킴 주소를 미리 넣으면 앱이 없는 사람(공유 링크를 받은 사람 대부분)이 오류 알림에서 멈춘다 — 그래서 그대로 둔다.
 *
 * 안드로이드는 같은 앱 주소를 Chrome `intent:`로 감싼다(#713) — 앱이 없으면 브라우저가 Play 스토어로 보낸다.
 * 하이드레이션 전에는 위와 같이 App Store.
 *
 * 상단 배너와 "앱에서 계속하기" 다이얼로그가 함께 쓴다.
 */
export function useOpenInAppHref(): string {
  const currentUrl = useSyncExternalStore(
    subscribeNoop,
    getCurrentUrl,
    getServerSnapshot,
  );

  const android = useSyncExternalStore(
    subscribeNoop,
    getIsAndroid,
    getIsAndroidOnServer,
  );

  if (!currentUrl) return APP_STORE_URL;
  return android
    ? buildAndroidOpenInAppUrl(currentUrl)
    : buildOpenInAppUrl(currentUrl);
}
