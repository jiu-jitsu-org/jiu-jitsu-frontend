"use client";

import { useRef, useState } from "react";

import type { AccountSuspension } from "@/features/community/domain/account-suspension";
import {
  readAccountSuspensionOf,
  showAccountSuspended,
} from "@/features/community/presentation/account-suspension-notice";
import { useIsDemoMode } from "@/features/community/presentation/community-demo-context";
import { bffFetch, isLoginRequiredResponse } from "@/shared/lib/http/bff-fetch";
import {
  COMMENT_REACTION_BUTTON,
  COMMENT_REACTION_ICON,
  COMMENT_REACTION_TEXT,
  COMMENT_REACTION_TEXT_ACTIVE,
  REACTION_POP_MOTION,
  REACTION_PRESS_MOTION,
} from "@/features/community/presentation/comment-reaction-styles";
import { usePopOnActivate } from "@/features/community/presentation/use-pop-on-activate";
import { trackContentLike } from "@/features/community/presentation/reaction-analytics";
import { useLoginGuard } from "@/features/community/presentation/use-login-guard";
import { currentScreenName, type ScreenName } from "@/shared/lib/analytics";
import { cn } from "@/shared/lib/cn";
import { requestNativeLogin } from "@/shared/lib/native-bridge";
import { useToast } from "@/shared/ui";
import { HeartIcon } from "@/shared/ui/icons";

/**
 * 댓글 좋아요 버튼 (클라이언트 leaf).
 *
 * 게시글 좋아요(usePostActions)와 동일 철학의 낙관적 토글: 즉시 fill/카운트를 바꾸고,
 * BFF POST /api/community/comments/{id}/likes 결과로 보정한다(실패 시 롤백 + 실패 안내). 401은 네이티브 로그인 유도.
 * 데모(예시) 모드는 네트워크 없이 낙관적 토글만 한다.
 *
 * 시각은 comment-item의 CommentReaction(좋아요)과 동일하게 유지 — 동작만 추가한다.
 */
export function CommentLikeButton({
  commentId,
  initialLiked,
  initialLikeCount,
}: {
  commentId: number;
  initialLiked: boolean;
  initialLikeCount: number;
}) {
  const demo = useIsDemoMode();
  // 비로그인은 토글 전에 가로챈다 — 외부 브라우저는 앱 안내(#72), 앱은 로그인 알럿(#173).
  const { guard } = useLoginGuard();
  const [liked, setLiked] = useState(initialLiked);
  const [count, setCount] = useState(initialLikeCount);
  const [pending, setPending] = useState(false);
  const toast = useToast();
  const pop = usePopOnActivate(liked);

  // 서버 렌더 값이 바뀌면 다시 맞춘다 — 로그인 후 router.refresh로 viewer 상태가 새로 내려오는데(#173)
  // 댓글 행은 재마운트되지 않아 useState가 비로그인 시점 값을 붙들고 있다. 진행 중 토글은 건드리지 않는다.
  const [seed, setSeed] = useState({ initialLiked, initialLikeCount });
  if (
    !pending &&
    (seed.initialLiked !== initialLiked ||
      seed.initialLikeCount !== initialLikeCount)
  ) {
    setSeed({ initialLiked, initialLikeCount });
    setLiked(initialLiked);
    setCount(initialLikeCount);
  }

  // 연타 대응(게시글 좋아요와 같은 방식) — 탭마다 화면은 바로 뒤집고 요청은 한 번에 하나씩만 보낸다.
  // 응답이 왔을 때 화면(마지막 탭)과 서버가 다르면 한 번 더 보내 맞춘다.
  const desiredRef = useRef(initialLiked);
  const inFlightRef = useRef(false);
  // 기록(GA, #580)의 from — 마지막으로 누른 순간의 화면.
  const fromRef = useRef<ScreenName | undefined>(undefined);

  function toggle() {
    const next = !liked;
    desiredRef.current = next;
    fromRef.current = currentScreenName();

    // 낙관적 반영 — 진행 중인 요청이 있어도 탭은 버리지 않는다.
    setLiked(next);
    setCount((c) => Math.max(0, c + (next ? 1 : -1)));

    if (demo) return;
    if (inFlightRef.current) return;
    void sync(liked, count);
  }

  /** 서버 상태를 화면의 마지막 상태로 맞춘다. 실패하면 마지막으로 확인된 서버 상태로 되돌리고 알린다. */
  async function sync(startLiked: boolean, startCount: number) {
    inFlightRef.current = true;
    setPending(true);
    let serverLiked = startLiked;
    let serverCount = startCount;
    let loginRequested = false;
    let suspension: AccountSuspension | null = null;

    try {
      while (desiredRef.current !== serverLiked) {
        const response = await bffFetch(
          `/api/community/comments/${commentId}/likes`,
          { method: "POST", signal: AbortSignal.timeout(15_000) },
        );

        if (!response.ok) {
          if (await isLoginRequiredResponse(response)) {
            loginRequested = true;
            requestNativeLogin("like");
          }
          // 정지된 계정(403 U0017)이면 일반 실패 대신 언제까지 막혔는지 알린다.
          suspension = await readAccountSuspensionOf(response);
          throw new Error(`comment like failed: ${response.status}`);
        }

        // 서버 권위값으로 보정한다(data.liked + data.likeCount).
        const data = (
          (await response.json().catch(() => null)) as {
            data?: { liked?: boolean; likeCount?: number };
          } | null
        )?.data;
        const before = serverLiked;
        serverLiked =
          typeof data?.liked === "boolean" ? data.liked : !serverLiked;
        // 카운트는 서버가 토글 직후 값을 내려주므로 그대로 확정한다 — 로컬 ±1은 요청 사이에 끼어든 다른
        // 사용자의 좋아요를 놓친다. 응답에 카운트가 없는 구버전 폴백만 직전 서버 값에서 다시 센다.
        serverCount =
          typeof data?.likeCount === "number"
            ? Math.max(0, data.likeCount)
            : Math.max(
                0,
                serverCount + (serverLiked ? 1 : 0) - (before ? 1 : 0),
              );
        // 성공한 토글마다 남긴다(GA, #580) — 화면이 낡아 결과가 누르기 전과 같아도 서버에선 바뀌었다.
        trackContentLike("comment", commentId, serverLiked, fromRef.current);

        // 토글했는데 서버 상태가 그대로면 더 보내도 수렴하지 않는다 — 서버 값을 정답으로 삼는다.
        if (serverLiked === before) desiredRef.current = serverLiked;
      }
      setLiked(serverLiked);
      setCount(serverCount);
    } catch {
      // 실패(망 끊김 포함) — 마지막으로 확인된 서버 상태로 되돌리고 알린다. 401은 로그인 안내가 대신한다.
      desiredRef.current = serverLiked;
      setLiked(serverLiked);
      setCount(serverCount);
      if (suspension) {
        showAccountSuspended(toast, suspension, "like");
      } else if (!loginRequested) {
        toast.show("좋아요를 반영하지 못했어요", { tone: "error" });
      }
    } finally {
      inFlightRef.current = false;
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      aria-label={`좋아요 ${count}개`}
      aria-pressed={liked}
      // guard는 누른 순간에 부른다 — 렌더 중에 넘기면 toggle이 쥔 ref를 렌더에서 읽는 것으로 본다(react-hooks/refs).
      onClick={() =>
        guard(
          toggle,
          "like",
          "좋아요는 OSS 앱에서 로그인 후 누를 수 있어요.",
        )()
      }
      // 내가 누른 상태: 채워진 하트 + active 색 / 아니면: 빈 하트 + default 색.
      // Pressed는 두 경우 모두 pressed 색이 덮는다(comment-reaction-styles).
      className={cn(
        COMMENT_REACTION_BUTTON,
        REACTION_PRESS_MOTION,
        liked ? "text-reaction-bar-active-like-icon" : COMMENT_REACTION_ICON,
      )}
    >
      <span className={cn("inline-flex", pop && REACTION_POP_MOTION)}>
        <HeartIcon size={16} filled={liked} />
      </span>
      <span
        className={cn(
          COMMENT_REACTION_TEXT,
          liked && COMMENT_REACTION_TEXT_ACTIVE,
        )}
      >
        {count > 0 ? count : "좋아요"}
      </span>
    </button>
  );
}
