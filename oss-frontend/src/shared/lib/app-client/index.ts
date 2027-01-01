// 앱 여부 · 버전(#510). 힌트는 서버에서만 깐다 — 서버 컴포넌트 AppClientHint(./app-client-hint)를 경로로 import한다.
// 서버에서 요청이 앱인지 볼 때도 ./read-app-client를 경로로 import한다(next/headers는 클라이언트 번들에 못 들어간다).
export { appVersionAtLeast, type AppClient } from "./app-client";
export { useAppClientHint, useAppVersion } from "./app-client-context";
