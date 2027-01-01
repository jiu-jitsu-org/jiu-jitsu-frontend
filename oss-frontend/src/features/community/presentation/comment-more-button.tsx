"use client";

import { useEffect } from "react";

import {
  CONNECTION_LOST_MESSAGE,
  useOnline,
  useRetryWhenOnline,
} from "@/features/community/presentation/connection-lost";
import { trackErrorShown } from "@/shared/lib/analytics";
import { cn } from "@/shared/lib/cn";

/**
 * 「댓글 더보기」 · 「대댓글 더보기」 글자 버튼 — 두 목록이 같은 모양 · 같은 동작을 쓴다.
 *
 * Body S(댓글 본문과 같은 14) · comment-replies-text · 높이 19 · 눌림 투명도. 누르는 영역만 위아래로
 * 보이지 않게 넓혀 44를 만든다(보이는 크기 · 간격은 그대로).
 * 불러오는 동안은 자리를 유지한 채 문구만 바뀐다.
 *
 * 실패하면 홈 목록의 더 불러오기 실패와 같이 안내 문구를 앞에 두고 버튼은 "다시 시도"가 된다.
 * 망이 끊겨 있으면 연결 문구로 바꾸고, 연결이 돌아오면 한 번 저절로 다시 불러온다(#543).
 * 붙을 때 오류 기록(`error_shown`, #583)을 한 번 남긴다.
 */
export function CommentMoreButton({
  label,
  status,
  failedMessage,
  onLoad,
  className,
}: {
  label: string;
  status: "idle" | "loading" | "failed";
  /** 실패 안내 — 예: "댓글을 더 불러오지 못했어요". */
  failedMessage: string;
  onLoad: () => void;
  /** 들여쓰기(글자를 본문 왼쪽에 맞춘다). */
  className?: string;
}) {
  return (
    // data-nosnippet: 검색 로봇은 /api/를 못 읽어 실패 안내를 보게 된다 — 검색 결과 설명에 쓰이지 않게(#750).
    <div
      data-nosnippet=""
      className={cn(
        "flex flex-wrap items-center gap-x-2 self-start",
        className,
      )}
    >
      {status === "failed" ? (
        <FailedNotice message={failedMessage} onRetry={onLoad} />
      ) : null}
      <button
        type="button"
        onClick={onLoad}
        disabled={status === "loading"}
        className="relative flex h-[19px] items-center text-body-s text-comment-replies-text before:absolute before:inset-x-0 before:-inset-y-[12.5px] before:content-[''] motion-safe:transition-opacity motion-safe:duration-150 active:opacity-60"
      >
        {status === "loading"
          ? "불러오는 중"
          : status === "failed"
            ? "다시 시도"
            : label}
      </button>
    </div>
  );
}

function FailedNotice({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const online = useOnline();
  useRetryWhenOnline(onRetry);
  useEffect(() => {
    trackErrorShown();
  }, []);

  return (
    <p className="text-body-s text-feed-card-body-text">
      {online ? message : CONNECTION_LOST_MESSAGE}
    </p>
  );
}
