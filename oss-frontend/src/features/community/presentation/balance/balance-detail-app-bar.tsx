"use client";

import { useState } from "react";

import { AppBarShell } from "@/features/community/presentation/app-bar-shell";
import { closeDetail } from "@/features/community/presentation/close-detail";
import { REACTION_PRESS_MOTION } from "@/features/community/presentation/comment-reaction-styles";
import { useIsDemoMode } from "@/features/community/presentation/community-demo-context";
import { useLoginGuard } from "@/features/community/presentation/use-login-guard";
import {
  announceNoticeBell,
  noticeBellToast,
  useShowNoticeBell,
} from "@/features/community/presentation/notice-bell";
import { trackContentAlertToggle } from "@/shared/lib/analytics";
import { cn } from "@/shared/lib/cn";
import { bffFetch, isLoginRequiredResponse } from "@/shared/lib/http/bff-fetch";
import { requestNativeLogin } from "@/shared/lib/native-bridge";
import { useToast } from "@/shared/ui";
import { IconButton } from "@/shared/ui/icon-button";
import { BackArrowIcon, BellIcon, BellOffIcon } from "@/shared/ui/icons";

/**
 * 밸런스 게임 상세 앱바 (클라이언트 leaf).
 *
 * 게시글 상세(PostDetailAppBar)와 **⋮ 메뉴가 없다** — 서비스가 제공하는 콘텐츠라 수정·삭제·
 * 신고·숨기기 대상이 아니다. 남는 것은 알림 종 하나뿐이라 메뉴·확인 알럿·신고 플로우를 통째로
 * 들고 오지 않고 따로 둔다.
 *
 * 좌측 뒤로가기는 게시글 상세와 같은 규격·같은 닫기 경로(closeDetail)다 — 앱은 CLOSE_SUBVIEW,
 * 웹 단독은 브라우저 히스토리. 웹이 그리는 이유는 PostDetailAppBar 참고(#144).
 *
 * 앱 웹뷰 비로그인은 종도 감춰 뒤로가기만 남는다 — 게시글 상세와 같은 정책(#173).
 * 글쓴이 알림이 없는 운영 콘텐츠라 종이 바꾸는 것은 내 댓글의 답글 · 좋아요 알림뿐이다 — 남의 글과 같이
 * 댓글을 단 적이 없으면 종을 감추고, 문구도 남의 글 문구를 쓴다(#527).
 */

export function BalanceDetailAppBar({
  contentId,
  initialNoticeEnabled,
  commented,
}: {
  contentId: number;
  initialNoticeEnabled: boolean;
  /** 이 밸런스 게임에 내가 댓글을 단 적이 있는지 — 이때만 종을 보인다(#527). */
  commented: boolean;
}) {
  const toast = useToast();
  const demo = useIsDemoMode();
  const [alarmOn, setAlarmOn] = useState(initialNoticeEnabled);
  // 저장 중 재탭 방지 — 토글 엔드포인트라 연타하면 서버 상태가 화면과 어긋난 채로 뒤집힌다.
  const [alarmPending, setAlarmPending] = useState(false);
  // 토글할 때마다 1씩 — 종 key로 써서 켜면 흔들림·끄면 움츠림을 처음부터 재생한다. 0이면(마운트) 가만히.
  const [alarmTurn, setAlarmTurn] = useState(0);
  // 서버 값이 바뀌면 다시 맞춘다 — 비로그인으로 열었다가 로그인하면 router.refresh로 실제 설정이
  // 내려오는데(#173), 앱바는 재마운트되지 않아 useState가 비로그인 시점 값을 붙들고 있다.
  const [seededNotice, setSeededNotice] = useState(initialNoticeEnabled);
  if (seededNotice !== initialNoticeEnabled && !alarmPending) {
    setSeededNotice(initialNoticeEnabled);
    setAlarmOn(initialNoticeEnabled);
  }
  const { guest } = useLoginGuard();
  const showBell = useShowNoticeBell({ isOwner: false, commented });

  /**
   * 알림 받기 토글 → 서버 저장(POST /api/community/notice-setting/{contentId}).
   *
   * 종 아이콘은 탭 즉시 뒤집되(반응성), 안내 토스트는 서버가 저장을 확정한 뒤에 띄운다 —
   * 낙관적으로 먼저 띄우면 실패 시 "받아요" 다음에 "실패했습니다"가 겹쳐 상반된 안내가 된다.
   * 게시글 상세의 종과 같은 규칙이다.
   */
  async function toggleAlarm() {
    if (alarmPending) return;

    const previous = alarmOn;
    const next = !previous;
    setAlarmOn(next);
    setAlarmTurn((n) => n + 1);

    // 예시(데모)에선 네트워크 없이 토스트만(저장·롤백 없음).
    if (demo) {
      toast.show(noticeBellToast(next, false), { tone: "info" });
      return;
    }

    setAlarmPending(true);
    try {
      const response = await bffFetch(
        `/api/community/notice-setting/${contentId}`,
        { method: "POST" },
      );

      if (!response.ok) {
        if (await isLoginRequiredResponse(response)) {
          requestNativeLogin("alert");
        }
        throw new Error(`notice request failed: ${response.status}`);
      }

      // 서버가 현재 설정을 뒤집어 결과(enabled)를 돌려주는 토글이라, 다른 화면·기기에서 이미
      // 바뀌어 있었다면 결과가 next와 다를 수 있다 → 응답 값을 진실로 삼는다.
      const body = (await response.json().catch(() => null)) as {
        data?: { enabled?: boolean };
      } | null;
      const enabled =
        typeof body?.data?.enabled === "boolean" ? body.data.enabled : next;

      setAlarmOn(enabled);
      trackContentAlertToggle(
        { type: "balance_game" },
        enabled,
        "balance_detail",
      );
      // 켰으면 앱이 기기 알림을 확인한 뒤 안내를 정한다(#633).
      announceNoticeBell(toast, { enabled, isOwner: false, contentId });
    } catch {
      setAlarmOn(previous);
      toast.show("알림을 설정하지 못했어요", { tone: "error" });
    } finally {
      setAlarmPending(false);
    }
  }

  return (
    <AppBarShell>
      {/* 좌측 뒤로가기 — 게시글 상세 앱바와 같은 규격(40x40, 아이콘 24, 평소 배경 없음).
          누르는 동안만 둥근 옅은 면이 깔린다 — 게시글 상세 앱바와 같은 눌림. */}
      <IconButton data-ga="back" onClick={closeDetail} aria-label="뒤로 가기">
        <BackArrowIcon size={24} />
      </IconButton>

      {/* 우측 정렬 — 게시글 상세 앱바와 같은 규격(40x40, 아이콘 24). ⋮가 없어 종 하나만 놓인다. */}
      {guest || !showBell ? null : (
        <div className="ml-auto flex items-center">
          <button
            type="button"
            onClick={() => void toggleAlarm()}
            aria-label={alarmOn ? "알림 끄기" : "알림 켜기"}
            aria-pressed={alarmOn}
            disabled={alarmPending}
            // 눌림 면은 색 전환 없이 바로 깔린다 — 전환 속성은 이미 눌림 축소(scale)가 쓰고 있어
            // transition-colors를 더하면 둘 중 하나가 덮인다. 게시글 상세의 종과 같다.
            className={cn(
              "inline-flex size-10 items-center justify-center rounded-full text-icon-primary active:bg-surface-container-pressed",
              REACTION_PRESS_MOTION,
            )}
          >
            {/* 켜면 꼭대기를 축으로 땡그랑 흔들리고, 끄면 움츠렸다 돌아온다. */}
            <span
              key={alarmTurn}
              className={cn(
                "inline-flex",
                alarmTurn > 0 &&
                  (alarmOn
                    ? "origin-top motion-safe:animate-bell-ring"
                    : "motion-safe:animate-bell-mute"),
              )}
            >
              {alarmOn ? <BellIcon size={24} /> : <BellOffIcon size={24} />}
            </span>
          </button>
        </div>
      )}
    </AppBarShell>
  );
}
