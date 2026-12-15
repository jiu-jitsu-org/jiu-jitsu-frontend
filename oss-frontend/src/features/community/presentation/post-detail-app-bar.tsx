"use client";

import { useState } from "react";

import { useIsDemoMode } from "@/features/community/presentation/community-demo-context";
import {
  contentIdOf,
  track,
  trackContentAlertToggle,
} from "@/shared/lib/analytics";
import { bffFetch, isLoginRequiredResponse } from "@/shared/lib/http/bff-fetch";
import { MenuBox, MenuItem } from "@/features/community/presentation/menu-box";
import { requestNativeLogin } from "@/shared/lib/native-bridge";
import { enqueuePendingToast, useToast } from "@/shared/ui";
import { AppBarShell } from "@/features/community/presentation/app-bar-shell";
import { closeDetail } from "@/features/community/presentation/close-detail";
import {
  HIDE_TOAST,
  POST_HIDDEN_ACTION,
  toggleHidePost,
} from "@/features/community/presentation/hide-post";
import { trackContentHide } from "@/features/community/presentation/reaction-analytics";
import { useNativeDialog } from "@/features/community/presentation/use-native-dialog";
import { POST_EDIT_FROM_DETAIL } from "@/features/community/presentation/post-edit-return";
import { useOpenPostEdit } from "@/features/community/presentation/use-open-post-edit";
import { useLoginGuard } from "@/features/community/presentation/use-login-guard";
import {
  announceNoticeBell,
  noticeBellToast,
  useShowNoticeBell,
} from "@/features/community/presentation/notice-bell";
import {
  type BlockTarget,
  MEMBER_BLOCK_ACTION,
} from "@/features/community/presentation/use-block-member";
import {
  BLOCK_ACTION_LABEL,
  useReportFlow,
} from "@/features/community/presentation/use-report-flow";
import { REACTION_PRESS_MOTION } from "@/features/community/presentation/comment-reaction-styles";
import { cn } from "@/shared/lib/cn";
import { IconButton } from "@/shared/ui/icon-button";
import {
  BackArrowIcon,
  BellIcon,
  BellOffIcon,
  MoreVerticalIcon,
} from "@/shared/ui/icons";

/**
 * 상세 화면 상단 앱바 (클라이언트 leaf).
 *
 * 높이 44 고정, 하단 디바이더 없음, 배경 True White.
 * 좌측: 뒤로가기. 우측: 알림종 + ⋮ 메뉴를 간격 0으로 붙여 우측 정렬(우 8).
 * 제목은 현재 비워둔다(추후 노출 시 가운데 영역에 추가).
 *
 * 뒤로가기를 웹이 그리는 이유(#144): 네이티브가 웹 헤더 위에 버튼을 얹으면 웹은 그 자리를 비워두는
 * 픽셀 결합이 되어 한쪽이 바뀌면 어긋나는데 컴파일러도 테스트도 못 잡는다. 헤더 소유권은 웹,
 * 웹이 못 뜨는 상태의 탈출구는 네이티브 오버레이로 경계를 나눈다.
 *
 * 앱 웹뷰 비로그인은 뒤로가기만 둔다(#173) — 알림 설정·수정·삭제·신고·숨기기 모두 계정이 있어야
 * 성립해, 누르게 한 뒤 막는 것보다 진입점이 없는 편이 낫다. 외부 브라우저는 앱바 대신 배너다(#72).
 *
 * ⋮ 메뉴는 게시글 소유자 여부(isOwner)에 따라 수정/삭제 vs 신고를 노출하므로 웹이 소유한다
 * (네이티브가 그리면 소유자 컨텍스트를 브릿지로 왕복해야 함).
 *
 * 삭제 확인 알럿은 useNativeDialog가 "네이티브 우선, 없으면 웹"으로 띄운다 — 피드 카드 ⋮와 같은
 * 경로다. 무엇을 물어보고 확인 후 무엇을 호출할지는 여기(웹)가 그대로 쥔다.
 * 계약 상세: docs/native-dialog-bridge.md
 */
export function PostDetailAppBar({
  postId,
  isOwner,
  author,
  initialNoticeEnabled,
  commented,
  commentCount,
}: {
  postId: number;
  isOwner: boolean;
  /** 댓글 수 — 글 삭제 기록(GA, #619)의 has_comments. */
  commentCount: number;
  /** 이 글에 내가 댓글을 단 적이 있는지(viewer.commented) — 남의 글은 이때만 종을 보인다(#527). */
  commented: boolean;
  /** 글 작성자 — 신고 뒤 목록 토스트의 [차단] 대상(#550). id를 모르면 0이고 [차단]을 붙이지 않는다. */
  author: BlockTarget;
  initialNoticeEnabled: boolean;
}) {
  const toast = useToast();
  const demo = useIsDemoMode();
  const { confirm, dialog } = useNativeDialog();
  const { report, dialog: reportDialog } = useReportFlow();
  // 상세에서 연 수정은 성공 후 이 상세로 돌아온다(#157) — 새 상세를 쌓지 않는다.
  const openPostEdit = useOpenPostEdit(POST_EDIT_FROM_DETAIL);
  const [menuOpen, setMenuOpen] = useState(false);
  // 알림 받기 on/off. 초기값은 게시글의 noticeEnabled, 탭하면 서버에 저장한다(#46).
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
  // 남의 글에서 댓글을 단 적이 없으면 받을 알림이 없어 종을 감춘다(#527).
  const showBell = useShowNoticeBell({ isOwner, commented });

  /**
   * 알림 받기 토글 → 서버 저장(POST /api/community/notice-setting/{contentId}).
   *
   * 종 아이콘은 탭 즉시 뒤집되(반응성), 안내 토스트는 서버가 저장을 확정한 뒤에 띄운다 —
   * 낙관적으로 먼저 띄우면 실패 시 "받아요" 다음에 "실패했습니다"가 겹쳐 상반된 안내가 된다.
   * 실패하면 아이콘을 원래 상태로 되돌린다(재진입 시 서버 값과 어긋나지 않도록).
   */
  async function toggleAlarm() {
    if (alarmPending) return;

    const previous = alarmOn;
    const next = !previous;
    setAlarmOn(next);
    setAlarmTurn((n) => n + 1);

    // 예시(데모)에선 네트워크 없이 토스트만(저장·롤백 없음).
    if (demo) {
      toast.show(noticeBellToast(next, isOwner), { tone: "info" });
      return;
    }

    setAlarmPending(true);
    try {
      const response = await bffFetch(
        `/api/community/notice-setting/${postId}`,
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
      trackContentAlertToggle({ type: "post" }, enabled, "post_detail");
      // 켰으면 앱이 기기 알림을 확인한 뒤 안내를 정한다(#633).
      announceNoticeBell(toast, { enabled, isOwner, contentId: postId });
    } catch {
      setAlarmOn(previous);
      toast.show("알림을 설정하지 못했어요", { tone: "error" });
    } finally {
      setAlarmPending(false);
    }
  }

  /** 삭제: 확인 알럿 → DELETE → 성공 시 완료 문구를 목록에 넘기고 상세를 닫는다. */
  async function handleDelete() {
    const confirmed = await confirm({
      title: "게시글 삭제",
      message: "삭제한 게시글은 복구할 수 없어요.",
      confirmText: "삭제",
      destructive: true,
    });
    if (!confirmed) return;

    // 예시(데모)에선 네트워크 없이 토스트만(실제 삭제/화면 닫기 없음).
    if (demo) {
      toast.show("게시글을 삭제했어요", { tone: "success" });
      return;
    }

    // 망이 끊겨 요청이 던지면 실패 안내로 보낸다(차단과 같이).
    const response = await bffFetch(`/api/community/posts/${postId}`, {
      method: "DELETE",
    }).catch(() => null);

    if (!response?.ok) {
      if (await isLoginRequiredResponse(response)) {
        requestNativeLogin("session_expired");
      }
      toast.show("게시글을 삭제하지 못했어요", {
        tone: "error",
        error: { status: response?.status },
      });
      return;
    }

    // 지운 글은 서버에 흔적이 남지 않아 여기서 남긴다(GA, #619). 화면을 닫기 전에.
    track("post_delete", {
      content_id: contentIdOf("post", postId),
      from: "post_menu",
      has_comments: commentCount > 0,
    });
    // 닫히는 화면에 띄우면 토스트도 웹뷰와 함께 사라진다 → 문구만 넘기고 목록이 띄운다.
    enqueuePendingToast("게시글을 삭제했어요", { tone: "success" });
    // 카드 제거는 복귀 시 단건 재조회(404)가 처리한다(#73).
    closeDetail();
  }

  /**
   * 신고: 확인 알럿 → 사유 시트 → POST(useReportFlow) → 처리되면 상세를 닫는다.
   *
   * 신고자 본인 화면에서는 그 콘텐츠가 즉시 사라져야 하는데(#48), 상세는 글 하나가 화면 전부라
   * 숨길 대상이 없다 → 삭제와 같이 화면을 닫는 것이 곧 비노출이다.
   *
   * 목록에서 카드가 사라지는 것은 여기서 신호를 보내지 않는다 — 상세 복귀 시 해당 게시글을
   * 단건 재조회해 비노출이면 걷어내는 경로(#73)가 담당한다. 서버 응답에서 신고한 글이 빠지는 것
   * 자체는 백엔드 몫이다(목록 페이징이 깨지므로 클라이언트에서 필터링하지 않는다).
   */
  /**
   * 숨기기: 확인 알럿 없이 즉시 처리하고 화면을 닫는다 — 목록 카드와 같은 정책(#51).
   *
   * 카드 제거와 되돌리기는 목록이 맡는다. 이 화면은 곧 닫히므로 여기 띄운 토스트는 사용자가 볼 수
   * 없고, 복원에 필요한 게시글 데이터 · 위치도 목록만 알고 있다. 그래서 "이 글을 숨겼다"는 사실만
   * 액션 서술자로 남긴다(함수는 웹뷰를 건너갈 수 없다).
   */
  async function handleHide() {
    // 예시(데모)에선 네트워크 없이 안내만(화면도 닫지 않는다).
    if (demo) {
      toast.show(HIDE_TOAST.done, { tone: "success" });
      return;
    }

    const hidden = await toggleHidePost(postId);
    if (hidden === null) {
      toast.show(HIDE_TOAST.failed, { tone: "error" });
      return;
    }
    // 이미 숨긴 글(저장 목록 · 링크로 연 경우)이라 풀렸다 — 화면은 그대로 두고 결과만 알린다(#530).
    if (!hidden) {
      trackContentHide(postId, "undo", "post_menu");
      toast.show(HIDE_TOAST.unhidden, { tone: "info" });
      return;
    }

    trackContentHide(postId, "hide", "post_menu");
    // 이 [되돌리기]와 아래 신고 뒤 [차단]은 목록(community-feed-list)이 from=post_menu로 기록한다(GA, #580).
    enqueuePendingToast(HIDE_TOAST.done, {
      tone: "success",
      action: {
        label: HIDE_TOAST.undoLabel,
        type: POST_HIDDEN_ACTION,
        postId,
      },
    });
    closeDetail();
  }

  async function handleReport() {
    await report(
      { reportType: "BOARD", targetId: postId, from: "post_menu" },
      {
        blockTarget: author,
        onReported: (message, blockTarget) => {
          // 예시(데모)에선 화면을 닫지 않으므로 이 화면에서 바로 띄운다.
          if (demo) {
            toast.show(message, { tone: "success" });
            return;
          }

          // 닫히는 화면에 띄우면 토스트도 함께 사라진다 → 문구만 넘기고 목록이 띄운다.
          // 작성자를 알면 목록 토스트에 [차단]을 붙이도록 액션을 함께 남긴다(#550).
          enqueuePendingToast(message, {
            tone: "success",
            action: blockTarget
              ? {
                  label: BLOCK_ACTION_LABEL,
                  type: MEMBER_BLOCK_ACTION,
                  userId: blockTarget.userId,
                  name: blockTarget.nickname,
                }
              : undefined,
          });
          closeDetail();
        },
      },
    );
  }

  return (
    <AppBarShell>
      {/* 좌측 뒤로가기 — 우측 종·⋮와 같은 규격(40x40, 아이콘 24, 평소 배경 없음). 좌 8·세로 중앙은 셸이 담당.
          누르는 동안만 아이콘 뒤에 둥근 옅은 면이 깔려 눌렸다는 걸 알린다 — 앱바 아이콘 버튼 공통. */}
      <IconButton data-ga="back" onClick={closeDetail} aria-label="뒤로 가기">
        <BackArrowIcon size={24} />
      </IconButton>

      {/* 우측 그룹: 알림종 + ⋮ 를 간격 0으로 붙여 우측 정렬. 비로그인은 통째로 없다. */}
      {guest ? null : (
        <div className="ml-auto flex items-center">
          {/* 알림종: 남의 글에서 댓글을 단 적이 없으면 없다(#527) — ⋮만 남아 같은 자리(우측 끝)에 선다. */}
          {showBell ? (
            <button
              type="button"
              onClick={() => void toggleAlarm()}
              aria-label={alarmOn ? "알림 끄기" : "알림 켜기"}
              aria-pressed={alarmOn}
              disabled={alarmPending}
              // 눌림 면은 색 전환 없이 바로 깔린다 — 전환 속성은 이미 눌림 축소(scale)가 쓰고 있어
              // transition-colors를 더하면 둘 중 하나가 덮인다.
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
          ) : null}

          <div className="relative">
            <IconButton
              data-ga="post_menu"
              onClick={() => setMenuOpen((value) => !value)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="게시물 메뉴 열기"
            >
              <MoreVerticalIcon size={24} />
            </IconButton>

            {menuOpen ? (
              <MenuBox
                placement="bottom-right"
                onClose={() => setMenuOpen(false)}
              >
                {/* 자신 게시글: 삭제/수정 · 타인 게시글: 신고/숨기기 */}
                {isOwner ? (
                  <>
                    <MenuItem ga="menu_delete" onClick={() => void handleDelete()}>
                      삭제하기
                    </MenuItem>
                    <MenuItem ga="menu_edit" onClick={() => openPostEdit(postId)}>
                      수정하기
                    </MenuItem>
                  </>
                ) : (
                  <>
                    <MenuItem ga="menu_report" onClick={() => void handleReport()}>
                      신고하기
                    </MenuItem>
                    <MenuItem onClick={() => void handleHide()}>
                      숨기기
                    </MenuItem>
                  </>
                )}
              </MenuBox>
            ) : null}
          </div>
        </div>
      )}

      {/* 게시글 삭제 확인 알럿(웹 단독 폴백 전용 — 앱에서는 네이티브가 그린다) */}
      {dialog}

      {/* 신고 알럿·사유 시트(웹 단독 폴백 전용 — 앱에서는 네이티브가 그린다) */}
      {reportDialog}
    </AppBarShell>
  );
}
