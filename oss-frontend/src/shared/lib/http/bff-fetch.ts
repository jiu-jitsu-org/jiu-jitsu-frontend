import { refreshSessionViaBridge } from "@/shared/lib/native-bridge";

import { isLoginRequiredFailure, isRefreshableAuthCode } from "./api-error";

/**
 * 브라우저 → BFF(/api/*) 호출 공통 래퍼.
 *
 * WHY: 세션 쿠키의 accessToken이 만료(A0003)되거나 무효(A0006)가 되면 백엔드가 거절하는데, refreshToken은
 * 네이티브 Keychain에만 있어 웹은 스스로 갱신할 수 없다. 이를 감지하면 네이티브에 갱신을
 * 위임(single-flight)하고, 새 세션이 서면 "실패한 그 호출만" 1회 재시도한다. 갱신 실패(세션
 * 만료)면 원래 응답을 그대로 반환해 호출부가 처리한다(401 → 로그인 안내 여부는 `isLoginRequiredResponse`).
 *
 * `fetch`와 동일 시그니처(입력 URL + init)라, 클라이언트 BFF 호출은 `fetch` → `bffFetch`
 * 치환만 하면 되고 이후 `response.ok`/status 처리는 그대로 둔다. (서버사이드 업스트림 호출은
 * `HttpClient`가 담당하며 이 래퍼와 무관하다.)
 */

/** BFF 에러 응답의 업스트림 코드. 커뮤니티 BFF는 업스트림 error.body를 details로 실어 내려준다. 본문은 복사본으로 읽는다. */
async function readUpstreamCode(response: Response): Promise<unknown> {
  try {
    const body = (await response.clone().json()) as {
      details?: { code?: unknown };
    } | null;
    return body?.details?.code;
  } catch {
    return undefined;
  }
}

/** 앱에 갱신을 맡길 응답인지 — 만료(403 A0003) · 무효(401 A0006). */
async function isRefreshableAuthResponse(response: Response): Promise<boolean> {
  if (response.status !== 401 && response.status !== 403) return false;
  return isRefreshableAuthCode(await readUpstreamCode(response));
}

/**
 * 실패 응답에 로그인 안내를 띄울지 — 401 중 무효 토큰(A0006)은 뺀다(`isLoginRequiredFailure`).
 * bffFetch가 돌려준 A0006은 갱신이 안 된 것이라 앱이 세션 만료로 정리한다. 응답이 없으면(망 끊김) false.
 */
export async function isLoginRequiredResponse(
  response: Response | null | undefined,
): Promise<boolean> {
  if (response?.status !== 401) return false;
  return isLoginRequiredFailure(401, await readUpstreamCode(response));
}

export async function bffFetch(
  input: string,
  init?: RequestInit,
): Promise<Response> {
  const response = await fetch(input, init);
  if (!(await isRefreshableAuthResponse(response))) return response;

  try {
    await refreshSessionViaBridge();
  } catch {
    return response;
  }
  return fetch(input, init);
}
