"use client";

import {
  COMMENT_REACTION_BUTTON,
  COMMENT_REACTION_ICON,
  COMMENT_REACTION_TEXT,
  COMMENT_REACTION_TEXT_ACTIVE,
  REACTION_PRESS_MOTION,
} from "@/features/community/presentation/comment-reaction-styles";
import { useCommentReply } from "@/features/community/presentation/comment-reply-context";
import { COMMENT_INPUT_ELEMENT_ID } from "@/features/community/presentation/comment-input-bar";
import { useLoginGuard } from "@/features/community/presentation/use-login-guard";
import { cn } from "@/shared/lib/cn";
import { CommentIcon } from "@/shared/ui/icons";

/**
 * 댓글 답글 버튼 (클라이언트 leaf).
 *
 * 탭하면 하단 입력 바를 답글 모드로 전환한다(대상 칩 노출 + 포커스).
 * 최상위 댓글과 대댓글 모두에 놓인다(#451). 대댓글에서 누르면 그 대댓글 작성자를 대상으로 칩을 띄우고
 * 입력창 앞에 `@닉네임`을 넣되, 등록은 같은 최상위 스레드 끝에 붙는다(2단 유지).
 * #131에서 대댓글 버튼을 뺐던 이유(칩이 누른 사람이 아니라 부모 작성자를 가리킴)는 대상을 나눠 담아 풀었다.
 * 인라인 입력창 대신 기존 입력 바를 재사용하는 이유: 키보드 대응·멀티라인·전송 로직이 이미
 * 그쪽에 있고, 입력창이 키보드에 가리지 않게 스크롤을 따로 보정할 필요도 없다.
 *
 * 카운트 0이면 "댓글쓰기", 1 이상이면 숫자 — 다른 반응 버튼과 동일 규칙.
 */
export function CommentReplyButton({
  parentId,
  nickname,
  replyCount,
  replied,
  mentionCommentId,
}: {
  /** 서버로 보낼 부모 댓글 id — 대댓글에 놓여도 늘 최상위 댓글 id다. */
  parentId: number;
  /** 탭한 댓글의 작성자 닉네임(대상 표시용). */
  nickname: string;
  replyCount: number;
  replied: boolean;
  /** 누른 대댓글 id — 있으면 `@닉네임`을 넣고 서버에도 보낸다. 대댓글에서만 넣는다(ReplyTarget.mentionCommentId). */
  mentionCommentId?: number;
}) {
  const { startReply } = useCommentReply();
  // 비로그인은 답글 모드를 열지 않는다 — 외부 브라우저는 입력 바가 감춰져 있어 앱 안내(#72),
  // 앱은 로그인 알럿(#173). 버튼은 남긴다 — 액션바 "댓글쓰기"와 같은 진입점이어야 일관된다.
  const { guard } = useLoginGuard();

  function start() {
    startReply({ parentId, nickname, mentionCommentId });
    // 포커스는 입력 바가 대상 변화를 감지해 잡지만, 사용자 제스처 컨텍스트가 살아 있는
    // 이 시점에도 한 번 시도한다 — iOS 웹뷰는 제스처 밖 focus()로 키보드가 안 올라온다.
    document.getElementById(COMMENT_INPUT_ELEMENT_ID)?.focus();
  }

  return (
    <button
      type="button"
      data-ga="comment_reply"
      onClick={guard(start, "reply", "답글은 OSS 앱에서 로그인 후 남길 수 있어요.")}
      // 숫자만 보일 때도 무엇을 하는 버튼인지 먼저 읽히게 한다("답글 쓰기, 답글 13개").
      aria-label={
        replyCount > 0 ? `답글 쓰기, 답글 ${replyCount}개` : "댓글쓰기"
      }
      className={cn(
        COMMENT_REACTION_BUTTON,
        COMMENT_REACTION_ICON,
        REACTION_PRESS_MOTION,
        replied && "text-reaction-bar-active-comment-icon",
      )}
    >
      {/* 눌림만 준다 — 켜고 끄는 버튼이 아니라 아이콘은 가만히 둔다. */}
      <CommentIcon size={16} filled={replied} />
      <span
        className={cn(
          COMMENT_REACTION_TEXT,
          replied && COMMENT_REACTION_TEXT_ACTIVE,
        )}
      >
        {replyCount > 0 ? replyCount : "댓글쓰기"}
      </span>
    </button>
  );
}
