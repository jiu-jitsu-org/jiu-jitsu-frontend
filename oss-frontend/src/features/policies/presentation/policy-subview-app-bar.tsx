"use client";

import { AppBarShell } from "@/features/community/presentation/app-bar-shell";
import { closeDetail } from "@/features/community/presentation/close-detail";
import { NativePageReady } from "@/shared/lib/native-bridge";
import { IconButton } from "@/shared/ui/icon-button";
import { BackArrowIcon } from "@/shared/ui/icons";

/**
 * 정책 문서를 앱 서브뷰(OPEN_SUBVIEW)로 열었을 때 위에 붙이는 뒤로 앱바 — 차단한 회원 앱바와 같은 규격.
 *
 * 주소에 `?view=subview`가 있을 때만 그린다 — 지금은 안드로이드가 글쓰기 안내문의 "커뮤니티 운영정책"을
 * 서브뷰로 쌓은 경우. iOS는 같은 링크를 닫기 덮개로 열며 표시를 빼서(iOS #580), 설정 약관 메뉴는 처음부터
 * 표시 없이 열어 이 앱바를 그리지 않는다.
 * 뒤로가기는 closeDetail(앱이면 네이티브 팝, 웹 단독이면 히스토리 되돌리기)이다.
 */
export function PolicySubviewAppBar({ title }: { title: string }) {
  return (
    <>
      <NativePageReady />
      <AppBarShell className="bg-white">
        <IconButton data-ga="back" onClick={closeDetail} aria-label="뒤로 가기">
          <BackArrowIcon size={24} />
        </IconButton>

        {/* 제목: Body M · semibold, 바(44) 기준 가운데. 뒤로가기 탭을 가리지 않게 pointer-events-none. */}
        <h1 className="pointer-events-none absolute inset-x-0 bottom-0 flex h-11 items-center justify-center text-body-m font-semibold text-header-text">
          {title}
        </h1>
      </AppBarShell>
    </>
  );
}
