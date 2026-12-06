"use client";

import { useSyncExternalStore } from "react";

import { AppBarShell } from "@/features/community/presentation/app-bar-shell";
import { closeDetail } from "@/features/community/presentation/close-detail";
import { Button } from "@/shared/ui/button";
import { IconButton } from "@/shared/ui/icon-button";
import { BackArrowIcon } from "@/shared/ui/icons";

const subscribeNoop = () => () => {};
const isClient = () => true;
const isServer = () => false;

/**
 * 알림함 앱바 (클라이언트 leaf) — 뒤로가기 / "알림함" / "모두 읽음".
 *
 * 앱에서는 종 아이콘이 이 화면을 서브뷰로 열어 뒤로가기는 네이티브 팝이고, 웹 단독이면 히스토리를
 * 되돌린다 — 내 커뮤니티 활동 앱바와 같은 경로(closeDetail)다.
 *
 * 디자인: 좌우 16. 바는 공통 셸과 같은 44에 좌우 버튼을 세로 가운데로 둔다 — 앱 비상 뒤로가기가 셸 뒤로가기
 * 자리(안전 영역 아래 2 · 40)에 떠서, 바가 높으면 웹 뒤로가기로 바뀔 때 꺾쇠가 떨어진다(#678. 전엔 위 12 + 바 40).
 *
 * "모두 읽음"은 뒤로가기와 짝을 맞춘 연한 파랑 상자다 — 같은 높이(36) · 같은 틴트 색, 글자 14 Semibold.
 * 안 읽은 알림이 없으면 회색 비활성이다(누를 이유가 없는 버튼을 막는다).
 */
export function InboxAppBar({
  canMarkAllRead,
  onMarkAllRead,
  showBack = true,
}: {
  canMarkAllRead: boolean;
  /** 목록이 없는 분기(비로그인 · 세션 복구 · 에러)는 서버 컴포넌트가 그려 핸들러 없이 비활성으로 둔다. */
  onMarkAllRead?: () => void;
  /**
   * 로딩 스켈레톤은 뒤로가기를 그리지 않는다 — 앱은 그동안 자기 비상용 뒤로가기(좌 8 · 40)를 띄워,
   * 이 버튼까지 있으면 두 개가 겹쳐 그려진다(#452). 웹 단독은 브라우저 뒤로가기가 있다.
   */
  showBack?: boolean;
}) {
  // 서버가 그린 화면은 하이드레이션 전에도 보이지만 버튼은 아직 눌리지 않고, 앱은 그동안(PAGE_READY 전)
  // 비상용 뒤로가기를 띄워 둔다. 이때 이 버튼까지 그리면 위치가 달라 둘이 어긋나 겹쳐 보인다(#644).
  // 하이드레이션이 끝나 눌릴 수 있게 된 뒤에만 그린다.
  const hydrated = useSyncExternalStore(subscribeNoop, isClient, isServer);

  return (
    <AppBarShell className="px-4">
      {/* 좌측 뒤로가기 — 글 상세·검색·글쓰기·앱 비상 뒤로가기와 같은 모양·가로 자리: 바탕 없는 꺾쇠 24, 버튼 40을
          좌 8에(셸 좌 16에서 -8) 두어 꺾쇠가 x 16에 온다. 세로는 셸 가운데(안전 영역 아래 2, '모두 읽음'과 같은 줄).
          누르는 자리만 사방 2씩 넓혀 44. */}
      {showBack && hydrated ? (
        <IconButton
          data-ga="back"
          onClick={closeDetail}
          aria-label="뒤로 가기"
          className="relative -ml-2 before:absolute before:-inset-0.5 before:content-['']"
        >
          <BackArrowIcon size={24} />
        </IconButton>
      ) : null}

      {/* 제목: 바(44) 아래쪽 40 안에서 위 1 여백 + 글자 영역 35 — 글쓰기 제목과 같은 줄. 좌우 버튼 탭을 가리지 않게 pointer-events-none. */}
      <h1 className="pointer-events-none absolute inset-x-0 bottom-0 flex h-10 justify-center pt-px">
        <span className="flex h-[35px] items-center text-title-3 text-header-text">
          알림함
        </span>
      </h1>

      <Button
        variant="tint"
        size="s"
        onClick={onMarkAllRead}
        disabled={!canMarkAllRead || !onMarkAllRead}
        // 보이는 높이 36 그대로, 누르는 자리만 위아래 4씩 넓혀 44.
        className="relative ml-auto h-9 text-body-s font-semibold before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']"
      >
        모두 읽음
      </Button>
    </AppBarShell>
  );
}
