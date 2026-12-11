/**
 * 외부 브라우저에서 앱으로 넘기는 링크 규칙.
 *
 * WHY 유니버설 링크가 아니라 커스텀 스킴인가:
 * iOS는 "이미 보고 있는 페이지와 같은 도메인"의 링크를 탭했을 때 유니버설 링크를 발동시키지 않는다.
 * 공유 링크로 들어온 상세 페이지 위의 '앱 열기'가 정확히 그 경우라, 그 경로로는 앱이 열리지 않는다.
 * 스크립트 내비게이션(location.href)에도 반응하지 않아 우회도 불가능하다 — 실기기로 확인했다(#72).
 *
 * 앱은 이 스킴을 받아 안에 실린 https URL을 꺼낸 뒤 기존 유니버설 링크와 같은 검증을 태운다.
 * 그래서 목적지는 여전히 지금 보고 있는 URL 그대로이고, 쿼리 파라미터가 늘어도 앱 재배포가 필요 없다.
 * 계약: jiu-jitsu-org/jiu-jitsu-ios#25
 *
 * 안드로이드도 같은 이유(Chrome도 같은 도메인 링크는 App Links로 넘기지 않는다)로 같은 앱 주소를 쓰되,
 * 앱 유무 판단을 브라우저에 맡기려고 Chrome `intent:`로 감싼다(buildAndroidOpenInAppUrl).
 * 계약: jiu-jitsu-org/jiu-jitsu-android#26
 */

/** iOS(Info.plist CFBundleURLTypes) · 안드로이드(매니페스트 intent-filter)가 등록한 스킴. 바꾸면 앱도 함께 배포해야 한다. */
const APP_SCHEME = "bjjossapp";

/** App Store 앱 ID (com.jiujitsulab.connect). */
const APP_STORE_ID = "6760534202";

/**
 * 스킴을 연 뒤 앱 전환을 기다리는 시간.
 *
 * 짧으면 앱이 뜨기 전에 App Store로 튀고, 길면 미설치 사용자가 멍하니 기다린다.
 * 확인 알럿(iOS가 커스텀 스킴에 한 번 띄운다)을 읽고 수락하는 시간까지 감안한 값이다.
 */
const APP_STORE_FALLBACK_DELAY_MS = 2000;

export const APP_STORE_URL = `https://apps.apple.com/kr/app/id${APP_STORE_ID}`;

/** 안드로이드 앱 패키지(jiu-jitsu-android `applicationId`). */
const ANDROID_PACKAGE = "kr.bjj_oss";

/**
 * Play 스토어 앱 페이지(#520). 안드로이드 '앱으로 보기'에서 앱이 없거나, 앱 주소를 받지 못하는 옛 빌드일 때
 * 브라우저가 대신 여는 곳이다(buildAndroidOpenInAppUrl의 `S.browser_fallback_url`).
 */
const PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`;

/**
 * 안드로이드 기기인지 — Chrome · 삼성 인터넷 · 인앱 브라우저 모두 User-Agent에 `Android`를 싣는다.
 * 이 값이면 '앱으로 보기'가 `intent:` 주소가 된다. 삼성 인터넷 · 카카오톡 인앱이 `intent:`를 Chrome처럼
 * 처리하는지는 실기기 확인 전이다(#713) — 안 되는 곳은 여기서 User-Agent로 빼 Play 스토어로 보낸다.
 */
export function isAndroidUserAgent(userAgent: string): boolean {
  return /\bAndroid\b/i.test(userAgent);
}

/**
 * 지금 보고 있는 페이지를 앱에서 열기 위한 스킴 URL.
 *
 * `encodeURIComponent`는 필수다 — 인코딩하지 않으면 원본 URL에 `&`가 있을 때
 * 앱이 payload를 첫 파라미터에서 잘라 읽는다.
 */
export function buildOpenInAppUrl(currentUrl: string): string {
  return `${APP_SCHEME}://open?url=${encodeURIComponent(currentUrl)}`;
}

/**
 * 안드로이드에서 지금 보고 있는 페이지를 앱에서 열기 위한 Chrome `intent:` 주소.
 *
 * 앱 주소(buildOpenInAppUrl)와 같은 `bjjossapp://open?url=…`을 패키지와 함께 싣는다. 앱이 있으면 앱이 그 글로 열고,
 * 앱이 없거나 이 스킴을 모르는 옛 빌드면 브라우저가 `S.browser_fallback_url`(Play 스토어)로 보낸다.
 * `intent:`를 모르는 브라우저(아무 일도 안 일어남)를 위한 타이머 안전망은 scheduleAppStoreFallback이 건다.
 * fallback 값도 `#Intent;…;end` 안에서 `;`·`#`이 구분자로 읽히지 않게 인코딩한다.
 */
export function buildAndroidOpenInAppUrl(currentUrl: string): string {
  return (
    `intent://open?url=${encodeURIComponent(currentUrl)}` +
    `#Intent;scheme=${APP_SCHEME};package=${ANDROID_PACKAGE}` +
    `;S.browser_fallback_url=${encodeURIComponent(PLAY_STORE_URL)};end`
  );
}

/** 미설치 폴백을 기다리는 중인지(연타 방지). */
let fallbackPending = false;

/** '앱으로 보기'를 누른 결과(#579 `open_app_click` result). 앱이 떴는지(페이지가 숨음), 스토어로 넘겼는지. */
export type OpenInAppResult = "app_opened" | "store_redirect";

/**
 * 스킴으로 앱이 열리지 않으면 스토어로 보낸다 — iPhone · 그 밖은 App Store, 안드로이드는 Play 스토어(아래).
 *
 * onResult(#579): 페이지가 숨으면(앱이 뜸) "app_opened", 타이머가 끝나 App Store로 넘기면 "store_redirect".
 * 이미 기다리는 중에 또 누르면(연타) 새로 걸지 않는다 — 결과가 한 번만 나오게.
 *
 * 앱이 열리면 페이지가 백그라운드로 가면서 visibilitychange/pagehide가 발화하므로 그때 취소한다.
 * 미설치면 아무 일도 일어나지 않아 타이머가 그대로 만료된다.
 *
 * 한계: 앱이 있어도 iOS 확인 알럿을 사용자가 "취소"하면 페이지가 계속 보이는 상태라 App Store로
 * 넘어간다. 알럿 취소를 감지할 웹 API가 없어 감수한다(스킴 방식의 알려진 트레이드오프).
 *
 * 안드로이드: 보통은 브라우저가 처리한다 — 앱이 뜨거나 `intent:`의 browser_fallback_url로 Play 스토어에 가면
 * 페이지가 숨어 타이머가 취소된다. `intent:`를 모르고 아무 일도 하지 않는 브라우저에서만 타이머가 끝나 Play 스토어로
 * 보낸다(App Store로 보내면 설치할 수 없다, #520).
 * result는 누른 즉시 store_redirect 하나로 남긴다: 앱이 뜰 때도, browser_fallback_url로 Play 스토어에 갈 때도
 * 페이지가 숨는 것은 같아, 둘을 가를 신호가 없다고 보고 나누지 않는다(실기기 확인 전).
 */
export function scheduleAppStoreFallback(
  onResult?: (result: OpenInAppResult) => void,
  delayMs: number = APP_STORE_FALLBACK_DELAY_MS,
): void {
  const android = isAndroidUserAgent(navigator.userAgent);
  // 안드로이드 result는 누를 때마다 바로 남긴다(위 주석). 타이머 쪽은 결과를 다시 알리지 않는다.
  if (android) onResult?.("store_redirect");
  const report = android ? undefined : onResult;
  const storeUrl = android ? PLAY_STORE_URL : APP_STORE_URL;

  if (fallbackPending) return;
  fallbackPending = true;

  const timer = window.setTimeout(() => {
    cleanup();
    report?.("store_redirect");
    window.location.href = storeUrl;
  }, delayMs);

  function cleanup() {
    fallbackPending = false;
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    window.removeEventListener("pagehide", cancel);
  }

  function cancel() {
    window.clearTimeout(timer);
    cleanup();
    report?.("app_opened");
  }

  function handleVisibilityChange() {
    if (document.hidden) cancel();
  }

  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("pagehide", cancel);
}
