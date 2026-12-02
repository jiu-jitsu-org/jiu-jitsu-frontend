"use client";

import { useCallback } from "react";

import {
  useAuth,
  useIsSignedIn,
} from "@/features/auth/presentation/auth-provider";
import { useIsDemoMode } from "@/features/community/presentation/community-demo-context";
import {
  useIsExternalBrowser,
  type LoginPromptReason,
} from "@/shared/lib/native-bridge";
import { useOpenInAppPrompt } from "@/shared/ui";

/**
 * 로그인이 필요한 행위를 탭 시점에 가로챈다 — 외부 브라우저는 앱 안내(#72), 앱 웹뷰 비로그인은
 * 로그인 알럿(#173).
 *
 * WHY 탭 시점인가(앱 웹뷰): "일단 실행 → 401 → 알럿"이면 좋아요·저장이 켜졌다 꺼지며 깜빡이고,
 * 댓글은 다 입력한 뒤 전송 시점에야 막힌다. 요청을 보내기 전에 막아 낙관적 토글·401 왕복을 없앤다.
 * 로그인 후 누르려던 행위는 자동 실행하지 않는다(promptLogin) — 좋아요·저장 API가 토글이라 이미 눌렀던
 * 글이 취소될 수 있고, 정책도 화면 복귀까지만 요구한다.
 *
 * WHY 외부 브라우저는 안내인가: 공유 링크로 들어온 사용자에게 좋아요·댓글·저장이 회색으로 죽어 있으면
 * 고장난 것으로 읽히고, 로그인 UI를 띄울 네이티브도 없다. 요청은 보내지 않는다(401 확정 왕복).
 *
 * 세션 판정 중(loading)에는 서버가 요청 쿠키로 본 힌트(useIsSignedIn)를 따른다 — 앱은 화면을 부르기 전에
 * 쿠키를 심어 두므로, 판정을 기다리며 탭을 버리면 상세를 열자마자 누른 좋아요·저장이 무시된다(#526).
 * 토큰이 만료됐으면 요청 쪽(bffFetch)이 갱신 뒤 다시 보낸다. 힌트가 없거나 비로그인이면 지금처럼 무시한다 —
 * 비로그인으로 보면 로그인 사용자에게 알럿이 뜬다.
 * 예시(데모)는 네트워크 없이 UX만 보여주는 화면이라 가로채지 않는다.
 *
 * `reason`은 로그인 안내 이유(사전 코드, #577) — 앱 로그인 안내와 브라우저 창 기록(`login_prompt_view`)에 실린다.
 * `message`는 외부 브라우저 안내 문구다. 완성된 문장으로 넘긴다(조사 처리를 피하기 위함).
 * `guest`는 앱 웹뷰 비로그인 여부 — 신고·알림처럼 진입점 자체를 감추는 곳이 쓴다.
 * `signedOut`은 앱 웹뷰 · 외부 브라우저를 가리지 않은 비로그인 여부 — 로그인 액션만 모인 카드 ⋮ 메뉴처럼
 * 외부 브라우저에서도 감추는 곳이 쓴다(상세는 외부 브라우저면 앱바째 감춘다, PostDetailHeader).
 */
export function useLoginGuard(): {
  externalBrowser: boolean;
  guest: boolean;
  signedOut: boolean;
  guard: (
    action: () => void,
    reason: LoginPromptReason,
    message: string,
  ) => () => void;
} {
  const externalBrowser = useIsExternalBrowser();
  const openInApp = useOpenInAppPrompt();
  const demo = useIsDemoMode();
  const { status, promptLogin } = useAuth();
  const signedIn = useIsSignedIn();

  const guard = useCallback(
    (action: () => void, reason: LoginPromptReason, message: string) => () => {
      if (externalBrowser) {
        openInApp.prompt({ message, reason });
        return;
      }
      if (demo) {
        action();
        return;
      }
      if (status === "loading") {
        if (signedIn) action();
        return;
      }
      if (status === "anonymous") {
        promptLogin({ reason });
        return;
      }
      action();
    },
    [demo, externalBrowser, openInApp, promptLogin, signedIn, status],
  );

  return {
    externalBrowser,
    guest: !externalBrowser && !demo && !signedIn,
    signedOut: !demo && !signedIn,
    guard,
  };
}
