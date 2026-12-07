"use client";

import { useRouter } from "next/navigation";

import { entryPath, type ScreenFrom } from "@/shared/lib/analytics";
import { useAuth } from "@/features/auth/presentation/auth-provider";
import {
  isNativeBridgeAvailable,
  openNativeSubview,
} from "@/shared/lib/native-bridge";
import { useOpenInAppPrompt } from "@/shared/ui";

/** 외부 브라우저 비로그인 안내 — 좋아요("좋아요는 OSS 앱에서 로그인 후 누를 수 있어요.")와 같은 틀. */
const WRITE_LOGIN_MESSAGE = "글쓰기는 OSS 앱에서 로그인 후 할 수 있어요.";

/** 게시글 작성 웹 경로. */
const POST_WRITE_PATH = "/community/write";

/**
 * 게시글 작성 열기 핸들러.
 *
 * 상세(useOpenPostDetail)와 동일 철학 — 플랫폼 분기를 한 곳에 모은다.
 * - 네이티브 웹뷰: OPEN_SUBVIEW로 작성 화면을 풀스크린 웹뷰로 push(헤더/탭바를 덮음).
 *   동일 origin 절대경로로 전달 → 새 웹뷰가 세션 쿠키 공유.
 * - 웹 단독: 같은 웹뷰 내 라우터 이동.
 *
 * 진입은 로그인 상태에서만 허용한다(requireAuth). 비로그인이면 화면을 이동하지 않고
 * 네이티브에 AUTH_LOGIN_PROMPT('로그인 요청' 안내 알럿)만 띄운다. 로그인 성공 시
 * 보관된 열기 행위가 자동 복귀돼 작성 화면으로 진입한다. 네이티브가 없는 외부 브라우저는
 * 글쓰기 문구를 실은 '앱에서 계속하기' 창을 띄운다(requireAuth가 띄우는 기본 문구 대신).
 *
 * 닫기(등록/취소)는 작성 화면의 closeScreen이 CLOSE_SUBVIEW로 pop해 짝을 맞춘다.
 *
 * competitionId를 넘기면 '대회' 카테고리와 그 대회를 미리 골라 연다(`?competitionId=`, 대회 이야기의 "첫 글 남기기", #433).
 * categoryId · topic · title은 카테고리 · 써 볼 주제 · 제목을 미리 채운다(`?categoryId=&topic=&title=`, #588 —
 * 홈 카테고리 탭의 쓰기 버튼 · '이 주제로 쓰기' · 검색 0건의 '이 주제로 글쓰기'). 글쓰기 라우트가 parsePostWritePrefill로 좁힌다.
 *
 * from: 들어온 길(GA, #576 — `entryPath`). 주지 않으면 지금 화면 이름을 쓴다.
 *
 * 목록 갱신 표시는 여기서 남기지 않는다 — 등록에 성공한 시점에 작성 화면이 글 id와 함께 남긴다
 * (markPostCreated). 취소로 닫으면 아무것도 남지 않아 목록이 헛되이 재조회하지 않는다.
 */
export function useOpenPostWrite({
  competitionId,
  categoryId,
  topic,
  title,
  from,
}: {
  competitionId?: number;
  categoryId?: number;
  topic?: string;
  title?: string;
  from?: ScreenFrom;
} = {}) {
  const router = useRouter();
  const { status, requireAuth } = useAuth();
  const openInApp = useOpenInAppPrompt();
  const basePath = postWritePath({ competitionId, categoryId, topic, title });

  return () => {
    if (status !== "authenticated" && !isNativeBridgeAvailable()) {
      openInApp.prompt({ message: WRITE_LOGIN_MESSAGE, reason: "write" });
      return;
    }
    requireAuth(
      () => {
        const path = entryPath(basePath, from);
        if (isNativeBridgeAvailable()) {
          openNativeSubview(`${window.location.origin}${path}`);
          return;
        }

        router.push(path);
      },
      { reason: "write" },
    );
  };
}

/** 미리 채울 값을 붙인 글쓰기 경로. 빈 값은 싣지 않는다 — 아무것도 없으면 지금처럼 `/community/write`. */
function postWritePath(prefill: {
  competitionId?: number;
  categoryId?: number;
  topic?: string;
  title?: string;
}): string {
  const query = new URLSearchParams();
  if (prefill.competitionId !== undefined) {
    query.set("competitionId", String(prefill.competitionId));
  }
  if (prefill.categoryId !== undefined) {
    query.set("categoryId", String(prefill.categoryId));
  }
  if (prefill.topic?.trim()) query.set("topic", prefill.topic.trim());
  if (prefill.title?.trim()) query.set("title", prefill.title.trim());
  const search = query.toString();
  return search ? `${POST_WRITE_PATH}?${search}` : POST_WRITE_PATH;
}
