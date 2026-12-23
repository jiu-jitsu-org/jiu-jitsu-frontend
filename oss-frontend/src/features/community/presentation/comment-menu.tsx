"use client";

import { useRef, useState } from "react";

import { useIsDemoMode } from "@/features/community/presentation/community-demo-context";
import {
  COMMENT_REACTION_BUTTON,
  COMMENT_REACTION_ICON,
} from "@/features/community/presentation/comment-reaction-styles";
import { requestCommentRefresh } from "@/features/community/presentation/comment-refresh";
import { track } from "@/shared/lib/analytics";
import { cn } from "@/shared/lib/cn";
import { bffFetch, isLoginRequiredResponse } from "@/shared/lib/http/bff-fetch";
import {
  MenuBox,
  MenuItem,
} from "@/features/community/presentation/menu-box";
import { requestNativeLogin } from "@/shared/lib/native-bridge";
import { useLoginGuard } from "@/features/community/presentation/use-login-guard";
import { useBlockMember } from "@/features/community/presentation/use-block-member";
import { useReportFlow } from "@/features/community/presentation/use-report-flow";
import { closeDetail } from "@/features/community/presentation/close-detail";
import { enqueuePendingToast, useToast } from "@/shared/ui";
import { MoreVerticalIcon } from "@/shared/ui/icons";

/**
 * 댓글 ⋮ 메뉴 (클라이언트 leaf).
 *
 * 항목은 내 댓글 여부(isOwner)로 분기:
 * - 자신의 댓글: 삭제
 * - 타인의 댓글: 차단 / 신고
 *
 * 목록 갱신은 모두 requestCommentRefresh — 댓글 목록이 BFF로 다시 받는다(망 오류에도 문서 전체를 다시 불러오지 않게).
 *
 * 삭제: 확인 없이 바로 BFF DELETE /api/community/comments/{id} → 성공 시 목록 갱신 + "되돌리기" 토스트(#748).
 *   401이면 네이티브 로그인 유도. 데모(예시) 모드는 네트워크 없이 토스트만.
 * 신고: useReportFlow에 위임한다(사유 시트 → POST /reports, 완료 토스트에 [차단] #550) — 게시글 ⋮와 같은 훅이라
 *   진입 지점에 따라 신고 경험이 갈리지 않는다. 성공 시 목록 갱신 → 서버가 isReported로
 *   내려주면 본문이 "신고된 댓글입니다." placeholder로 바뀐다(#48). 댓글은 게시글과 달리 제거하지
 *   않는다 — 자리를 없애면 아래 대댓글이 부모를 잃어 스레드가 끊기기 때문.
 * 차단: useBlockMember(확인 알럿 → BFF POST /api/community/users/{authorId}/block → 응답 blocked가 true면 목록 갱신.
 *   대상이 댓글 1건이 아니라 작성자 회원이라 commentId가 아닌 authorId를 넘긴다 — 그 회원의
 *   게시글은 목록에서 빠지고 댓글은 placeholder로 바뀐다(#53).
 * 작성자 id/댓글 id는 웹이 들고 있다가 API에 직접 넘긴다(브릿지로 보내지 않음).
 *
 * 차단 확인 알럿과 신고 시트는 각 훅이 "네이티브 우선, 없으면 웹"으로 띄운다(useNativeDialog) — 피드 카드 ⋮와
 * 같은 경로다. 무엇을 물어보고 확인 후 무엇을 호출할지는 웹이 그대로 쥔다.
 * 계약 상세: docs/native-dialog-bridge.md
 */
/**
 * 복구 실패가 "가능 시간 만료"(업스트림 400 C0008)인지 판별한다.
 * 커뮤니티 BFF는 업스트림 error.body를 details로 실어 내려주므로 details.code로 가린다.
 */
async function isRestoreExpired(response: Response): Promise<boolean> {
  if (response.status !== 400) return false;
  try {
    const body = (await response.clone().json()) as {
      details?: { code?: string };
    } | null;
    return body?.details?.code === "C0008";
  } catch {
    return false;
  }
}

export function CommentMenu({
  commentId,
  authorId,
  isOwner,
  authorNickname,
  isReply,
  isPostAuthor = false,
}: {
  commentId: number;
  /** 대댓글인가 — 삭제 · 되돌리기 기록(GA, #619)의 is_reply. */
  isReply: boolean;
  /** 댓글 작성자 회원 id — 차단 대상. 차단은 댓글 1건이 아니라 이 회원 전체가 대상이다. */
  authorId: number;
  isOwner: boolean;
  authorNickname: string;
  /** 글쓴이가 단 댓글인가 — 글쓴이를 차단하면 이 글도 볼 수 없어 다시 읽지 않고 닫는다. */
  isPostAuthor?: boolean;
}) {
  const demo = useIsDemoMode();
  const { report, dialog: reportDialog } = useReportFlow();
  const { block: blockMember, dialog: blockDialog } = useBlockMember();
  const [open, setOpen] = useState(false);
  const toast = useToast();
  // 삭제 요청이 한 번만 나가게 막는다(state는 다음 렌더에야 반영된다). 성공한 뒤에도 되돌리기 전까지 deleted로
  // 둔다 — 목록을 다시 받기 전에는 ⋮가 남아 있고, 늦은 두 번째 DELETE는 되돌린 댓글을 다시 지울 수 있다.
  const deleteStateRef = useRef<"idle" | "busy" | "deleted">("idle");
  // 비로그인에게는 메뉴 자체를 감춘다 — 외부 브라우저(#72)도 앱 웹뷰(#173)도 같다.
  // 삭제 · 신고 · 차단 모두 계정이 있어야 성립하는 동작이라, 비로그인에게는 열어줄 항목이 없다.
  const { externalBrowser, guest } = useLoginGuard();

  /**
   * 삭제: 바로 DELETE → 성공 시 목록 갱신 + "되돌리기" 토스트. 되돌릴 수 있어 확인 알럿을 띄우지 않는다(#748).
   *
   * 삭제해도 목록에서 빼지 않고 "삭제한 댓글입니다." 자리 표시로 바뀌며(서버가 isDeleted로 내려줌),
   * 토스트가 떠 있는 동안 되돌리기를 누르면 복구한다(#370). 복구 가능 시간은 업스트림이 쥐고(backend#112),
   * 토스트가 그보다 먼저 사라지므로 화면상으로는 떠 있는 동안만 복구할 수 있다.
   */
  async function handleDelete() {
    // 예시(데모)에선 네트워크 없이 토스트만(목록 갱신/삭제 없음) — 되돌리기도 안내만 띄운다.
    if (demo) {
      toast.show("댓글을 삭제했어요", {
        tone: "success",
        action: {
          label: "되돌리기",
          onAction: () => toast.show("댓글을 복구했어요", { tone: "success" }),
        },
      });
      return;
    }

    if (deleteStateRef.current === "busy") return;
    // 이미 지웠는데 목록 갱신이 늦거나 실패해 옛 줄이 남아 있다 — 요청 없이 같은 안내를 띄우고 목록만 다시 받는다.
    if (deleteStateRef.current === "deleted") {
      showDeleted();
      return;
    }
    deleteStateRef.current = "busy";

    // 망이 끊겨 요청이 던지면 실패 안내로 보낸다(차단과 같이). 응답이 안 오는 연결이 삭제하기를 계속 막지 않게 끊는다.
    const response = await bffFetch(`/api/community/comments/${commentId}`, {
      method: "DELETE",
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);

    if (!response?.ok) {
      deleteStateRef.current = "idle";
      if (await isLoginRequiredResponse(response)) {
        requestNativeLogin("session_expired");
      }
      toast.show("댓글을 삭제하지 못했어요", {
        tone: "error",
        error: { status: response?.status },
      });
      return;
    }

    deleteStateRef.current = "deleted";
    track("comment_delete", { action: "delete", is_reply: isReply });
    showDeleted();
  }

  /** 삭제 완료 안내(되돌리기) + 목록 다시 받기 — 삭제된 댓글이 "삭제한 댓글입니다." 자리 표시로 바뀐다. */
  function showDeleted() {
    toast.show("댓글을 삭제했어요", {
      tone: "success",
      action: { label: "되돌리기", onAction: () => void handleRestore() },
    });
    requestCommentRefresh();
  }

  /**
   * 되돌리기: 삭제 토스트의 "되돌리기" → PUT /restore → 성공 시 목록 갱신.
   *
   * 복구 가능 시간이 지났으면 업스트림 400 C0008을 BFF가 details.code로 실어 내려주므로
   * 그때만 "시간이 지났어요"로 안내하고, 그 밖의 실패는 일반 실패 문구로 묶는다. 이미 복구된
   * 댓글을 다시 눌러도(더블탭) 서버가 성공으로 돌려줘 같은 결과가 된다.
   */
  async function handleRestore() {
    const response = await bffFetch(
      `/api/community/comments/${commentId}/restore`,
      { method: "PUT" },
    ).catch(() => null);

    if (!response) {
      // 응답만 잃고 서버에서는 복구됐을 수 있다 — 삭제하기가 막힌 채 남지 않게 푼다(아래 실패도 같다).
      deleteStateRef.current = "idle";
      toast.show("댓글을 복구하지 못했어요", { tone: "error" });
      return;
    }

    if (!response.ok) {
      const expired = await isRestoreExpired(response);
      // 시간이 지난 것만 삭제된 상태가 분명하다.
      if (!expired) deleteStateRef.current = "idle";
      if (await isLoginRequiredResponse(response)) {
        requestNativeLogin("session_expired");
        toast.show("댓글을 복구하지 못했어요", {
          tone: "error",
          error: { status: response.status },
        });
        return;
      }

      toast.show(
        expired ? "복구할 수 있는 시간이 지났어요" : "댓글을 복구하지 못했어요",
        { tone: "error", error: { status: response.status } },
      );
      return;
    }

    deleteStateRef.current = "idle";
    track("comment_delete", { action: "undo", is_reply: isReply });
    toast.show("댓글을 복구했어요", { tone: "success" });
    // 목록 다시 받기 — 복구된 댓글이 다시 본문으로 돌아온다.
    requestCommentRefresh();
  }

  /** 차단: 확인 알럿 → POST → 성공 시 목록 갱신(useBlockMember). */
  async function handleBlock() {
    const blocked = await blockMember(
      { userId: authorId, nickname: authorNickname },
      "comment_menu",
    );
    if (blocked) afterBlocked();
  }

  /**
   * 차단 뒤 — 목록 다시 받기로 차단된 회원의 댓글은 placeholder로 바뀌고, 받기에 성공하면 목록이 서버 렌더도
   * 돌려 글 전체(아래 다른 글 등)를 맞춘다.
   * 글쓴이를 차단했으면 이 글도 열 수 없어 다시 읽으면 없는 글 안내("삭제된 게시글이에요")가 뜬다 — 지운 것처럼
   * 읽히므로 다시 읽지 않고 차단 완료 문구만 목록에 넘기고 닫는다(닫히는 화면의 토스트는 웹뷰와 함께 사라진다).
   */
  function afterBlocked() {
    if (isPostAuthor) {
      enqueuePendingToast("유저를 차단했어요", { tone: "success" });
      closeDetail();
      return;
    }
    requestCommentRefresh();
  }

  /**
   * 신고: useReportFlow(사유 시트 → POST) → 처리되면 목록을 다시 읽어 placeholder로 전환.
   *
   * 중복 신고(400 U0008)도 훅이 처리 완료로 돌려준다 — 이미 신고한 댓글이라 화면 결과가 같아야 한다.
   */
  async function handleReport() {
    const reported = await report(
      { reportType: "COMMENT", targetId: commentId, from: "comment_menu" },
      {
        // 완료 토스트의 [차단](#550) — 차단되면 목록을 다시 읽어 그 회원 댓글을 자리 표시로 바꾼다.
        blockTarget: { userId: authorId, nickname: authorNickname },
        onBlocked: afterBlocked,
      },
    );
    // 예시(데모)는 네트워크 없이 안내만 하므로 서버 재조회도 하지 않는다.
    if (reported && !demo) requestCommentRefresh();
  }

  const items = isOwner
    ? [{ label: "삭제하기", ga: "menu_delete", onSelect: () => void handleDelete() }]
    : [
        // 탈퇴한 회원(backend#323)은 회원 번호가 없어(0) 차단할 대상이 없다 — 신고만 남긴다.
        ...(authorId > 0
          ? [{ label: "차단하기", ga: "menu_block", onSelect: () => void handleBlock() }]
          : []),
        { label: "신고하기", ga: "menu_report", onSelect: () => void handleReport() },
      ];

  if (externalBrowser || guest) {
    return null;
  }

  return (
    <div className="relative">
      {/* ⋮ 버튼: eclipsis-vertical 16, 아이콘만, 좌우 여백 8(px-2), 높이 28(h-7).
          Active 상태 없음 — Default/Pressed만 (comment-reaction-styles). */}
      <button
        type="button"
        data-ga="comment_menu"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="댓글 메뉴"
        className={cn(COMMENT_REACTION_BUTTON, COMMENT_REACTION_ICON)}
      >
        <MoreVerticalIcon size={16} />
      </button>

      {open ? (
        <MenuBox placement="top-right" onClose={() => setOpen(false)}>
          {items.map((item) => (
            <MenuItem key={item.label} ga={item.ga} onClick={item.onSelect}>
              {item.label}
            </MenuItem>
          ))}
        </MenuBox>
      ) : null}

      {/* 신고 사유 시트·차단 확인 알럿(웹 단독 폴백 전용 — 앱에서는 네이티브가 그린다) */}
      {reportDialog}
      {blockDialog}
    </div>
  );
}
