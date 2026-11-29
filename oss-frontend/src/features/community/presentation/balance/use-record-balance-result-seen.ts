"use client";

import { useEffect, useRef } from "react";

import { useOnLogin } from "@/features/auth/presentation/auth-provider";
import type { BalanceGame } from "@/features/community/domain/balance-game";
import { bffFetch } from "@/shared/lib/http/bff-fetch";

/**
 * 끝난 판 결과가 보일 때 서버에 '결과 봤음'을 남긴다(#685, POST result-views).
 *
 * 서버는 다음 날 11:55까지 결과를 안 본 투표자에게만 결과 알림을 보낸다(jiu-jitsu-backend#291). 남기지 않으면 이미 본
 * 사람에게도 알림이 가고, 홈 어제 결과도 다시 나온다. 홈 어제 결과 · 홈 자정 ~ 00:30 결과 · 끝난 판 상세 · 내 활동 목록의
 * 어제 판이 부른다.
 *
 * - 내가 투표한 끝난 판이고 `resultSeen`이 false일 때만 — 비로그인 · 안 투표함 · 마감 전은 서버가 null을 줘서 부르지 않는다.
 *   보는 중에 마감돼 다시 읽은 판이 false로 오면 그때 남긴다.
 * - 앱이 화면을 숨긴 채 미리 그릴 때(#409)는 본 것이 아니라 처음 보일 때 남긴다.
 * - 실패해도 화면은 그대로다(오류를 띄우지 않음). 다음에 판을 다시 받거나 다시 열어 결과가 보일 때 또 남긴다.
 *
 * game이 null이면 아무것도 하지 않는다 — 결과가 보여도 남기지 않을 판(내 활동의 더 지난 판)을 호출부가 거른다.
 */
export function useRecordBalanceResultSeen(game: BalanceGame | null): void {
  // 남겼거나 남기는 중인 판 — 같은 판을 다시 받아도(복귀 재조회 · router.refresh) 두 번 보내지 않는다.
  const recordedRef = useRef<number | null>(null);
  // 화면이 살아 있는 채 로그인 · 계정이 바뀌면 앞 계정의 기록이다 — 비워 두면 새 계정으로 다시 받은 판에 남긴다.
  // (화면은 로그인 때 판을 다시 읽어 game이 바뀌므로 아래 effect가 다시 돈다.)
  useOnLogin(() => {
    recordedRef.current = null;
  });

  useEffect(() => {
    if (!game || !game.closed || game.myVote === null) return;
    if (game.resultSeen !== false) return;
    const { contentId } = game;
    if (recordedRef.current === contentId) return;

    function record() {
      recordedRef.current = contentId;
      const forget = () => {
        if (recordedRef.current === contentId) recordedRef.current = null;
      };
      void bffFetch(`/api/community/balance-game/${contentId}/result-views`, {
        method: "POST",
      })
        .then((response) => {
          if (!response.ok) forget();
        })
        .catch(forget);
    }

    if (document.visibilityState === "visible") {
      record();
      return;
    }
    function handleVisibility() {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", handleVisibility);
      record();
    }
    document.addEventListener("visibilitychange", handleVisibility);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibility);
  }, [game]);
}
