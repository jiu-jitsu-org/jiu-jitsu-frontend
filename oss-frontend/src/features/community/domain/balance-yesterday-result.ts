import type { BalanceGame } from "@/features/community/domain/balance-game";
import { toKstDateKey, toKstIso } from "@/shared/lib/time";

/**
 * 메인 홈 '어제의 밸런스 게임' 결과(#681) — 어제 판에 투표한 사람이 다음 날 홈에 처음 들어오면 오늘 판보다
 * 어제 판 결과를 먼저 보여 준다. 자정 ~ 00:30 교체 버퍼에 보이던 결과 화면을 다음 날 한 번 더 쓰는 것이다.
 *
 * 서버에 '어제 결과' 계약이 따로 없다 — 내가 투표한 판 목록(GET /community/balance-game/participated, 최신 판 먼저)에서
 * 어제 진행된 판을 찾는다. 오늘 판에 이미 투표했으면 목록 맨 앞이 오늘 판이라 앞의 몇 개를 훑는다.
 * 한 번만 보여 주는 기준은 서버 기록 `resultSeen`이다(#685) — 결과를 보면 '봤음'을 남기고, 다른 기기에서도 다시 나오지 않는다.
 */

/** 참여 목록에서 훑을 개수 — 오늘 판 · 어제 판. */
export const YESTERDAY_LOOKUP_SIZE = 2;

/**
 * 어제 결과로 보여 줄 판. 없으면 null — 홈은 지금처럼 바로 오늘 판을 그린다.
 *
 * - 오늘 판이 진행 중일 때만: 교체 버퍼(closed)엔 홈이 이미 방금 끝난 판 결과를 보여 주고, 오늘 판이 없으면
 *   '오늘 판으로 넘어가기'가 갈 곳이 없다.
 * - 어제(yesterdayDate) 진행된 판 중 내가 투표했고 마감된 판. 진행 날짜(gameDate)가 없는 판은 어제인지 알 수 없어 뺀다.
 * - 결과를 아직 안 본 판(`resultSeen === false`)만. 이미 봤거나(자정 ~ 00:30 교체 버퍼 · 끝난 판 상세 · 다른 기기)
 *   서버가 아직 값을 주지 않으면(null) 빼서 바로 오늘 판을 그린다.
 */
export function pickYesterdayResult({
  today,
  participated,
  yesterdayDate,
}: {
  today: BalanceGame | null;
  participated: readonly BalanceGame[];
  /** 한국 날짜로 어제("YYYY-MM-DD"). */
  yesterdayDate: string;
}): BalanceGame | null {
  if (!today || today.closed || !today.started) return null;

  return (
    participated.find(
      (game) =>
        game.contentId !== today.contentId &&
        game.gameDate === yesterdayDate &&
        game.closed &&
        game.myVote !== null &&
        game.resultSeen === false,
    ) ?? null
  );
}

/**
 * 응답을 받은 날(서버 시각, 한국 날짜) 기준 어제 진행된 판인지 — 내 활동 밸런스 게임 목록은 어제 판 결과가 보일 때만
 * '봤음'을 남긴다(#685, 그보다 지난 판은 알림이 이미 지나 남기지 않는다). 홈과 같이 진행 날짜(gameDate)로 가른다.
 *
 * serverTime은 지금 타임존 없는 한국 시각으로 오지만(예: "2026-11-29T22:12:34.800045959"), Z · ±HH:MM이 붙어 와도
 * 같은 순간의 한국 날짜로 바꿔 비교한다(toKstIso — 오프셋이 없을 때만 +09:00을 붙인다).
 */
export function isYesterdayGame(game: BalanceGame): boolean {
  if (!game.gameDate) return false;
  const serverNow = Date.parse(toKstIso(game.serverTime));
  if (Number.isNaN(serverNow)) return false;
  return toKstDateKey(serverNow - 24 * 60 * 60 * 1000) === game.gameDate;
}
