"use client";

import { useAuth } from "@/features/auth/presentation/auth-provider";
import { EmptyState } from "@/shared/ui/empty-state";
import { BellIcon } from "@/shared/ui/icons";

/**
 * 알림함 빈 화면 — 종 그림 + 제목 + 설명 두 줄. 모양은 공용 EmptyState(검색 0건 · 댓글 없음과 같은 규격)다.
 *
 * 세로 자리는 다른 서브뷰 빈 화면과 같은 규칙(layout page — 제목이 화면 35% 자리).
 * 종 그림: 디자인 그대로 64 옅은 파랑 상자(surface-primary-subtle, 알림 줄의 댓글 아이콘 상자와 같은 색) 안에 종 32.
 * 다른 빈 화면 그림(댓글 손 40)과 크기를 억지로 맞추지 않는다 — 글자 · 간격 · 세로 자리만 공용 규칙을 따른다.
 */
export function InboxEmptyState() {
  return (
    <EmptyState
      layout="page"
      illustration={
        <span className="inline-flex size-16 items-center justify-center rounded-20 bg-surface-primary-subtle text-interactive-primary">
          <BellIcon size={32} />
        </span>
      }
      title="아직 받은 알림이 없어요"
      description={
        <>
          새로운 댓글이나 대댓글이 달리면
          <br />
          여기에서 알려드릴게요
        </>
      }
    />
  );
}

/**
 * 비로그인 알림함 — 안내 한 줄 + '로그인'. 누를 것이 없으면 뒤로가기 말고는 할 일이 없는 막다른 화면이다.
 *
 * 로그인은 다른 곳과 같은 길(promptLogin)이다 — 앱은 로그인 안내 알럿, 외부 브라우저는 '앱에서 계속하기' 창.
 * 로그인하면 화면을 서버에서 다시 그린다(inbox-screen의 RefreshOnLogin).
 */
export function InboxGuestState() {
  const { promptLogin } = useAuth();

  return (
    <EmptyState
      title="로그인 후 이용할 수 있어요"
      action={{
        label: "로그인",
        onClick: () => promptLogin({ reason: "alert" }),
      }}
      layout="page"
    />
  );
}
