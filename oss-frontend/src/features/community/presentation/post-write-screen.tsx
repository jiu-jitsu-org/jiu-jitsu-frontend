"use client";

import { useRouter } from "next/navigation";
import {
  type AnimationEvent,
  type ClipboardEvent,
  type KeyboardEvent,
  type MouseEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { flushSync } from "react-dom";

import {
  contentIdOf,
  currentScreenFrom,
  entryPath,
  setNextScreenFrom,
  track,
  type ScreenFrom,
} from "@/shared/lib/analytics";
import { cn } from "@/shared/lib/cn";
import { IMAGE_OUTLINE_CLASS } from "@/features/community/presentation/image-outline";
import {
  ApiErrorCode,
  isLoginRequiredFailure,
} from "@/shared/lib/http/api-error";
import { useViewportRect } from "@/features/community/presentation/use-viewport-rect";
import {
  closeNativeSubview,
  isNativeBridgeAvailable,
  notifyContentCreated,
  openNativeSubview,
  useNativeLeaveGuard,
} from "@/shared/lib/native-bridge";
import {
  COMMUNITY_GUIDELINES_PATH,
  policySubviewPath,
} from "@/features/policies/domain/policy-subview";
import { useAuth } from "@/features/auth/presentation/auth-provider";
import { enqueuePendingToast, useToast } from "@/shared/ui";
import { Chip } from "@/shared/ui/chip";
import { IconButton } from "@/shared/ui/icon-button";
import { SURFACE_PRESS } from "@/shared/ui/press-styles";
import { AppBarShell } from "@/features/community/presentation/app-bar-shell";
import type { CompetitionPickerOption } from "@/features/competition/application/get-competition-picker-options";
import { CompetitionPicker } from "@/features/competition/presentation/competition-picker";
import { useNativeDialog } from "@/features/community/presentation/use-native-dialog";
import {
  BackArrowIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  HashIcon,
  ImageIcon,
  InfoIcon,
  LoadingIcon,
  RetryIcon,
} from "@/shared/ui/icons";

import {
  createPostFingerprint,
  resolveCreatePostAttempt,
  type CreatePostAttempt,
} from "@/features/community/domain/post-create-key";
import {
  COMPETITION_CATEGORY_NAME,
  POST_TITLE_MAX_LENGTH,
  findCompetitionCategory,
  type PostCategory,
  type PostEditInitial,
  type PostImage,
} from "@/features/community/domain/post";
import type { PostWritePrefill } from "@/features/community/domain/post-write-prefill";
import { WeeklyTopic } from "@/features/community/presentation/weekly-topic";
import { revealInRow } from "@/features/community/presentation/reveal-in-row";
import {
  bodyLengthBucket,
  categoryParam,
} from "@/features/community/presentation/post-analytics";
import {
  markPostCreated,
  markPostDirty,
} from "@/features/community/presentation/dirty-posts";
import { markBeltPromptAfterPost } from "@/features/community/presentation/belt-prompt-policy";
import { POST_EDITED_ACTION } from "@/features/community/presentation/post-edit-return";
import { showAccountSuspended } from "@/features/community/presentation/account-suspension-notice";
import {
  abandonWriteTiming,
  expectDetailFor,
  logWriteStep,
  resetWriteTiming,
  startWriteTiming,
} from "@/features/community/presentation/write-timing";
import {
  createPost,
  updatePost,
  WriteRequestError,
} from "./community-write-client";
import { PostEditImageViewer } from "./post-edit-image-viewer";
import { PhotoSourceSheet } from "./photo-source-sheet";
import { PostImageCropEditor } from "./post-image-crop-editor";
import {
  APP_BAR_BUTTON_SIZE,
  APP_BAR_BUTTON_TOP,
  APP_BAR_HEIGHT,
  APP_BAR_TITLE_HEIGHT,
  APP_BAR_TITLE_TOP,
} from "./post-write-app-bar-metrics";
import { useAutoResizeTextarea } from "./use-auto-resize-textarea";
import { useLeavingKeys, usePopInKeys } from "./use-presence-motion";
import {
  isAttachmentOutOfAspect,
  MAX_IMAGES,
  type PhotoSource,
  useImageAttachments,
} from "./use-image-attachments";

/**
 * 본문 최대 글자 수(카운터/입력 제한). 본문은 선택이다(#589) — 질문 하나로 끝나는 글은 제목만으로 올라간다.
 * 비우면 서버가 ""로 저장하고, 수정에서 비우면 내용을 지운다(backend#264).
 */
const BODY_MAX_LENGTH = 3000;
/** 제목 글자 수 범위(2~45). */
const TITLE_MIN_LENGTH = 2;
const TITLE_MAX_LENGTH = POST_TITLE_MAX_LENGTH;
/**
 * 화면에 아무것도 그리지 않는 글자 — 한글 채움 문자(ㅤ U+3164 · U+115F · U+1160 · U+FFA0), 폭 없는 공백·이음(U+200B~U+200F),
 * 방향 제어(U+202A~U+202E), 단어 이음(U+2060~U+2064), BOM(U+FEFF), 소프트 하이픈(U+00AD). trim()이 못 지운다.
 * 제목이 비었는지·짧은지 셀 때만 빼고 보낼 값은 원문 그대로다.
 */
const INVISIBLE_CHARS_PATTERN =
  /[\u00AD\u115F\u1160\u3164\uFFA0\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g;
const subscribeNoop = () => () => {};
const isClient = () => true;
const isServer = () => false;
/** 태그 최대 개수(정책). */
const MAX_TAGS = 3;
/** 태그 1개 최대 글자 수(정책). */
const MAX_TAG_LENGTH = 12;
/**
 * 태그에 허용되지 않는 문자(정책: 한글·영문·숫자만). 입력 단계에서 제거한다.
 * 완성형(가-힣) 외에 자모(ㄱ-ㅎ·ㅏ-ㅣ)도 허용해야 IME 조합 중인 글자가 지워지지 않는다.
 */
const TAG_DISALLOWED_PATTERN = /[^0-9a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ]/g;
/**
 * 칩 줄 접기·펼치기 움직임(한 동작 500ms). 칸 배치(누가 줄에 남는지)는 누르는 순간 한 번에 바꾸고,
 * 눈에 보이는 움직임은 위치(transform)와 투명도만 쓴다 — 칩마다 폭을 매 프레임 다시 재던 이전 방식
 * (grid 0fr↔1fr)은 프레임마다 줄 전체 배치를 다시 계산해 끊겼다.
 * 남는 칩은 원래 자리에서 새 자리로 미끄러지고(표준 곡선 500ms), 사라지는 칩·대회 칸은 제자리에서 옅어진다.
 */
const FOLD_SLIDE_MS = 500;
const FOLD_EASE = "cubic-bezier(0.4, 0, 0.2, 1)";
/** 사라지는 칩·대회 칸이 옅어지는 시간(ms). */
const FOLD_OUT_MS = 150;
/**
 * 펼칠 때 다른 칩이 나타나는 시간·늦춤(ms). 대회 칸이 먼저 빠진 뒤(150) 들어오고, 고른 칩이 지나가는 길 위의 칩은
 * 칩이 거의 지나간 뒤(300) 나타난다 — 함께 나타나면 미끄러지는 칩이 다른 칩들 위로 겹쳐 지나가 어수선했다.
 */
const FOLD_IN_MS = 200;
const FOLD_IN_DELAY_MS = 150;
const FOLD_IN_PATH_DELAY_MS = 300;
function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
/** 누르기 직전 화면 자리 · 진하기(움직이는 중이면 그 중간 값). */
type FoldRect = {
  left: number;
  right: number;
  top: number;
  width: number;
  opacity: number;
};
/** 칩 줄에서 움직이는 것(칩 · 대회 칸)을 이름(칩 id · "picker")으로 찾는다. */
function foldItemsIn(group: HTMLElement | null) {
  const items = new Map<string, HTMLElement>();
  group
    ?.querySelectorAll<HTMLElement>("[data-fold-item]")
    .forEach((el) => items.set(el.dataset.foldItem ?? "", el));
  return items;
}
/** 하던 칩 줄 움직임을 멈추고 띄워 둔 자리를 지운다(다시 고를 때 · 끝났을 때). */
function stopFoldMotion(
  animations: { current: Animation[] },
  group: HTMLElement | null,
) {
  animations.current.forEach((animation) => animation.cancel());
  animations.current = [];
  foldItemsIn(group).forEach((el) => {
    el.style.left = "";
    el.style.top = "";
    el.style.width = "";
  });
}
/** 들어오는 것(▾·대회 칸) — 칩이 거의 자리 잡은 뒤 이어서. */
const FOLD_ENTER_CLASS =
  "motion-safe:animate-[tab-panel-in_300ms_cubic-bezier(0.4,0,0.2,1)_200ms_backwards]";
/** 하단 툴바 높이(px, safe-area 제외). 디자인 2026-09-16: 48. */
const TOOLBAR_HEIGHT = 48;
/** 툴바 사진·태그 버튼 아이콘 한 변(px) — 24는 화면 절반을 차지하던 큰 버튼 때 크기라 작은 버튼에 맞춰 줄인다(#397). */
const TOOLBAR_ICON_SIZE = 18;
/** 툴바 사진·태그 버튼 모양 — 높이 32 · radius 10 · 좌우 10 · 아이콘↔글자 4 · 옅은 면(상세 액션바 버튼과 같은 면). */
const TOOLBAR_PILL_CLASS =
  "inline-flex h-8 items-center gap-1 rounded-10 bg-reaction-bar-detail-default-bg px-2.5";
/** 툴바 아이콘·텍스트 색(post-editor/toolbar/text). 아이콘은 currentColor를 상속하므로 버튼 색만 바꾸면 된다. */
const TOOLBAR_TEXT_CLASS = "text-post-editor-toolbar-text";
/**
 * 수정 모드 사진 버튼 비활성 색(post-editor/toolbar/icon-disabled · post-editor/toolbar/text-disabled).
 * 아이콘·텍스트 토큰이 따로라 버튼 currentColor 하나로 묶지 않고 각각 지정한다.
 */
const TOOLBAR_ICON_DISABLED_CLASS = "text-post-editor-toolbar-icon-disabled";
const TOOLBAR_TEXT_DISABLED_CLASS = "text-post-editor-toolbar-text-disabled";
/** 수정 모드 사진 버튼 탭 안내(#154). FIXME: 기획 문구 확정 전 임시 문구 — 확정되면 교체. */
const EDIT_PHOTO_UNAVAILABLE_MESSAGE = "수정 시 사진은 추가할 수 없어요";
/** 등록·수정 결과 토스트(기획 2026-09-28, #157). */
const SUBMIT_TOAST = {
  editDone: "게시글을 수정했어요",
  editFailed: "수정하지 못했어요. 잠시 후 다시 시도해 주세요",
  createDone: "게시글을 등록했어요",
  createFailed: "등록하지 못했어요. 잠시 후 다시 시도해 주세요",
  /** 수정하는 사이 글이 지워졌을 때 — 상세 · 수정 화면 진입의 없는 글 안내(PostDetailGone)와 같은 문구. */
  editGone: "삭제된 게시글이에요",
  /** 첨부 이미지가 서버에서 만료(C0000)돼 썸네일을 ↻로 되돌렸을 때(#147). FIXME: 기획 문구 확정 전 임시 문구. */
  createImageExpired: "사진을 다시 올려 주세요",
  /** 사진이 올라가는 중에 등록을 눌렀을 때(#390) — 다 올라가면 이어서 등록한다. */
  waitingUpload: "사진을 올리는 중이에요. 다 올라가면 바로 등록할게요",
  /** 못 올린 사진이 남아 등록할 수 없을 때(#390). */
  uploadFailed: "올리지 못한 사진이 있어요. 다시 올리거나 지워 주세요",
  /** 기다리는 사이 사진을 바꿔 이어서 등록하지 않았을 때(#390). */
  uploadChanged: "사진이 바뀌었어요. 다시 등록을 눌러 주세요",
  /** 서버가 금칙어로 거절했을 때(C0016, #504). 입력 · 사진은 그대로 둔다. */
  forbiddenWord: "사용할 수 없는 표현이 있어요",
} as const;
/**
 * 고른 사진을 열어 보는 중에 등록을 눌렀을 때 대기 묶음 앞에 붙이는 표식 — 그때 묶음에 사진이 더 붙었으면 이어서
 * 등록한다(하나도 못 붙었으면 사진이 바뀐 것으로 본다).
 */
const WAIT_PICKED = "picked:";
/** 첨부 미리보기 썸네일 한 변(px, 정책 64×64). */
const THUMBNAIL_SIZE = 64;
/** 썸네일 컨테이너 높이(px) — 상하 여백 16 + 썸네일 64. 툴바 위에 고정. */
const THUMBNAIL_STRIP_HEIGHT = 96;
/** 키보드가 떠 있을 때 썸네일 줄을 함께 띄울 최소 보이는 높이(px). 위 고정부(약 108) + 썸네일 96 + 툴바 48 위에
 *  본문이 몇 줄 남도록 잡았다(#426). SE 세로(약 400)는 보이고, 가로 화면(약 175)은 예전처럼 숨긴다. */
const THUMBNAILS_WITH_KEYBOARD_MIN_HEIGHT = 360;
/** 썸네일 사이 간격(px) — 스트립의 gap-3. 지워지는 칸이 접힐 때 이만큼 음수 마진으로 같이 접는다. */
const THUMBNAIL_GAP = 12;
/**
 * 썸네일 삭제 모션(ms): 줄어들며 사라지고(shrink-out 220) → 빈 칸이 접히며 옆 장들이 미끄러져 온다(250).
 * 둘 다 끝난 뒤에야 상태에서 뺀다 — 먼저 빼면 칸이 한 번에 사라져 옆 장이 튄다.
 */
const THUMBNAIL_SHRINK_MS = 220;
const THUMBNAIL_COLLAPSE_MS = 250;
/** 태그 칩 삭제 모션(ms) — shrink-out과 같은 220. */
const TAG_SHRINK_MS = 220;
/** 썸네일 우상단 삭제(✕) 원 지름(px)과 모서리에서 삐져나오는 양(px). 아이콘 16. */
const THUMBNAIL_REMOVE_SIZE = 24;
const THUMBNAIL_REMOVE_OVERHANG = 8;
const THUMBNAIL_REMOVE_ICON_SIZE = 16;
/** 썸네일 위 상태 아이콘(로딩·↻) 한 변(px). */
const THUMBNAIL_STATUS_SIZE = 24;
/** 썸네일 ✕ 배경(image/delete-button-bg). */
const THUMBNAIL_REMOVE_BG_CLASS = "bg-image-delete-button-bg";
/** 제목·본문 입력칸 색(textfield_display/filled/text · default/placeholder-text · cursor · counter-text · counter-text-limit). */
const TEXTFIELD_TEXT_CLASS = "text-textfield-display-filled-text";
const TEXTFIELD_PLACEHOLDER_CLASS =
  "placeholder:text-textfield-display-default-placeholder-text";
const TEXTFIELD_CARET_CLASS = "caret-textfield-display-cursor";
/**
 * 글자 수·커뮤니티 제한 안내는 입력 내용보다 한 단계 물러나 있어야 한다(#397) — 토큰(text/tertiary = Cool gray 300)보다
 * 한 단계 옅은 Cool gray 200. 이 단계의 글자 토큰이 아직 없어 원시 색을 직접 쓴다.
 */
const QUIET_TEXT_CLASS = "text-[var(--cool-gray-200)]";
const COUNTER_TEXT_CLASS = QUIET_TEXT_CLASS;
const COUNTER_LIMIT_CLASS = "text-textfield-display-counter-text-limit";
/** 안내문 색(post-editor/guide-text). */
const NOTICE_TEXT_CLASS = "text-post-editor-guide-text";
/** 커뮤니티 운영정책 안내 앞 아이콘 한 변(px) — 글자(12)와 같은 높이. */
const NOTICE_ICON_SIZE = 12;
/** 태그 입력줄 색(textfield_tag/filled/tag-text · focused/hash-text · default/placeholder-text). */
const TAG_TEXT_CLASS = "text-textfield-tag-filled-tag-text";
const TAG_HASH_FOCUSED_CLASS =
  "group-focus-within:text-textfield-tag-focused-hash-text";
const TAG_HASH_IDLE_CLASS = "text-textfield-tag-default-placeholder-text";
const TAG_INPUT_TEXT_CLASS = "text-text-primary";

/**
 * 안내문 "커뮤니티 운영정책" 링크(#176). 앱은 기본 이동을 막고 OPEN_SUBVIEW로 연다 — 같은 웹뷰에서
 * 이동하면 쓰던 글이 사라진다. 주소엔 `?view=subview`를 붙인다.
 * - iOS: 같은 출처 `/policies/` 주소는 설정 약관과 같은 닫기 덮개로 열고 `view` 쿼리를 뺀다(앱바 없음, iOS #580)
 * - 안드로이드: 서브뷰로 위에 쌓고, `?view=subview`라 정책 페이지가 뒤로 앱바를 그린다
 * 브라우저는 링크 기본 동작(새 탭)에 맡긴다.
 */
function openCommunityGuidelines(event: MouseEvent<HTMLAnchorElement>) {
  if (!isNativeBridgeAvailable()) return;
  event.preventDefault();
  // 들어온 길(GA, `?from=`)은 다른 서브뷰 열기와 같이 entryPath로 싣는다.
  const path = entryPath(policySubviewPath(COMMUNITY_GUIDELINES_PATH));
  openNativeSubview(`${window.location.origin}${path}`);
}

/**
 * 게시글 작성 화면 (클라이언트 화면 컴포넌트).
 *
 * 디자인: 44 앱바(좌 뒤로가기 tint 버튼 · 가운데 "글쓰기" · 우 체크 filled 버튼) → 카테고리 칩 가로
 * 스크롤 → 제목(Title 1) → 본문(Title 3) → "# 태그" 입력줄 → 안내문이 한 흐름으로 이어져 main 전체가
 * 스크롤된다(첨부 썸네일은 본문과 태그 사이). 사진·태그 툴바만 바닥(=키보드 위)에 고정.
 *
 * compose 패턴:
 * - 우측 체크는 작성 중엔 늘 눌리는 모양이고(#397), 필수 입력(카테고리·제목·본문)이 비어 있으면 탭 시 빠진 항목을
 *   일반 안내 토스트로 알린다(카테고리면 칩 줄이 옆으로 한 번 흔들린다, #303·#397 — 빨간 테두리는 뺐다, QA 12/4).
 *   제목 최소 글자 수는 탭 시 검사해 토스트로 알리고, 제목 글자 수 카운터는 채워질 때까지 오류 색으로 둔다(#251).
 *   본문은 최소 글자 수가 없다(#246).
 *   첨부 업로드 중/실패·전송 중에도 잠근다(사진 정책).
 * - 입력 중 뒤로가면 이탈 가드로 실수 유실을 막는다. 알럿 표면은 useNativeDialog가
 *   "네이티브 우선, 없으면 웹"으로 처리한다 — 무엇을 물어볼지·확인 후 무엇을 할지는 여기가 쥔다.
 *
 * 전 영역이 인터랙티브하고 등록 버튼이 입력 상태에 의존하므로(앱바↔본문 상태 공유),
 * 상세처럼 서버 레이아웃 + 클라이언트 leaf로 쪼개지 않고 하나의 클라이언트 화면으로 둔다.
 *
 * 작성 흐름은 BFF에 연결돼 있다: 사진을 고르는 즉시 장별로 ①②③(서명→ImageKit→등록)을 태워
 * imageFileIdList를 확보해 두고, ④ POST /api/community/board로 생성. categoryId는 헤더와 제목
 * 사이의 카테고리 칩에서 사용자가 고른 값을 전송한다. tags는 확정 태그 이름 배열로 함께 보낸다.
 *
 * 수정 모드(edit): 같은 폼을 기존 값으로 채워 연다. 작성과 다른 점만 분기한다 —
 * - 완료(✓)는 변경 사항이 없으면 비활성으로 시작하고, 뒤로가기도 변경 없으면 다이얼로그 없이 닫는다.
 * - 이미지는 등록된 것(PostImage)을 삭제만 할 수 있다(추가·크롭 없음, 사진 툴바 비활성). 썸네일 탭은
 *   편집기가 아니라 보기 전용 상세(PostEditImageViewer)를 연다.
 * - 저장은 PUT /api/community/posts/{id}(업스트림 PUT /board/{id}) — imageFileIdList는 남긴 이미지 전체.
 */
export function PostWriteScreen({
  categories,
  edit,
  prefill,
  competitionPicker,
}: {
  /** 카테고리 칩 목록(GET /board/category) — 라우트(Server Component)가 읽어 넘긴다. */
  categories: PostCategory[];
  /**
   * 새 글을 미리 채워 열기(#588) — 카테고리 · 써 볼 주제 · 제목. 수정 모드는 무시한다.
   * 대회 미리 고르기(competitionPicker.initialId)가 있으면 카테고리는 '대회'가 이긴다.
   */
  prefill?: PostWritePrefill;
  /**
   * 있으면 수정 모드 — 이 글의 기존 값으로 폼을 채운다.
   * returnToDetail: 상세 ⋮에서 연 수정 — 성공 시 새 상세를 쌓지 않고 원래 상세로 돌아간다(#157).
   */
  edit?: { postId: number; initial: PostEditInitial; returnToDetail: boolean };
  /**
   * 대회 고르기(#367 · #421) — 있으면 '대회' 카테고리를 골랐을 때 카테고리 칩 아래에 대회 고르기 칸을 둔다.
   * 고를 대회를 못 읽었으면(빈 목록·고른 대회도 없음) 라우트가 넘기지 않는다.
   */
  competitionPicker?: {
    options: CompetitionPickerOption[];
    /** 수정 모드에서 이 글이 이미 고른 대회 — 글 상세 응답의 competitionId(#417). 보낼 값은 edit.initial.competitionId가 정한다. */
    initialId: number | null;
    currentYear: number;
  };
}) {
  const router = useRouter();
  const toast = useToast();
  // 서버가 그린 화면은 하이드레이션 전에도 보이지만 버튼은 아직 눌리지 않고, 앱은 그동안(PAGE_READY 전)
  // 비상용 뒤로가기를 띄워 둔다. 이때 앱바 뒤로가기까지 그리면 위치가 달라 둘이 어긋나 겹쳐 보인다 — 알림함 앱바(#644)와
  // 같은 규칙으로, 하이드레이션이 끝나 눌릴 수 있게 된 뒤에만 그린다.
  const hydrated = useSyncExternalStore(subscribeNoop, isClient, isServer);
  const isEdit = edit !== undefined;
  const newPrefill = edit ? undefined : prefill;
  // 미리 채운 제목(#588 — 검색 0건의 '이 주제로 글쓰기'). 손대지 않은 채 닫으면 쓰던 글로 보지 않는다.
  const initialTitle = edit?.initial.title ?? newPrefill?.title ?? "";
  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState(edit?.initial.body ?? "");
  const [submitting, setSubmitting] = useState(false);
  // 올리기를 눌렀는데 제목이 최소 글자 수 미달로 막혔는지(#251). 제목 카운터를 오류 색으로 바꿔 문제인 칸을
  // 보이게 한다 — 처음 쓰는 중에는 회색 그대로이고, 조건을 채우면 바로 풀린다. 본문은 최소 글자 수가 없다(#246).
  const [titleShort, setTitleShort] = useState(false);
  // 카테고리가 비어 등록이 막히면(#303) 칩 줄을 살짝 한 번 흔들어 어디를 골라야 하는지 보인다. 칩 테두리는 오류 색으로
  // 바꾸지 않는다 — 칩 전부가 빨개져 화면이 경고로 덮였다(QA 12/4). 무엇이 빠졌는지는 토스트가 말한다(화면 읽기 포함).
  // 칩 줄 흔들기 횟수 — 누를 때마다 애니메이션 이름을 번갈아 걸어 처음부터 다시 흔든다(0 = 아직 안 흔듦).
  const [categoryNudge, setCategoryNudge] = useState(0);
  const { confirm, dialog } = useNativeDialog();
  // 401 로그인 안내 — 앱은 로그인 알럿, 브라우저(주소로 바로 들어온 게스트)는 '앱에서 계속할 수 있어요' 창.
  const { promptLogin } = useAuth();
  // 카테고리: 작성은 미선택(null)으로 시작 → 사용자가 칩에서 고르기 전엔 등록 불가. 수정은 기존 값.
  // 새 글에 미리 고른 대회가 있으면(대회 이야기의 "첫 글 남기기", #433) '대회' 카테고리로 시작한다 — 사용자는 바꿀 수 있다.
  const prefillCategoryId =
    !edit && competitionPicker?.initialId != null
      ? (findCompetitionCategory(categories)?.id ?? null)
      : null;
  // 그 밖에는 넘겨받은 카테고리로(#588 — 홈 카테고리 탭의 쓰기 버튼 · '이 주제로 쓰기').
  const initialCategoryId =
    edit?.initial.categoryId ??
    prefillCategoryId ??
    newPrefill?.categoryId ??
    null;
  const [categoryId, setCategoryId] = useState<number | null>(
    initialCategoryId,
  );
  // 칩 줄 접기 — 하나를 고르면 나머지 칩이 스르륵 접혀 고른 칩만 남는다(위쪽을 한 줄로 단순하게).
  // 남은 칩을 다시 누르면 고른 게 풀리고 전부 펼쳐진다(토글). 미리 고른 카테고리(#588 · #433)로 열리면 처음부터 접혀 있다.
  // 움직임은 FLIP — 누르기 직전 화면 자리를 재 두고(before), 배치를 한 번에 바꾼 뒤(useLayoutEffect) 옛 자리에서
  // 새 자리로 transform만 움직인다. 사라지는 것(접을 땐 다른 칩, 펼칠 땐 대회 칸)은 옅어지는 동안만
  // 제자리에 띄워(absolute) 두었다가 뺀다 — 줄 배치에 끼지 않아 남는 칩을 밀지 않는다.
  // 고른 카테고리가 지금 목록에 없으면(개편 전 카테고리로 쓴 글) 접지 않는다 — 접으면 칩이 전부 숨어 바꿀 수 없다.
  const categoryCollapsed =
    categoryId !== null &&
    categories.some((category) => category.id === categoryId);
  const categoryRowRef = useRef<HTMLDivElement>(null);
  const categoryGroupRef = useRef<HTMLDivElement>(null);
  const [foldExit, setFoldExit] = useState<"chips" | "picker" | null>(null);
  const [foldTick, setFoldTick] = useState(0);
  const foldPlanRef = useRef<{
    kind: "fold" | "unfold";
    chipId: number;
    animate: boolean;
    before: Map<string, FoldRect>;
  } | null>(null);
  const foldAnimsRef = useRef<Animation[]>([]);
  useEffect(
    () => () => {
      const animations = foldAnimsRef.current;
      foldAnimsRef.current = [];
      animations.forEach((animation) => animation.cancel());
    },
    [],
  );
  function pickCategory(id: number) {
    const unfolding = id === categoryId;
    const group = categoryGroupRef.current;
    // 고르라고 흔들던 줄(nudge)은 멈춘다 — 흔들린 만큼 자리가 어긋나게 재지 않게.
    group?.getAnimations().forEach((animation) => animation.cancel());
    // 움직이는 중에 다시 눌러도 지금 보이는 자리 · 진하기(중간 값)에서 이어 가게 멈추기 전에 잰다.
    const before = new Map<string, FoldRect>();
    foldItemsIn(group).forEach((el, key) => {
      const rect = el.getBoundingClientRect();
      before.set(key, {
        left: rect.left,
        right: rect.right,
        // 줄어드는 중(scale)이어도 원래 크기로 — 크기는 레이아웃 값, 위는 가운데 기준으로 되돌린다.
        top: rect.top + rect.height / 2 - el.offsetHeight / 2,
        width: el.offsetWidth,
        opacity: Number(getComputedStyle(el).opacity),
      });
    });
    stopFoldMotion(foldAnimsRef, group);
    // '동작 줄이기'면 움직임 없이 바로 바뀐다 — 띄워 둘 것도 없다. 한 번만 읽어 둘이 어긋나지 않게.
    const animate = !prefersReducedMotion();
    foldPlanRef.current = {
      kind: unfolding ? "unfold" : "fold",
      chipId: id,
      animate,
      before,
    };
    setFoldTick((tick) => tick + 1);
    if (unfolding) {
      // 고른 칩을 다시 누르면 풀고 펼친다. 대회 칸이 있었으면 옅어지는 동안만 제자리에 남긴다.
      setFoldExit(before.has("picker") && animate ? "picker" : null);
      setCategoryId(null);
      return;
    }
    setFoldExit(animate ? "chips" : null);
    setCategoryId(id);
  }
  useLayoutEffect(() => {
    const plan = foldPlanRef.current;
    foldPlanRef.current = null;
    const row = categoryRowRef.current;
    const group = categoryGroupRef.current;
    if (!plan || !row || !group) return;
    const items = foldItemsIn(group);
    const chipKey = String(plan.chipId);
    const chip = items.get(chipKey);
    // 접으면 줄이 처음으로, 펼치면 풀린 칩이 보이게 줄만 옆으로 — 움직임은 아래 FLIP이 이어 준다.
    if (plan.kind === "fold") row.scrollLeft = 0;
    else if (chip) revealInRow(row, chip, "instant");
    if (!plan.animate) return;
    const groupRect = group.getBoundingClientRect();
    const animations: Animation[] = [];
    const chipBefore = plan.before.get(chipKey);
    const chipAfter = chip?.getBoundingClientRect();
    // 고른 칩이 미끄러지며 지나가는 가로 구간
    const pathLeft = Math.min(chipBefore?.left ?? 0, chipAfter?.left ?? 0);
    const pathRight = Math.max(chipBefore?.right ?? 0, chipAfter?.right ?? 0);
    if (chip && chipBefore && chipAfter) {
      const dx = chipBefore.left - chipAfter.left;
      animations.push(
        chip.animate(
          [{ transform: `translateX(${dx}px)` }, { transform: "none" }],
          { duration: FOLD_SLIDE_MS, easing: FOLD_EASE },
        ),
      );
    }
    items.forEach((el, key) => {
      if (key === chipKey) return;
      const leaving =
        plan.kind === "fold" ? key !== "picker" : key === "picker";
      const before = plan.before.get(key);
      if (leaving && before) {
        el.style.left = `${before.left - groupRect.left}px`;
        el.style.top = `${before.top - groupRect.top}px`;
        el.style.width = `${before.width}px`;
        animations.push(
          el.animate(
            [
              { opacity: before.opacity, transform: "none" },
              { opacity: 0, transform: "scale(0.9)" },
            ],
            { duration: FOLD_OUT_MS, easing: "ease-out", fill: "forwards" },
          ),
        );
      } else if (plan.kind === "unfold") {
        const rect = el.getBoundingClientRect();
        const onPath = rect.right > pathLeft && rect.left < pathRight;
        animations.push(
          el.animate(
            [
              { opacity: 0, transform: "scale(0.9)" },
              { opacity: 1, transform: "none" },
            ],
            {
              duration: FOLD_IN_MS,
              delay: onPath ? FOLD_IN_PATH_DELAY_MS : FOLD_IN_DELAY_MS,
              easing: "ease-out",
              fill: "backwards",
            },
          ),
        );
      }
    });
    foldAnimsRef.current = animations;
    // 끝나면(우리 말고 다른 이유로 멈춰도) 옅어진 것을 먼저 빼고(같은 프레임) 움직임을 지운다 —
    // 순서가 바뀌면 한 프레임 다시 보인다. 다시 눌러 멈춘 건 이미 다음 움직임으로 넘어가 건너뛴다.
    const settle = () => {
      if (foldAnimsRef.current !== animations) return;
      flushSync(() => setFoldExit(null));
      stopFoldMotion(foldAnimsRef, group);
    };
    Promise.all(animations.map((animation) => animation.finished)).then(
      settle,
      settle,
    );
  }, [foldTick]);
  // 고른 대회(#367). '대회' 카테고리일 때만 뜻이 있다 — 다른 카테고리로 바꾸면 보내지 않는다(고른 값은 남겨 둬
  // 다시 '대회'로 돌아오면 그대로 보인다).
  // 수정은 글 상세 응답의 competitionId로 시작한다(#417) — 고르기 칸이 없거나 대회를 건드리지 않았으면 그 값을 그대로 다시 보낸다.
  // 새 글은 미리 고른 대회(#433)로 시작한다 — '대회' 카테고리를 찾지 못했으면 고르지 않은 채로 둔다.
  const initialCompetitionId = edit
    ? (edit.initial.competitionId ?? null)
    : prefillCategoryId !== null
      ? (competitionPicker?.initialId ?? null)
      : null;
  const [competitionId, setCompetitionId] = useState<number | null>(
    initialCompetitionId,
  );
  // 대회를 어떻게 골랐나 — 글 등록 기록(GA, #619)의 competition_pick. 미리 고른 대회로 열렸으면 prefilled.
  const competitionPickRef = useRef<"prefilled" | "list" | "search" | null>(
    initialCompetitionId !== null && !edit ? "prefilled" : null,
  );
  function changeCompetition(
    next: number | null,
    pickedBy?: "list" | "search",
  ) {
    setCompetitionId(next);
    competitionPickRef.current = next === null ? null : (pickedBy ?? "list");
  }
  const selectedCategory = categories.find(
    (category) => category.id === categoryId,
  );
  const competitionCategorySelected =
    selectedCategory?.name === COMPETITION_CATEGORY_NAME;
  // 써 볼 주제는 넘겨받은 그 카테고리를 고르고 있을 때만 보인다(#588).
  const topic =
    newPrefill?.topic && categoryId === newPrefill.categoryId
      ? newPrefill.topic
      : null;
  const linkedCompetitionId =
    competitionPicker && competitionCategorySelected ? competitionId : null;
  // 서버에 보낼 대회 — '대회'면 고른 값, 다른 카테고리로 바꿨을 때만 null(연결 풀기), 그 밖에는 처음 값 그대로.
  const submittedCompetitionId = competitionCategorySelected
    ? competitionId
    : categoryId !== (edit?.initial.categoryId ?? null)
      ? null
      : initialCompetitionId;
  // 수정 시작 값도 같은 조건으로 본다 — 대회를 고른 글이 지금 다른 카테고리면 처음부터 "변경됨"이 되지 않게.
  const initialLinkedCompetitionId =
    competitionPicker &&
    categories.find((category) => category.id === edit?.initial.categoryId)
      ?.name === COMPETITION_CATEGORY_NAME
      ? initialCompetitionId
      : null;
  // 수정 모드의 등록된 이미지 — 삭제만 가능(정책). 남은 id 전체가 PUT의 imageFileIdList가 된다.
  const [existingImages, setExistingImages] = useState<PostImage[]>(
    edit?.initial.images ?? [],
  );
  // 수정 모드 이미지 상세(보기 전용)에 띄운 장의 id. null = 닫힘. 상세는 탭한 한 장만 보여준다.
  const [viewerImageId, setViewerImageId] = useState<number | null>(null);
  const viewerImage =
    existingImages.find((image) => image.id === viewerImageId) ?? null;
  // 키보드 위 '실제 보이는 영역'에 셸을 맞춘다(visualViewport). dvh/fixed inset-0가 안 줄어드는
  // WKWebView에서 입력 보조 바를 키보드 바로 위에 떨어뜨리는 유일하게 신뢰 가능한 기준.
  const rect = useViewportRect();
  // 태그: 본문 아래 "# 태그" 줄. 작성·수정 화면은 태그가 없어도 회색 "#"을 늘 보여 태그 입력 진입점으로 쓴다
  // (정책 2026-09-28, #153 — 피드·상세는 태그가 없으면 영역 미노출).
  // tagInputOpen = "#" 입력칸이 떠 있는 상태. 입력칸을 벗어나면(blur) 닫혀 회색 "#"로 돌아가고, 다시 열려면
  // 그 "#"·툴바 "태그"를 탭하거나 확정 태그를 탭(수정)한다.
  const [tags, setTags] = useState<string[]>(edit?.initial.tags ?? []);
  const [tagInput, setTagInput] = useState("");
  const [tagInputOpen, setTagInputOpen] = useState(false);
  // 확정 태그를 탭해 수정 중이면 그 태그가 있던 자리(index). 입력칸을 그 자리에 띄우고 확정도 그 자리에 넣어
  // 순서를 지킨다 — 안 고치고 닫아도 태그가 맨 뒤로 밀리지 않게. null이면 입력칸은 줄 끝(새 태그 추가).
  const [editingTagIndex, setEditingTagIndex] = useState<number | null>(null);
  const tagInputRef = useRef<HTMLInputElement>(null);
  // 3개(최대)를 채우면 회색 "#" 진입점을 숨기고 툴바 "태그"는 토스트만 띄운다(기획 2026-09-29, #162).
  // 삭제·수정으로 3개 미만이 되면 다시 열 수 있다.
  const isTagFull = tags.length >= MAX_TAGS;
  const tagLimitMessage = `태그는 최대 ${MAX_TAGS}개까지 추가할 수 있어요`;
  const tagLengthMessage = `태그는 ${MAX_TAG_LENGTH}자까지 입력할 수 있어요`;
  const tagCharsMessage = "태그는 한글·영문·숫자만 입력할 수 있어요";
  // 새로 확정된 태그 칩만 톡 튀어 들어온다(수정 화면의 기존 태그는 그대로).
  const tagPop = usePopInKeys(tags);
  // Backspace로 지운 태그는 상태에서 바로 빼고(개수·중복·전송 판정은 그대로), 그 자리에 줄어들며 사라지는
  // 잔상만 잠깐 그린다 — 실제 태그를 늦게 빼면 입력칸 자리(editingTagIndex) 계산이 어긋난다.
  const [tagGhosts, setTagGhosts] = useState<
    { id: number; name: string; order: number }[]
  >([]);
  const tagGhostSeq = useRef(0);
  const tagLeave = useLeavingKeys<number>();
  // 제목·본문은 내용만큼 자라는 textarea — 화면(main) 하나가 스크롤되는 디자인.
  const titleRef = useAutoResizeTextarea(title);
  const bodyRef = useAutoResizeTextarea(body);

  // 이미지 첨부(선택 즉시 장별 업로드 — 썸네일마다 업로드 중/실패/완료 상태를 따로 가진다).
  // 선택은 표준 <input type=file> — 웹뷰가 네이티브 피커를 띄우고 웹에 File을 돌려준다.
  const {
    attachments,
    remaining,
    isUploadSettled,
    isDecoding,
    imageFileIdList,
    fileInputRef,
    cameraInputRef,
    onFileChange,
    ensureRoom,
    pick,
    retry,
    replaceFile,
    expireUploaded,
    remove,
    discardAll,
    abandonAll,
  } = useImageAttachments();
  // 사진 버튼 → 우리 선택창(앨범에서 선택 / 촬영하기, #250). 시스템 메뉴 대신 이 시트가 뜬다.
  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  // 대회 고르기 시트 — 뒤로가기가 사진 추가 창처럼 시트부터 닫게 여기서 쥔다.
  const [competitionSheetOpen, setCompetitionSheetOpen] = useState(false);
  // 편집(크롭) 중인 첨부의 localId. 썸네일 탭으로만 열린다(자동 진입 없음 — 정책).
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing =
    attachments.find((item) => item.localId === editingId) ?? null;
  // 허용 비율 밖 원본이 하나라도 있으면 편집 유도 안내(정책). 크롭본은 항상 허용 비율 안.
  const hasOutOfAspect = attachments.some(isAttachmentOutOfAspect);
  // 하단 썸네일 컨테이너를 그릴지 — 작성은 첨부, 수정은 등록 이미지.
  const hasThumbnails = isEdit
    ? existingImages.length > 0
    : attachments.length > 0;
  // 썸네일 등장·삭제 모션의 키 — 작성은 첨부 localId, 수정은 등록 이미지 id(수정은 추가가 없어 팝인도 없다).
  const thumbnailKeys = isEdit
    ? existingImages.map((image) => String(image.id))
    : attachments.map((image) => image.localId);
  const thumbnailPop = usePopInKeys(thumbnailKeys);
  const thumbnailLeave = useLeavingKeys<string>();
  // 수정: ✕를 누른 사진은 사라지는 움직임(약 0.5초)이 끝나기 전에도 지운 것으로 친다 — 저장 · 바뀜 판정은 이 목록으로.
  const keptExistingImages = existingImages.filter(
    (image) => !thumbnailLeave.isLeaving(String(image.id)),
  );

  // 작성: 한 글자라도 적었거나 카테고리/이미지를 골랐으면 "작성 중" → 닫기 시 이탈 가드를 띄운다.
  //   미리 고른 카테고리·대회(#433)로 열린 채 아무것도 안 했으면 작성 중이 아니다.
  // 수정: 기존 값과 하나라도 다르면 "변경됨" — 완료 버튼 활성·이탈 가드의 근거. 미확정 태그 입력도 변경으로 본다.
  const isDirty = edit
    ? categoryId !== edit.initial.categoryId ||
      title !== edit.initial.title ||
      body !== edit.initial.body ||
      tags.join("\u0000") !== edit.initial.tags.join("\u0000") ||
      tagInput.length > 0 ||
      keptExistingImages.map((image) => image.id).join(",") !==
        edit.initial.images.map((image) => image.id).join(",") ||
      linkedCompetitionId !== initialLinkedCompetitionId
    : categoryId !== initialCategoryId ||
      competitionId !== initialCompetitionId ||
      (title.trim().length > 0 && title !== initialTitle) ||
      body.trim().length > 0 ||
      tags.length > 0 ||
      attachments.length > 0;
  // 필수 입력(카테고리·제목)이 하나라도 비어 있으면 등록/완료가 비활성처럼 보인다(정책). 본문은 선택이다(#589).
  // 한 글자라도 적히면 활성이고, 제목 최소 글자 수(2)는 비활성이 아니다 — "비어 있음"과 "짧음"을 구분하는 이유.
  // 비활성처럼 보여도 탭은 받아 빠진 항목을 토스트로 알린다(#303, findValidationError).
  const hasRequiredInput = categoryId !== null && visibleLength(title) > 0;
  // 그 외 잠금: 고른 사진을 열어 보는 중 · 첨부 업로드 중/실패가 남아 있을 때(사진 정책 — 재시도 또는 ✕ 삭제 후 풀림)와 전송 중.
  // 수정은 변경 사항이 없어도 비활성으로 시작해 내용이 바뀌면 활성(정책).
  const isSubmitLocked = edit
    ? submitting || !isDirty || !hasRequiredInput
    : !isUploadSettled || submitting || !hasRequiredInput;
  // 사진이 올라가는 중에 등록을 눌렀으면 다 올라간 순간 이어서 등록한다(#390) — 예전엔 조용히 무시해 여러 번 누르며 기다렸다.
  // 누른 때의 사진 묶음을 기억한다 — 기다리는 사이 사진을 지우거나 더했으면 이어서 등록하지 않는다.
  // 고른 사진을 열어 보는 중에 눌렀으면 아직 그 사진이 묶음에 없어 WAIT_PICKED를 붙여 둔다.
  const submitAfterUploadRef = useRef<string | null>(null);
  // ✓ 버튼이 비활성처럼 보일지(#397). 작성은 늘 눌리는 모양 — 빠진 항목·업로드 대기는 탭하면 안내한다.
  // 수정은 바꾼 게 없을 때만 비활성 모양이다(저장할 것이 없다).
  const looksDisabled = isEdit && !isDirty;
  // 전송 중 표시는 렌더를 기다리지 않고 바로 보는 값 — 이어서 등록과 사용자의 탭이 같은 순간 겹쳐도 한 번만 보낸다.
  const submittingRef = useRef(false);
  // 글 만들기 시도의 중복 방지 키(#321). 실패(타임아웃 · 네트워크)로 다시 눌러도 글 내용이 같으면 같은 키로 보내
  // 서버가 처음 글을 돌려주게 하고, 성공하면 버린다. 내용을 고치면 다른 글이라 새 키다.
  const createAttemptRef = useRef<CreatePostAttempt | null>(null);
  // 등록을 끝내지 못하고 화면을 떠나면 시간 기록을 버린다(#486) — 다음 글이 옛 시작 시각으로 재지 않게.
  useEffect(() => abandonWriteTiming, []);
  // 이 화면에 들어온 길(GA, #619) — 화면 기록(screen_view)이 정한 from. 글쓰기 · 수정 기록이 함께 싣는다.
  const entryFromRef = useRef<ScreenFrom | undefined>(undefined);
  const writeStartTrackedRef = useRef(false);
  useEffect(() => {
    entryFromRef.current = currentScreenFrom();
    // 새 글만 — 수정 화면은 post_write_start가 아니다. 개발 모드의 effect 두 번 실행에도 한 번만.
    if (edit || writeStartTrackedRef.current) return;
    writeStartTrackedRef.current = true;
    track("post_write_start", {
      from: entryFromRef.current,
      category: categoryParam(
        categories.find((category) => category.id === initialCategoryId),
      ),
      competition_id:
        initialCompetitionId === null
          ? undefined
          : contentIdOf("competition", initialCompetitionId),
    });
    // 열릴 때 한 번 — 처음 값만 본다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const attachmentKey = attachments.map((item) => item.localId).join(",");
  const hasUploadingImage =
    isDecoding || attachments.some((item) => item.status === "uploading");
  useEffect(() => {
    const waitingKey = submitAfterUploadRef.current;
    if (waitingKey === null || hasUploadingImage) return;
    submitAfterUploadRef.current = null;
    const changed = waitingKey.startsWith(WAIT_PICKED)
      ? waitingKey === WAIT_PICKED + attachmentKey
      : waitingKey !== attachmentKey;
    if (changed) {
      toast.show(SUBMIT_TOAST.uploadChanged, { tone: "info" });
    } else if (isUploadSettled) {
      logWriteStep("사진 업로드 대기 끝");
      void submit();
      return;
    } else {
      toast.show(SUBMIT_TOAST.uploadFailed, {
        tone: "warning",
        error: { type: "upload", field: "photo" },
      });
    }
    resetWriteTiming();
    // submit·toast는 넣지 않는다 — 업로드가 끝난 그 렌더의 최신 입력으로 한 번만 보낸다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasUploadingImage, isUploadSettled, attachmentKey]);

  function handleTitleChange(value: string) {
    // 제목은 여러 줄로 보이되(자동 줄바꿈) 실제 줄바꿈 문자는 받지 않는다 — 붙여넣기의 개행은 공백으로.
    const next = value.replace(/\n/g, " ");
    setTitle(next);
    if (titleShort && !isTitleShort(next)) setTitleShort(false);
  }

  function handleTitleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // 제목에서 엔터 = 본문으로 이동(한글 조합 확정 Enter는 제외).
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      bodyRef.current?.focus();
    }
  }

  /**
   * "#" 입력칸을 열고(닫혀 있었으면) 포커스. 입력칸은 열린 뒤에야 마운트되므로 flushSync로 즉시 그린 다음
   * 같은 탭 제스처 안에서 focus한다(WKWebView는 사용자 제스처 밖의 focus로는 키보드를 띄우지 않는다).
   * 본문을 길게 쓴 뒤엔 화면 밖일 수 있어 보이게 스크롤한 뒤 포커스.
   */
  function openTagInput(initialValue: string) {
    flushSync(() => {
      setTagInputOpen(true);
      setTagInput(initialValue);
    });
    tagInputRef.current?.scrollIntoView({ block: "nearest" });
    tagInputRef.current?.focus();
  }

  /** 하단 "태그" 버튼 · 닫힌 상태의 회색 "#": 빈 입력칸을 연다. 최대 개수면 열지 않고 안내(사진 버튼과 같은 규칙). */
  function focusTagInput() {
    if (isTagFull) {
      toast.show(tagLimitMessage, { tone: "warning" });
      return;
    }
    openTagInput("");
  }

  // 3개째가 확정되면 다음 "#" 입력칸을 남기지 않고 닫는다(키보드도 내림). 확정 핸들러 안에서 바로 blur하면
  // 이전 렌더의 onBlur(확정 전 입력값)가 불려 같은 태그가 한 번 더 확정되므로, 확정이 그려진 뒤 여기서 blur한다
  // — 그때의 handleTagBlur는 빈 입력이라 닫기만 한다.
  useEffect(() => {
    if (tagInputOpen && isTagFull) tagInputRef.current?.blur();
  }, [tagInputOpen, isTagFull]);

  /**
   * 확정 태그 탭 = 수정(정책). 목록에서 빼고 그 자리에 이름이 든 입력칸을 띄워 이어 친다(제자리 수정).
   * 입력칸이 이미 열려 있었다면 탭 순간의 blur가 그 입력을 먼저 확정하고 닫은 뒤 여기로 온다(blur는 이산 이벤트라
   * click 전에 렌더가 끝나 여기의 tags는 그 확정이 반영된 목록이다).
   */
  function editTag(tag: string) {
    setTags(tags.filter((item) => item !== tag));
    setEditingTagIndex(tags.indexOf(tag));
    openTagInput(tag);
  }

  /**
   * 입력칸 이탈(blur, 정책): 한 글자라도 있으면 그대로 확정, 0글자면 취소 — 어느 쪽이든 "#" 입력칸은 닫힌다.
   * 닫히면 회색 "#" 진입점으로 돌아간다 — 다시 입력하려면 그 "#"·툴바 "태그" 또는 확정 태그 탭.
   */
  function handleTagBlur() {
    if (tagInput) addTags([tagInput]);
    setTagInput("");
    setTagInputOpen(false);
    setEditingTagIndex(null);
  }

  /** 저장 정규화(정책): 허용 문자만 남기고 앞뒤 공백 제거 + 영문 소문자 통일. 빈 문자열이면 확정 대상 아님. */
  function normalizeTag(raw: string): string {
    return raw.replace(TAG_DISALLOWED_PATTERN, "").trim().toLowerCase();
  }

  /**
   * 태그 확정(붙여넣기처럼 여러 개가 한 번에 올 수 있다). 글자 수 초과는 입력 중과 같이 앞 12자만 남기고, 중복은 조용히
   * 무시, 허용 글자가 하나도 없어 사라지는 토큰·개수 초과·글자 수 초과는 토스트. 앞 토큰 확정이 뒤 토큰의 개수·중복 판정에 반영되도록 로컬 목록에 차례로 쌓는다(state는 렌더 전까지
   * 그대로라 토큰마다 tags를 보면 3개를 넘겨 들어간다). 확정 뒤 목록을 돌려준다 — 등록 시 전송 목록으로 쓴다.
   * 수정 중이면 원래 자리에 넣고, 다음 "#" 입력칸은 방금 넣은 태그 바로 뒤에 이어진다.
   * restMessage: 함께 남는 입력(붙여넣기의 마지막 토큰)의 안내 — 토스트가 연달아 두 번 뜨지 않게 하나만 띄운다.
   */
  function addTags(raws: string[], restMessage: string | null = null): string[] {
    let next = tags;
    let insertAt = editingTagIndex ?? tags.length;
    let message: string | null = null;
    for (const raw of raws) {
      const normalized = normalizeTag(raw);
      if (!normalized) {
        if (raw.trim()) message = tagCharsMessage;
        continue;
      }
      if (normalized.length > MAX_TAG_LENGTH) message = tagLengthMessage;
      const name = normalized.slice(0, MAX_TAG_LENGTH);
      if (next.includes(name)) continue;
      if (next.length >= MAX_TAGS) {
        message = tagLimitMessage;
        continue;
      }
      next = [...next.slice(0, insertAt), name, ...next.slice(insertAt)];
      insertAt += 1;
    }
    message ??= restMessage;
    if (message) toast.show(message, { tone: "warning" });
    if (next !== tags) setTags(next);
    if (editingTagIndex !== null) setEditingTagIndex(insertAt);
    setTagInput("");
    return next;
  }

  function handleTagChange(value: string) {
    // 스페이스가 구분자 — 공백을 만나면 앞 토큰들을 확정하고 마지막(미완성)만 입력에 남긴다.
    // keydown 대신 값 변화로 처리해 한글 조합(IME)·붙여넣기까지 안정적으로 분리한다.
    if (/\s/.test(value)) {
      const tokens = value.split(/\s+/);
      const rest = sanitizeTagInput(tokens.pop() ?? "");
      addTags(tokens, rest.message);
      setTagInput(rest.value);
      return;
    }
    const rest = sanitizeTagInput(value);
    if (rest.message) toast.show(rest.message, { tone: "warning" });
    setTagInput(rest.value);
  }

  /**
   * 입력 단계 제한: 허용 문자 외(사용자가 직접 친 # 포함)는 지우고, 글자 수 초과는 잘라내며 안내를 돌려준다.
   * 친 글자가 전부 지워져 입력칸이 비면(이모지만 등) 그 이유를 돌려준다 — 직접 친 #만은 조용히 지운다.
   * 토스트는 부르는 쪽이 띄운다(붙여넣기에서 확정 안내와 겹치지 않게).
   */
  function sanitizeTagInput(value: string): {
    value: string;
    message: string | null;
  } {
    const allowed = value.replace(TAG_DISALLOWED_PATTERN, "");
    if (allowed.length > MAX_TAG_LENGTH) {
      return { value: allowed.slice(0, MAX_TAG_LENGTH), message: tagLengthMessage };
    }
    const message = !allowed && value.replace(/#/g, "") ? tagCharsMessage : null;
    return { value: allowed, message };
  }

  function handleTagKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // 엔터로도 확정(한글 조합 확정 Enter는 제외).
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      addTags([tagInput]);
      return;
    }
    // 빈 입력에서 Backspace: 입력칸 바로 앞 태그 삭제(수정 중이면 그 자리 앞) → 앞에 태그가 없으면 입력칸을 닫는다.
    if (event.key === "Backspace" && tagInput === "") {
      event.preventDefault();
      if (tagInputIndex > 0) {
        // 잔상은 지운 뒤 입력칸 바로 앞(같은 홀수 order, DOM상 입력칸보다 앞)에 둔다.
        const removedIndex = tagInputIndex - 1;
        const ghost = {
          id: ++tagGhostSeq.current,
          name: tags[removedIndex],
          order: removedIndex * 2 - 1,
        };
        setTagGhosts((prev) => [...prev, ghost]);
        tagLeave.leave(ghost.id, TAG_SHRINK_MS, () =>
          setTagGhosts((prev) => prev.filter((item) => item.id !== ghost.id)),
        );
        setTags((prev) =>
          prev.filter((_, index) => index !== tagInputIndex - 1),
        );
        if (editingTagIndex !== null) setEditingTagIndex(tagInputIndex - 1);
        return;
      }
      setTagInputOpen(false);
      setEditingTagIndex(null);
    }
  }

  // "#" 입력칸. 자리는 DOM 위치가 아니라 flex order로 잡는다(태그 = 2·index, 입력칸 = 그 앞 홀수) — 자리를 옮길
  // 때마다 다시 마운트되면 포커스가 풀려 키보드가 내려가기 때문. 줄 끝(새 태그)이면 남은 폭을 채워 탭 영역을 넓히고,
  // 태그 사이(제자리 수정)면 글자만큼만 차지해 뒤 태그가 다음 줄로 밀리지 않게 한다 — 같은 칸에 겹친 보이지 않는
  // 글자가 폭을 잡는다(input은 내용 폭 자동 조절이 없음).
  const tagInputIndex = editingTagIndex ?? tags.length;
  const isEditingInPlace = tagInputIndex < tags.length;
  const tagInputField = (
    <span
      className={cn(
        "flex items-center gap-1 text-body-s",
        !isEditingInPlace && "flex-1",
      )}
      style={{ order: tagInputIndex * 2 - 1 }}
    >
      <span
        aria-hidden
        className={cn(TAG_HASH_IDLE_CLASS, TAG_HASH_FOCUSED_CLASS)}
      >
        #
      </span>
      <span className={cn("grid", isEditingInPlace ? "min-w-[1ch]" : "flex-1")}>
        {isEditingInPlace && (
          <span
            aria-hidden
            className="invisible col-start-1 row-start-1 whitespace-pre"
          >
            {tagInput}
          </span>
        )}
        <input
          ref={tagInputRef}
          size={1}
          value={tagInput}
          onChange={(event) => handleTagChange(event.target.value)}
          onKeyDown={handleTagKeyDown}
          onBlur={handleTagBlur}
          aria-label="태그 입력"
          className={cn(
            "col-start-1 row-start-1 w-full text-body-s outline-none",
            isEditingInPlace ? "min-w-0" : "min-w-[80px]",
            TAG_INPUT_TEXT_CLASS,
            TEXTFIELD_CARET_CLASS,
          )}
        />
      </span>
    </span>
  );

  function closeScreen() {
    // 화면을 떠나므로 로컬 첨부(미리보기 object URL)를 정리한다. 서버 이미지는 지우지 않는다 — 수정 성공에서도
    // 불리므로 작성 취소만 requestClose에서 abandonAll로 지운다(#146).
    discardAll();
    // 네이티브 서브뷰(풀 웹뷰)면 CLOSE_SUBVIEW로 네이티브가 pop → 리스트 웹뷰로 복귀.
    if (isNativeBridgeAvailable()) {
      closeNativeSubview();
      return;
    }
    // 웹 단독: history가 있으면 뒤로, 없으면(딥링크 진입) 커뮤니티 목록으로.
    if (window.history.length > 1) {
      router.back();
      return;
    }
    router.push("/community");
  }

  /**
   * 등록·수정 성공 → 방금 그 글의 상세로(#157). 작성/수정 화면은 백스택에서 빠진다.
   *
   * 같은 웹뷰에서 replace하는 이유: 앱에서도 이 서브뷰가 그대로 상세가 되므로 상세 뒤로가기(closeDetail →
   * CLOSE_SUBVIEW)가 진입 화면으로 돌아가고, 브릿지 계약(서브뷰 교체)을 늘리지 않는다. 웹 단독도 히스토리
   * 한 칸을 교체해 같은 결과가 된다.
   *
   * 토스트는 상세가 뜬 뒤 상세가 띄운다(#325). 여기서 바로 띄우면 글쓰기 화면에서 한 박자 먼저 보이고,
   * 상세로 넘어가는 동안 아래 여백(댓글 입력 바)이 바뀌어 자리가 튄다.
   */
  function goToDetail(postId: number, toastMessage: string) {
    discardAll();
    enqueuePendingToast(toastMessage, { tone: "success" });
    // 상세는 동적 경로라 미리 받아 두지 않으면 loading.tsx 스켈레톤도 서버 응답을 기다린 뒤에야 뜬다 —
    // 그동안 이 화면의 등록 오버레이가 남는다. 이동 직전에 받아 두어 스켈레톤이 먼저 뜨게 한다(#486).
    const href = `/community/${postId}`;
    router.prefetch(href);
    router.replace(href);
  }

  /**
   * 상세 ⋮에서 연 수정의 성공 — 새 상세를 쌓으면 뒤로가기가 2번이 되므로 원래 상세로 돌아간다(#157).
   * 앱에선 이 웹뷰가 닫히며 토스트도 사라지므로, 문구와 갱신 신호를 남겨 상세가 소비·재조회하게 한다.
   */
  function returnToDetail(postId: number) {
    enqueuePendingToast(SUBMIT_TOAST.editDone, {
      tone: "success",
      action: { type: POST_EDITED_ACTION, postId },
    });
    closeScreen();
  }

  async function requestClose() {
    // 변경/작성 중일 때만 확인 — 수정 모드에서 변경이 없으면 다이얼로그 없이 즉시 닫는다(정책).
    if (isDirty) {
      const confirmed = await confirm(
        isEdit
          ? {
              title: "수정 취소",
              message: "변경한 내용은 저장되지 않아요.",
              cancelText: "계속 수정",
              confirmText: "나가기",
              destructive: true,
            }
          : {
              title: "작성 취소",
              message: "작성 중인 내용은 저장되지 않아요.",
              cancelText: "계속 작성",
              confirmText: "나가기",
              destructive: true,
            },
      );
      // 취소("계속 작성")면 화면을 유지한다 — CLOSE_SUBVIEW를 보내지 않는다.
      if (!confirmed) return;
    }
    // 등록하지 않고 나감(GA, #619) — 새 글만. 입력이 있었으면 이탈 확인의 "나가기"를 거친 것이다.
    if (!edit) {
      track("post_write_cancel", {
        from: entryFromRef.current,
        has_input: isDirty,
      });
    }
    // 작성 취소 — 올려 두고 글에 붙이지 않은 이미지를 서버에서 지운다(#146). 등록 · 수정 성공은 closeScreen만 거친다.
    abandonAll();
    closeScreen();
  }

  /**
   * 앱바 뒤로가기 — "한 단계 위로"를 한 곳에서 정한다(#144).
   *
   * 편집(크롭) 화면이 떠 있으면 편집 취소(미반영)로 소비하고, 수정 모드의 이미지 상세가 떠 있으면
   * 상세 닫기, 그다음이 작성 화면 이탈 가드(requestClose)다. 두 오버레이는 z-50으로 앱바(z-30)를
   * 덮어 평소엔 자체 닫기 버튼이 먼저 받지만, 키보드·보조기기로 앱바 버튼이 활성화되는 경로까지
   * 같은 규칙으로 묶어 둔다.
   * 이탈 가드에서 "계속 작성"을 고르면 CLOSE_SUBVIEW를 보내지 않아 화면이 유지된다.
   */
  function handleBack() {
    // 등록 · 수정 중에는 뒤로가기를 받지 않는다 — "나가기"를 골라도 글은 이미 올라가고 있어, 취소한 줄 알지만
    // 글은 올라가고 붙일 사진만 지워진다. 끝나면 성공은 화면을 떠나고 실패는 잠금이 풀린다.
    if (submittingRef.current) return;
    if (photoSheetOpen) {
      setPhotoSheetOpen(false);
      return;
    }
    if (competitionSheetOpen) {
      setCompetitionSheetOpen(false);
      return;
    }
    if (editingId !== null) {
      setEditingId(null);
      return;
    }
    if (viewerImageId !== null) {
      setViewerImageId(null);
      return;
    }
    void requestClose();
  }

  // 스와이프 백(#263): 쓰던 내용이 있거나 화면 안 시트·편집·상세가 떠 있으면 네이티브가 바로 닫지 않고
  // BACK_PRESSED로 넘긴다 → 앱바 뒤로가기와 같은 handleBack. 아무것도 없으면 스와이프로 바로 닫힌다.
  useNativeLeaveGuard(
    isDirty ||
      submitting ||
      photoSheetOpen ||
      competitionSheetOpen ||
      editingId !== null ||
      viewerImageId !== null,
    handleBack,
  );

  // 브라우저(앱 밖)에서 쓰는 중 창을 닫거나 새로고침하면 브라우저 기본 확인을 띄운다. 앱은 위 가드가 맡는다.
  useEffect(() => {
    if (!isDirty || isNativeBridgeAvailable()) return;
    function warnBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [isDirty]);

  /**
   * 사진 버튼: 3장이 차 있으면 토스트만(ensureRoom), 아니면 선택창을 띄운다.
   * 키보드가 떠 있으면 먼저 내린다 — 시트는 화면 바닥에 붙어서 키보드 뒤에 가려진다.
   */
  function openPhotoSheet() {
    if (!ensureRoom()) return;
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setPhotoSheetOpen(true);
  }

  /** 선택창 항목 탭 — 같은 탭 안에서 바로 피커를 연다(비동기 뒤면 웹뷰가 피커를 막는다). */
  function handlePhotoSource(source: PhotoSource) {
    setPhotoSheetOpen(false);
    pick(source);
  }

  /** 수정 모드 이미지 삭제(스트립 ✕). 상세는 스트립이 딤 뒤에 있어 여기서만 지운다. */
  function removeExistingImage(imageId: number) {
    thumbnailLeave.leave(
      String(imageId),
      THUMBNAIL_SHRINK_MS + THUMBNAIL_COLLAPSE_MS,
      () =>
        setExistingImages((prev) =>
          prev.filter((image) => image.id !== imageId),
        ),
    );
  }

  /**
   * 썸네일 칸 하나(li)의 모션 속성. 새로 붙은 장은 팝인, 지우는 장은 줄어든 뒤(shrink-out) 칸 폭과 뒤 간격을
   * 0으로 접어 옆 장이 미끄러져 오게 한다. 폭은 늘 64로 박아 두어야 0으로 가는 transition이 시작점을 잡는다.
   * 접기는 줄어들기가 끝난 뒤 시작하도록 delay를 준다. 나가는 중엔 탭(편집·재시도·✕)을 막는다.
   */
  function thumbnailMotion(key: string) {
    const leaving = thumbnailLeave.isLeaving(key);
    return {
      className: cn(
        "relative shrink-0 motion-safe:transition-[width,margin-right] motion-safe:duration-250 motion-safe:ease-smooth-out",
        leaving
          ? "pointer-events-none motion-safe:animate-shrink-out motion-safe:delay-220"
          : thumbnailPop.isPopping(key) && "motion-safe:animate-pop-in",
      ),
      style: {
        width: leaving ? 0 : THUMBNAIL_SIZE,
        marginRight: leaving ? -THUMBNAIL_GAP : 0,
      },
      onAnimationEnd: (event: AnimationEvent<HTMLLIElement>) => {
        if (event.target === event.currentTarget) thumbnailPop.onPopEnd(key);
      },
    };
  }

  /**
   * 썸네일 탭: 실패한 장은 재업로드(사진 정책), 업로드 중은 무시, 완료된 장만 편집 화면(FE 결정 2026-09-15).
   * 실패한 장을 편집하려면 먼저 재시도해 완료시켜야 한다. 크기를 못 읽은 장(디코드 실패)은 편집 불가.
   */
  function handleThumbnailTap(localId: string) {
    const target = attachments.find((item) => item.localId === localId);
    if (!target) return;
    if (target.status === "failed") {
      retry(localId);
      return;
    }
    if (target.status !== "done") return;
    if (target.sourceWidth > 0 && target.sourceHeight > 0) {
      setEditingId(localId);
    }
  }

  /**
   * 등록 탭 시 검사(정책): 화면 위에서부터 카테고리 → 제목 → 제목 최소 글자 수 순으로, 첫 번째
   * 미충족 항목의 안내와 그 칸(field)을 돌려준다(#303). 본문은 선택이라 보지 않는다(#589).
   * 최대(45/3000)는 maxLength가 입력 단계에서 막으므로 보지 않는다.
   */
  /** field는 오류 기록(#583)의 사전 값 — 제목이 비었음(title)과 짧음(title_short)을 나눈다. */
  function findValidationError(): {
    field: "category" | "title" | "title_short";
    message: string;
  } | null {
    if (categoryId === null) {
      return { field: "category", message: "카테고리를 선택해 주세요" };
    }
    if (visibleLength(title) === 0) {
      return { field: "title", message: "제목을 입력해 주세요" };
    }
    if (isTitleShort(title)) {
      return {
        field: "title_short",
        message: `제목을 ${TITLE_MIN_LENGTH}자 이상 입력해 주세요`,
      };
    }
    return null;
  }

  /**
   * 붙여넣기 초과 안내(정책): maxLength가 최대치까지만 반영하므로 잘리는지 여기서 미리 계산해 토스트만 띄운다.
   * 직접 타이핑은 한도에서 막히고 카운터가 red로 바뀔 뿐 토스트 없음 — onChange가 아닌 onPaste에만 거는 이유.
   */
  function notifyIfPasteOverflows(
    event: ClipboardEvent<HTMLTextAreaElement>,
    max: number,
    message: string,
  ) {
    const field = event.currentTarget;
    const pasted = event.clipboardData.getData("text");
    const selected = field.selectionEnd - field.selectionStart;
    if (field.value.length - selected + pasted.length > max) {
      toast.show(message, { tone: "warning" });
    }
  }

  async function submit() {
    if (submitting || submittingRef.current) return;
    // 입력 검사는 잠금보다 먼저 — 필수 입력이 비어 잠긴 상태여도 무엇이 빠졌는지는 알려야 한다(#303).
    const validationError = findValidationError();
    if (validationError !== null) {
      // 토스트는 나중 것이 이전 것을 덮는다(ToastProvider.show) — 연타해도 마지막 안내만 보인다.
      // 빠진 칸 안내는 노란 경고가 아니라 일반 안내(#397) — 쓰는 중인 사람에게 "틀렸다"가 아니라 "이것도 필요해요".
      // 안내 모양은 info지만 입력 검사에 걸린 것이라 오류 기록(#583)으로 센다.
      toast.show(validationError.message, {
        tone: "info",
        error: { type: "validation", field: validationError.field },
      });
      // 표시는 토스트가 말하는 칸에만 — 카테고리 안내인데 제목 카운터까지 빨개지면 어디를 고칠지 흐려진다.
      if (validationError.field === "category") {
        setCategoryNudge((turn) => turn + 1);
      }
      setTitleShort(
        validationError.field === "title" ||
          validationError.field === "title_short",
      );
      return;
    }
    // 단계별 시간 로그(#486) — 새 글만 잰다. 사진을 기다렸다 이어서 등록하면 첫 탭부터 이어 잰다.
    if (!edit) startWriteTiming();
    // 입력은 다 됐지만 사진이 아직 올라가는 중이면 알리고, 다 올라가면 이어서 등록한다(#390).
    if (!edit && !isUploadSettled) {
      if (hasUploadingImage) {
        submitAfterUploadRef.current = isDecoding
          ? WAIT_PICKED + attachmentKey
          : attachmentKey;
        toast.show(SUBMIT_TOAST.waitingUpload, { tone: "info" });
      } else {
        resetWriteTiming();
        toast.show(SUBMIT_TOAST.uploadFailed, {
          tone: "warning",
          error: { type: "upload", field: "photo" },
        });
      }
      return;
    }
    // 수정 내용이 없는 잠금 등은 지금처럼 조용히 무시한다.
    if (isSubmitLocked || categoryId === null) {
      resetWriteTiming();
      return;
    }
    submitAfterUploadRef.current = null;
    submittingRef.current = true;
    setSubmitting(true);
    // 확정되지 않은 입력 중인 태그는 등록 시 자동 확정(정책). setTags는 비동기라 전송 목록은 확정 결과를 그대로 쓴다.
    const finalTags = tagInput ? addTags([tagInput]) : tags;
    try {
      if (edit) {
        // 수정: 남긴 이미지 id·태그 전체를 보낸다(서버가 목록을 통째로 교체).
        await updatePost(edit.postId, {
          categoryId,
          title: title.trim(),
          // 다 지웠으면 ""를 보내 내용을 지운다(#589, backend#264 — 전에는 무시됐다).
          body: body.trim(),
          imageFileIdList: keptExistingImages.map((image) => image.id),
          tags: finalTags,
          // 서버는 보낸 값으로 바꾸고 생략·null이면 연결을 푼다 — 늘 다시 보낸다(#417).
          competitionId: submittedCompetitionId,
        });
        // 수정 성공 기록(GA, #619) — 화면을 떠나기 전에.
        track("post_edit", {
          content_id: contentIdOf("post", edit.postId),
          category: categoryParam(selectedCategory),
          from: entryFromRef.current,
        });
        // 목록/상세가 복귀 시 이 글을 다시 읽게 표시한다(제목·이미지가 바뀌었을 수 있음).
        markPostDirty(edit.postId);
        // 성공 경로는 잠금을 풀지 않는다 — 이동이 끝나기 전 연타로 중복 전송되는 것을 막는다(#157).
        if (edit.returnToDetail) {
          returnToDetail(edit.postId);
        } else {
          goToDetail(edit.postId, SUBMIT_TOAST.editDone);
        }
        return;
      }
      // 이미지는 고를 때 이미 ①②③을 마쳤고 isSubmitLocked가 전 장 done을 보장하므로 표시 순서 imageId를 그대로 보낸다.
      // ④ 게시글 생성.
      logWriteStep("글 생성 요청");
      const createInput = {
        categoryId,
        title: title.trim(),
        body: body.trim(),
        imageFileIdList,
        tags: finalTags,
        competitionId: linkedCompetitionId,
      };
      const attempt = resolveCreatePostAttempt(
        createAttemptRef.current,
        createPostFingerprint(createInput),
        () => crypto.randomUUID(),
      );
      createAttemptRef.current = attempt;
      const created = await createPost(createInput, attempt.key);
      // 만들어졌으니 키를 버린다 — 이어서 같은 내용을 새 글로 올리면 새 키다.
      createAttemptRef.current = null;
      // 여기 도달 = 생성 성공(2xx). created.id로 실제 추가 여부를 확인할 수 있다.
      console.info("[post-write] 게시글 생성 성공:", created);
      logWriteStep("글 생성 응답");
      expectDetailFor(created.id);
      // 목록이 복귀 시 첫 페이지를 다시 읽어 이 글을 앞에 붙이고 최상단으로 올린다(#38).
      // 성공했을 때만 남긴다 — 취소로 닫으면 목록은 아무것도 하지 않는다.
      markPostCreated(created.id);
      // 벨트가 없는 회원이면 상세에서 벨트를 묻는다(#275). 같은 웹뷰에서 상세로 바뀌므로 표시만 남긴다.
      markBeltPromptAfterPost(created.id);
      // 앱이 알림 권한 안내를 띄울지 정하게 알린다(#495). 생성 성공에서만 — 수정 · 실패는 보내지 않고,
      // 이어 열리는 상세는 보내지 않으므로 한 번 등록에 한 번이다.
      notifyContentCreated("POST");
      // 등록 성공 기록(GA, #619) — 상세로 바뀌기 전에. 제목 · 본문 · 태그 원문은 싣지 않고 개수 · 길이 구간만.
      track("post_create", {
        from: entryFromRef.current,
        category: categoryParam(selectedCategory),
        has_photo: imageFileIdList.length > 0,
        photo_count: imageFileIdList.length,
        tag_count: finalTags.length,
        has_competition: linkedCompetitionId !== null,
        competition_id:
          linkedCompetitionId === null
            ? undefined
            : contentIdOf("competition", linkedCompetitionId),
        competition_pick:
          linkedCompetitionId === null
            ? "none"
            : (competitionPickRef.current ?? "list"),
        body_len: bodyLengthBucket(body),
      });
      // 성공일 때만 떠난다(goToDetail이 로컬 미리보기까지 정리). 잠금은 유지 — 위 수정 성공과 같은 이유.
      // 이어 바뀌는 상세의 화면 기록에 "글 등록 직후"로 들어왔다고 남긴다(GA, #576).
      setNextScreenFrom("post_create");
      goToDetail(created.id, SUBMIT_TOAST.createDone);
    } catch (error) {
      // 실패 경로 — 절대 화면을 떠나지 않는다(입력 유지). 잠금은 여기서만 풀어 재시도할 수 있게 한다.
      resetWriteTiming();
      submittingRef.current = false;
      setSubmitting(false);
      console.error("[post-write] 게시글 저장 실패:", error);
      // 인증 만료(401)면 로그인 유도(브라우저는 앱 안내 창), 그 외(생성/수정 실패)는 재시도 안내.
      // 무효 토큰(A0006)은 갱신을 이미 맡겼다가 안 된 것이라 앱이 세션 만료로 정리한다 — 재시도 안내로 둔다.
      if (
        error instanceof WriteRequestError &&
        isLoginRequiredFailure(error.status, error.code)
      ) {
        promptLogin({ reason: "write" });
        return;
      }
      // 정지된 계정(403 U0017)은 다시 해도 막힌다 — 재시도 안내 대신 언제까지 막혔는지 알린다. 쓴 내용은 그대로 둔다.
      if (error instanceof WriteRequestError && error.suspension) {
        showAccountSuspended(toast, error.suspension);
        return;
      }
      // 작성 화면을 서버 TEMP 정리 주기보다 오래 켜 둬 첨부 id가 지워졌으면(C0000) 썸네일을 ↻로 되돌려
      // 기존 재시도 UX로 복구시킨다. 수정은 서버에 있던 이미지가 사라진 경우라 재업로드 대상이 없어 일반 실패로 둔다.
      if (
        !isEdit &&
        error instanceof WriteRequestError &&
        error.code === ApiErrorCode.IMAGE_FILE_NOT_FOUND
      ) {
        expireUploaded();
        toast.show(SUBMIT_TOAST.createImageExpired, {
          tone: "error",
          error: { type: "upload", code: error.code, field: "photo" },
        });
        return;
      }
      // 수정하는 사이 글이 지워졌으면(C0002 / 404 — 수정 화면 진입과 같은 기준) 다시 해도 안 된다 —
      // 없는 글 안내를 남기고 닫는다. 목록 · 상세는 돌아가 이 글을 다시 읽어 걷어낸다.
      // 404는 글 수정 요청에서 온 것만 — 사진 올리기 단계의 404로 쓰던 글을 잃고 닫히지 않게.
      if (
        edit &&
        error instanceof WriteRequestError &&
        (error.code === ApiErrorCode.BOARD_NOT_FOUND ||
          (error.status === 404 && error.message === "update-post failed"))
      ) {
        markPostDirty(edit.postId);
        enqueuePendingToast(SUBMIT_TOAST.editGone, {
          tone: "info",
          // 상세 ⋮에서 연 수정이면 돌아간 상세가 다시 읽어(없는 글) 스스로 닫히게 한다.
          ...(edit.returnToDetail
            ? { action: { type: POST_EDITED_ACTION, postId: edit.postId } }
            : {}),
        });
        closeScreen();
        return;
      }
      // 금칙어 거절(#504)은 다시 시도해도 같으니 재시도 안내 대신 표현을 고치라고 알린다. 수정도 같은 코드가 오면 같다.
      if (
        error instanceof WriteRequestError &&
        error.code === ApiErrorCode.FORBIDDEN_WORD
      ) {
        toast.show(SUBMIT_TOAST.forbiddenWord, {
          tone: "error",
          error: { code: error.code },
        });
        return;
      }
      // 요청 횟수 초과(429 R0020)도 여기로 온다 — 문구가 이미 "잠시 후 다시 시도해 주세요"라 따로 가르지 않는다.
      toast.show(isEdit ? SUBMIT_TOAST.editFailed : SUBMIT_TOAST.createFailed, {
        tone: "error",
        error:
          error instanceof WriteRequestError
            ? { status: error.status, code: error.code }
            : undefined,
      });
    }
  }

  return (
    // 키보드 위 '실제 보이는 영역'(visualViewport)에 핀되는 fixed 셸: 문서 전체 스크롤을 막고
    // (overflow-hidden) 헤더·하단 바를 고정, 가운데 본문만 내부 스크롤시킨다. dvh/fixed inset-0는 이
    // WKWebView에서 키보드가 떠도 즉시 안 줄어 하단 바가 키보드 뒤로 가려지므로, visualViewport top/height에
    // 직접 맞춰 하단 바를 항상 키보드 위에 떨어뜨린다.
    <div
      className="fixed left-0 right-0 mx-auto flex max-w-[var(--app-max-w)] flex-col overflow-hidden bg-[var(--bw-true-white)]"
      style={
        rect
          ? { top: rect.top, height: rect.height }
          : { top: 0, height: "100dvh" }
      }
    >
      {/* 앱바(디자인 2026-09-16): 좌우 16 — 공통 셸(좌우 8)을 className으로 덮어쓴다
          (cn이 tailwind-merge라 뒤 클래스가 이긴다). 셸의 safe-area top 패딩은 유지 — 웹뷰가 edge-to-edge라
          이 패딩이 없으면 앱바가 상태바와 겹친다. 높이는 셸과 같은 44(디자인 52에서 줄임, #678) — 앱 비상
          뒤로가기가 셸 뒤로가기 자리에 떠서, 바가 높으면 웹 뒤로가기로 바뀔 때 꺾쇠가 떨어진다. 셸의
          items-center 대신 위 정렬로 두고 각 요소가 자기 상단 마진을 가진다: 버튼 4(+36 = 40), 타이틀 5(+35 = 40).
          좌 뒤로가기(tint) · 가운데 "글쓰기"(Title 3 · header/text) · 우 등록(filled 체크). 두 아이콘 버튼 모두
          36 정사각 + radius 10 — 이미지 뷰어 닫기 버튼과 같은 tint 어휘.
          뒤로가기는 웹이 소유한다 — 이탈 가드(requestClose)는 웹 안에서 끝나고, 스와이프 백도 가드 중엔 handleBack으로 온다. */}
      <AppBarShell
        className="items-start px-4"
        style={{ height: APP_BAR_HEIGHT }}
      >
        {/* 뒤로가기는 글 상세·검색·앱 비상 뒤로가기와 같은 모양·가로 자리 — 바탕 없는 꺾쇠 24, 버튼 40을 좌 8에
            (셸 좌 16에서 -8) 두어 꺾쇠가 x 16에 온다. 세로는 등록 버튼(36)과 가운데를 맞춰 2 위에서 시작한다 —
            안전 영역 아래 2, 앱 비상 뒤로가기와 같은 자리. 누르는 자리만 사방 2씩 넓혀 44. */}
        {hydrated ? (
          <IconButton
            onClick={handleBack}
            aria-label="뒤로 가기"
            style={{ marginTop: APP_BAR_BUTTON_TOP - 2 }}
            className="relative -ml-2 before:absolute before:-inset-0.5 before:content-['']"
          >
            <BackArrowIcon size={24} />
          </IconButton>
        ) : null}

        {/* absolute의 top은 셸 패딩(safe-area) 안쪽이 아니라 셸 상단 기준이라 인셋을 더해야 상태바 아래로 온다. */}
        <h1
          style={{
            top: `calc(var(--safe-area-top) + ${APP_BAR_TITLE_TOP}px)`,
            height: APP_BAR_TITLE_HEIGHT,
          }}
          className="pointer-events-none absolute left-1/2 flex -translate-x-1/2 items-center whitespace-nowrap text-title-3 text-header-text"
        >
          {isEdit ? "글 수정" : "글쓰기"}
        </h1>

        <button
          type="button"
          onClick={() => void submit()}
          // 네이티브 disabled는 onClick 자체가 안 불려 빠진 항목을 안내할 수 없으므로 aria-disabled로 상태만
          // 전달한다(#303 — 수정 모드 사진 버튼 #154와 같은 방식). 중복 전송은 submit의 submitting 검사가 막는다.
          aria-disabled={looksDisabled || submitting}
          aria-busy={submitting}
          aria-label={isEdit ? "완료" : "등록"}
          style={{
            width: APP_BAR_BUTTON_SIZE,
            height: APP_BAR_BUTTON_SIZE,
            marginTop: APP_BAR_BUTTON_TOP,
          }}
          className={cn(
            "relative ml-auto inline-flex items-center justify-center rounded-10 transition-colors before:absolute before:-inset-1 before:content-['']",
            // 작성은 늘 브랜드 채움(#397) — 비활성처럼 보이면 "왜 안 눌리지"가 되므로 눌리게 두고, 빠진 항목은 탭 시 안내.
            // 수정은 바꾼 게 없을 때만 비활성 채움(저장할 것이 없다는 뜻).
            looksDisabled
              ? "bg-button-filled-disabled-bg text-button-filled-disabled-text"
              : "bg-button-filled-default-bg text-button-filled-default-text active:bg-button-filled-pressed-bg",
          )}
        >
          <CheckIcon size={24} />
        </button>
      </AppBarShell>

      {/* 카테고리 선택: 헤더 바로 아래 가로 스크롤 칩(필수값 — 미선택으로 등록을 누르면 칩 줄이 흔들린다, #303). 목록은 서버(GET
          /board/category)에서 라우트가 읽어 넘긴다. 디자인(2026-09-16): 라벨 Button S · chip/default/text,
          비선택 = 투명 배경 + 1px #CECFD1, 선택 = chip/selected/bg(#EDEFF0) + 1px #292A2E, 텍스트는 둘 다
          chip/default/text. 좌우 16(px-4)·좌우 패딩 12(px-3)·칩 간격 8(gap-2), 넘치면 가로 스크롤(스크롤바
          숨김). 스크롤 영역 밖(shrink-0)에 둬 본문을 아래로 길게 내려도 항상 헤더 아래 고정. */}
      {/* 빠진 채로 등록을 누르면 칩 줄이 옆으로 살짝 한 번 흔들린다(#397). 가로 스크롤 칸(바깥)이 아니라 칩 묶음(안쪽)을
          흔든다 — 스크롤 위치는 그대로 두고 보이는 칩만 움직인다. */}
      {/* 하나를 고르면 나머지 칩은 제자리에서 옅어지고 고른 칩이 줄 맨 앞으로 미끄러진다(500ms). 칩 간격(8)은 칩마다 오른쪽에 붙인다.
          '대회'면 그 옆 남은 폭에 대회 고르기 칸(#367)이 들어와 위쪽이 한 줄로 끝난다. */}
      <div
        ref={categoryRowRef}
        className="shrink-0 overflow-x-auto px-4 pt-5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div
          ref={categoryGroupRef}
          role="group"
          aria-label="카테고리 (필수)"
          className={cn(
            "relative flex items-center",
            categoryCollapsed ? "w-full" : "w-max",
            categoryNudge > 0 &&
              (categoryNudge % 2 === 1
                ? "motion-safe:animate-nudge-x"
                : "motion-safe:animate-nudge-x-alt"),
          )}
        >
          {categories.map((category) => {
            const selected = category.id === categoryId;
            const folded = categoryCollapsed && !selected;
            return (
              // 접힌 칩은 줄에서 빠진다 — 옅어지는 동안만 제자리에 띄워 둔다(자리는 pickCategory 움직임이 잡는다).
              // 고른 칩은 옅어지는 칩 위로 지나가게 위에 그린다.
              <div
                key={category.id}
                data-fold-item={category.id}
                inert={folded}
                className={cn(
                  "flex shrink-0 origin-left pr-2",
                  selected && "relative z-10",
                  folded &&
                    (foldExit === "chips"
                      ? "pointer-events-none absolute"
                      : "hidden"),
                )}
              >
                <Chip
                  selected={selected}
                  data-selected={selected || undefined}
                  data-category-id={category.id}
                  // 하나만 고르는 줄이라 테두리 대신 면으로 — 안 고른 칩은 옅은 회색, 고른 칩은 옅은 파랑 + 파랑 글자.
                  // (테두리 칩은 대회 필터처럼 여러 개를 켜는 옵션으로 읽혔다.)
                  tone="tint"
                  data-ga="category_chip"
                  onClick={() => pickCategory(category.id)}
                  aria-pressed={selected}
                >
                  {category.name}
                  {/* 접혀 혼자 남은 칩 — 눌러서 다시 고를 수 있다는 작은 ▾(누르면 풀리고 전부 펼쳐진다).
                      칩 폭은 처음부터 ▾까지 잡고, 모양은 칩이 거의 자리 잡은 뒤 나타난다. */}
                  {selected && categoryCollapsed ? (
                    <ChevronDownIcon
                      size={14}
                      className={cn("-mr-0.5 ml-0.5", FOLD_ENTER_CLASS)}
                    />
                  ) : null}
                </Chip>
              </div>
            );
          })}
          {competitionPicker &&
          ((categoryCollapsed && competitionCategorySelected) ||
            foldExit === "picker") ? (
            // 들어올 때는 칩이 자리 잡은 뒤 옆에서 밀려 나오고, 펼칠 때는 제자리에 띄운 채 옅어진다.
            // 채움은 backwards — 끝난 뒤 transform이 남으면 안쪽 바텀시트(fixed)가 이 칸 기준으로 그려져 칸 안에 갇힌다.
            <div
              data-fold-item="picker"
              inert={!categoryCollapsed}
              className={cn(
                "[--tab-shift:12px]",
                categoryCollapsed
                  ? cn("min-w-0 flex-1", FOLD_ENTER_CLASS)
                  : "pointer-events-none absolute",
              )}
            >
              <CompetitionPicker
                options={competitionPicker.options}
                value={competitionId}
                onChange={changeCompetition}
                currentYear={competitionPicker.currentYear}
                open={competitionSheetOpen}
                onOpenChange={setCompetitionSheetOpen}
              />
            </div>
          ) : null}
        </div>
      </div>

      {/* 넘겨받은 이번 주 써 볼 주제(#588 — 홈의 '이 주제로 쓰기'). 제목에 넣지 않고 위에 보여 주기만 한다.
          그 주제의 카테고리를 고르고 있을 때만 — 다른 카테고리로 바꾸면 맞지 않는 주제가 남지 않게 숨는다. */}
      {topic ? (
        <div className="shrink-0 px-4 pt-3">
          <WeeklyTopic topic={topic} />
        </div>
      ) : null}

      {/* 본문 영역: 제목 → 본문 → 태그 → 안내문이 한 덩어리로 스크롤된다(main 내부 스크롤).
          제목·본문 textarea는 자동으로 자라므로 스크롤은 이 main에서만 일어난다. */}
      {/* 위 16px은 옅게 사라지게(mask) — 긴 본문을 내려 읽을 때 제목·본문 글자가 칩 줄 아래에서 칼로 자른 듯
          잘려 보이지 않게(#397). 맨 위에선 제목 위 여백(24) 안이라 글자에 닿지 않는다.
          제목·본문 textarea는 shrink-0 — 세로 flex 안이라 줄어들 수 있으면 main을 넘치는 대신 칸 자체가 눌려
          글이 칸 안에서 잘리고(제목 잘림) main은 스크롤되지 않았다(#397 "본문 스크롤이 안 먹는 느낌"의 원인). */}
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 pb-6 [-webkit-mask-image:linear-gradient(to_bottom,transparent,black_16px)] [mask-image:linear-gradient(to_bottom,transparent,black_16px)]">
        {/* 제목: Display 1(30 · 행간 Auto → 40 고정 · 600), 여러 줄 허용(45자). 카테고리↔제목 간격 24(mt-6).
            색 textfield_display/filled/text, 플레이스홀더 default/placeholder-text, 커서 cursor(브랜드).
            첫 진입 시 제목에 자동 포커스 → 바로 타이핑 시작(정책). 키보드가 함께 올라오려면 WKWebView가
            사용자 제스처 없는 focus를 허용해야 한다(keyboardDisplayRequiresUserAction = false).
            FIXME: 앱에서 진입 시 키보드가 안 뜨면 iOS 쪽 위 설정 확인 — 웹에서는 autoFocus 이상 할 수 없다. */}
        <textarea
          ref={titleRef}
          // 수정은 기존 내용을 읽는 것부터라 자동 포커스(키보드)를 띄우지 않는다.
          autoFocus={!isEdit}
          value={title}
          onChange={(event) => handleTitleChange(event.target.value)}
          onKeyDown={handleTitleKeyDown}
          onPaste={(event) =>
            notifyIfPasteOverflows(
              event,
              TITLE_MAX_LENGTH,
              `제목은 ${TITLE_MAX_LENGTH}자까지 입력할 수 있어요`,
            )
          }
          maxLength={TITLE_MAX_LENGTH}
          rows={1}
          placeholder="제목을 입력해 주세요"
          aria-label="제목"
          className={cn(
            "mt-6 w-full shrink-0 resize-none overflow-hidden text-display-1 outline-none",
            TEXTFIELD_TEXT_CLASS,
            TEXTFIELD_PLACEHOLDER_CLASS,
            TEXTFIELD_CARET_CLASS,
          )}
        />
        {/* 짧다고 막힌 동안은 판정과 같은 기준(보이는 글자 수)으로 센다 — 원문으로 세면 공백 · 보이지 않는 글자 때문에
            "3/45"인데 짧다고 빨갛게 보였다. 풀리면 다시 원문 길이(maxLength와 같은 기준)다. */}
        <CharCounter
          length={titleShort ? visibleLength(title) : title.length}
          max={TITLE_MAX_LENGTH}
          error={titleShort}
        />

        {/* 본문: Title 1(22 · 행간 Auto → 32 고정 · 600), 3,000자(#521). 제목 카운터 아래 24(mt-6). 색·커서는 제목과 동일. */}
        <textarea
          ref={bodyRef}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          onPaste={(event) =>
            notifyIfPasteOverflows(
              event,
              BODY_MAX_LENGTH,
              `내용은 ${BODY_MAX_LENGTH.toLocaleString("ko-KR")}자까지 입력할 수 있어요`,
            )
          }
          maxLength={BODY_MAX_LENGTH}
          rows={1}
          // 내용은 선택(#589)이지만 안내 문구는 제목 칸과 같은 어미로 맞춘다(제목만으로 등록 가능).
          placeholder="내용을 입력해 주세요"
          aria-label="내용 (선택)"
          className={cn(
            "mt-6 w-full shrink-0 resize-none overflow-hidden text-title-1 outline-none",
            TEXTFIELD_TEXT_CLASS,
            TEXTFIELD_PLACEHOLDER_CLASS,
            TEXTFIELD_CARET_CLASS,
          )}
        />
        <CharCounter length={body.length} max={BODY_MAX_LENGTH} />

        {/* 태그 입력줄: 본문 아래(사진 스트립은 하단 툴바 위 고정으로 옮김 — 디자인 2026-09-17). 태그가 없어도 줄은 항상
            있고(정책 2026-09-28, #153), 입력칸이 닫혀 있으면 회색 "#" 버튼이 진입점이다. 그 "#"이나 하단 "태그" 버튼으로 열면
            "#"이 자동으로 앞에 붙은 입력칸이 나타난다(사용자는 태그명만 친다). 스페이스/엔터로 확정 → 다음 "#"이
            자동 생성되며, 확정 태그는 "# 이름"(브랜드 텍스트 컬러) — 탭하면 그 자리에서 입력칸으로 바뀌어 수정한다.
            입력칸을 벗어나면(blur) 입력 중이던 글자는 확정, 0글자면 취소되고 회색 "#" 버튼으로 돌아간다.
            3개(최대)를 채우면 입력칸이 닫히고 회색 "#"도 숨는다(#162).
            "#"은 포커스 중 hash-text(#292A2E), 아니면 placeholder-text(#9C9EA6); 입력 텍스트는 hash-text, 커서는
            다른 입력칸과 같은 브랜드색. 상단 여백 24(디자인 2026-09-17), 아래 안내문과도 24. 태그·입력 간격 8. */}
        <div className="group mt-6 flex flex-wrap items-center gap-2">
          {tags.map((tag, index) => (
            <button
              key={tag}
              type="button"
              data-ga="tag_edit"
              onClick={() => editTag(tag)}
              onAnimationEnd={() => tagPop.onPopEnd(tag)}
              aria-label={`태그 ${tag} 수정`}
              className={cn(
                "text-body-s",
                TAG_TEXT_CLASS,
                tagPop.isPopping(tag) && "motion-safe:animate-pop-in",
              )}
              style={{ order: index * 2 }}
            >
              # {tag}
            </button>
          ))}
          {/* Backspace로 지운 태그의 잔상 — 줄어들며 사라진 뒤 빠진다. 입력칸보다 DOM상 앞이라 같은 order에서 앞에 선다. */}
          {tagGhosts.map((ghost) => (
            <span
              key={`ghost-${ghost.id}`}
              aria-hidden
              className={cn(
                "pointer-events-none text-body-s motion-safe:animate-shrink-out",
                TAG_TEXT_CLASS,
              )}
              style={{ order: ghost.order }}
            >
              # {ghost.name}
            </span>
          ))}
          {tagInputOpen
            ? tagInputField
            : !isTagFull && (
                // 닫힌 상태의 진입점. 입력칸의 "#"과 같은 자리·색이라 열고 닫을 때 줄이 흔들리지 않는다.
                <button
                  type="button"
                  data-ga="tag_add"
                  onClick={focusTagInput}
                  aria-label="태그 추가"
                  className={cn("text-body-s", TAG_HASH_IDLE_CLASS)}
                  style={{ order: tags.length * 2 }}
                >
                  #
                </button>
              )}
        </div>

        {/* 안내문: 디자인 Label S(12 · Auto) · Cool gray/200, 상단 여백 24. 코드 타이포 스케일의 Label S는 10이라
            (globals.css) 12 렌더가 같은 Label M(12/16/500)을 쓴다. "커뮤니티 운영정책"은 밑줄(디자인) 링크(#176) —
            쓰던 글을 두고 연다: 앱은 서브뷰로 위에 쌓고(뒤로 앱바, 이 화면은 그대로), 브라우저는 새 탭. */}
        {/* 앞에 작은 안내(i) 아이콘(#397), 글자·아이콘 모두 한 단계 옅게(QUIET). */}
        <p
          className={cn(
            "mt-6 flex items-center gap-1 text-label-m",
            QUIET_TEXT_CLASS,
          )}
        >
          <InfoIcon size={NOTICE_ICON_SIZE} className="shrink-0" />
          <span>
            <a
              href={COMMUNITY_GUIDELINES_PATH}
              target="_blank"
              rel="noopener noreferrer"
              data-ga="community_guidelines"
              onClick={openCommunityGuidelines}
              className="underline"
            >
              커뮤니티 운영정책
            </a>
            을 어기면 삭제될 수 있어요.
          </span>
        </p>
      </main>

      {/* 하단 고정 스택: [편집 유도 안내] → [썸네일 컨테이너 96] → [툴바 48]. 셸의 마지막 자식이라 항상 바닥에 붙는다.
          키보드가 떠도 썸네일 컨테이너는 그대로 보인다(#426, 디자인 2026-11-12 — 입력 중에도 첨부 사진이 보이게.
          2026-09-17의 '키보드 중엔 숨김'을 대체). 셸이 visualViewport에 맞춰 줄어들고 본문 영역(main)이 남는 높이를
          흡수하므로 [썸네일 96 + 툴바 48]만 키보드 위에 붙는다. 키보드 중엔 compact를 위해 편집 유도 안내 줄만 뺀다.
          단 키보드 위 보이는 높이가 THUMBNAILS_WITH_KEYBOARD_MIN_HEIGHT 미만(가로 화면 등)이면 썸네일까지 넣으면 툴바가
          키보드 뒤로 밀리므로 그때만 예전처럼 썸네일을 숨긴다.
          편집 유도 안내: 상단 4 · 줄 높이 14 · 아래 0 → 노출 시 썸네일 컨테이너 위로 18 추가(디자인 2026-09-28).
          Label M(12)의 크기·굵기는 그대로 두고 행간만 14로 덮는다 — 14 행간은 여기뿐이라 타이포 토큰은 두지 않는다.
          썸네일: 64 · radius 16 · 간격 12 · 컨테이너 상하좌우 여백 16 · 가로 스크롤. ✕는 24 원, 모서리에서 8 삐져나옴
          (여백 16 안이라 잘리지 않음). 상태 표시(정책): 업로드 중 = dim 40% + 로딩 아이콘 회전, 실패 = dim + ↻(탭 = 재업로드),
          완료 = 원본, 탭 = 크롭 편집기. 수정 모드는 등록 이미지 삭제만, 탭 = 보기 전용 상세.
          하단 툴바(높이 48): 사진·태그 입력 보조 액션 전용.
          디자인은 구분선 없이 두 액션을 좌·우 절반에 각각 가운데 정렬하고, 아이콘·텍스트를 한 색(툴바 text)으로 —
          아이콘은 currentColor를 상속받으므로 버튼에만 색을 준다. 텍스트 Body S(14).
          평소엔 safe-area bottom(홈 인디케이터)까지 칠하지만, 키보드가 떠 있는 동안엔 그 영역이 키보드에
          가려 의미가 없으므로 패딩을 0으로 줘 바를 키보드에 딱 붙인다(overlay 모드의 잔여 여백 제거). */}
      <div
        className={cn(
          "shrink-0 bg-[var(--bw-true-white)]",
          rect?.keyboardOpen ? "pb-0" : "pb-[var(--safe-area-bottom)]",
        )}
      >
        {hasThumbnails &&
        (!rect?.keyboardOpen ||
          rect.height >= THUMBNAILS_WITH_KEYBOARD_MIN_HEIGHT) ? (
          <>
            {!isEdit && hasOutOfAspect && !rect?.keyboardOpen ? (
              <p
                className={cn(
                  "px-4 pt-1 text-label-m leading-3.5",
                  NOTICE_TEXT_CLASS,
                )}
              >
                비율이 긴 사진은 일부만 보여요. 사진을 탭해 보일 영역을
                정해보세요.
              </p>
            ) : null}
            <ul
              style={{ height: THUMBNAIL_STRIP_HEIGHT }}
              className="flex items-center gap-3 overflow-x-auto px-4 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {isEdit
                ? existingImages.map((image) => (
                    <li key={image.id} {...thumbnailMotion(String(image.id))}>
                      <button
                        type="button"
                        data-ga="photo_open"
                        onClick={() => setViewerImageId(image.id)}
                        aria-label="이미지 상세 보기"
                        style={{
                          width: THUMBNAIL_SIZE,
                          height: THUMBNAIL_SIZE,
                        }}
                        className={cn(
                          "relative block overflow-hidden rounded-2xl",
                          IMAGE_OUTLINE_CLASS,
                        )}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={image.imageUrl}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      </button>
                      <ThumbnailRemoveButton
                        label="이미지 삭제"
                        onClick={() => removeExistingImage(image.id)}
                      />
                    </li>
                  ))
                : attachments.map((image) => {
                    const isFailed = image.status === "failed";
                    const isUploading = image.status === "uploading";
                    return (
                      <li
                        key={image.localId}
                        {...thumbnailMotion(image.localId)}
                      >
                        <button
                          type="button"
                          data-ga="photo_thumbnail"
                          onClick={() => handleThumbnailTap(image.localId)}
                          aria-label={
                            isFailed
                              ? "업로드 실패한 이미지 다시 올리기"
                              : isUploading
                                ? "이미지 업로드 중"
                                : "첨부 이미지 편집"
                          }
                          aria-busy={isUploading}
                          style={{
                            width: THUMBNAIL_SIZE,
                            height: THUMBNAIL_SIZE,
                          }}
                          className={cn(
                            "relative block overflow-hidden rounded-2xl",
                            IMAGE_OUTLINE_CLASS,
                          )}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={image.preview}
                            alt=""
                            style={{
                              width: THUMBNAIL_SIZE,
                              height: THUMBNAIL_SIZE,
                            }}
                            className="object-cover"
                          />
                          {image.status !== "done" ? (
                            <span className="absolute inset-0 flex items-center justify-center bg-image-dim-overlay text-image-status-icon">
                              {isFailed ? (
                                <RetryIcon size={THUMBNAIL_STATUS_SIZE} />
                              ) : (
                                <LoadingIcon
                                  size={THUMBNAIL_STATUS_SIZE}
                                  className="motion-safe:animate-spin motion-reduce:animate-pulse"
                                />
                              )}
                            </span>
                          ) : null}
                        </button>
                        <ThumbnailRemoveButton
                          label="첨부 이미지 삭제"
                          onClick={() =>
                            thumbnailLeave.leave(
                              image.localId,
                              THUMBNAIL_SHRINK_MS + THUMBNAIL_COLLAPSE_MS,
                              () => remove(image.localId),
                            )
                          }
                        />
                      </li>
                    );
                  })}
            </ul>
          </>
        ) : null}
        {/* 툴바(#397): 화면 절반씩 차지하던 큰 두 칸 대신 왼쪽에 작은 둥근 버튼 둘(높이 32 · 옅은 면 · 아이콘 18 ·
            Label M). 상세 화면의 댓글쓰기·좋아요 버튼과 같은 면 어휘. */}
        <div
          className="flex items-center gap-2 px-4"
          style={{ height: TOOLBAR_HEIGHT }}
        >
          {/* 숨겨진 표준 file input 둘 — 웹뷰가 네이티브 피커를 열고 File을 돌려준다. 사진 선택창의 항목 탭이
              click()으로 연다(항목 탭 = 사용자 제스처, #250).
              앨범: 남은 슬롯이 1장이면 단일 선택으로 전환 → 마지막 한 장에서 초과 선택→잘림을 줄인다.
              (웹 표준상 "최대 N장" 지정은 불가 — 2장 이상 남았을 때의 초과분은 훅이 잘라내고 토스트)
              capture가 없는 input은 iOS가 시스템 메뉴(보관함/사진 찍기/파일 선택)를 한 번 더 띄운다 → 앱이 PICK_PHOTOS를
              지원하면 앨범 input은 쓰지 않고 네이티브 사진 선택 화면을 연다(#264, use-image-attachments pick).
              이 input은 브라우저·구버전 앱용 폴백이다.
              촬영: capture로 메뉴 없이 바로 카메라. 한 번에 한 장이라 multiple은 두지 않는다. */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple={remaining > 1}
            onChange={onFileChange}
            className="hidden"
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={onFileChange}
            className="hidden"
          />
          {/* 사진 첨부(최대 MAX_IMAGES장). 한도에 닿아도 비활성이 아니라 탭 시 토스트(정책, pick 안에서) —
              고르는 즉시 장별로 CDN 업로드가 시작된다.
              수정 모드는 추가 불가 — 비활성처럼 보이되 탭하면 이유를 토스트로 알린다(#154). 네이티브 disabled는
              onClick 자체가 안 불려 안내를 못 띄우므로 aria-disabled로 상태만 전달한다. */}
          <button
            type="button"
            data-ga="photo_add"
            onClick={
              isEdit
                ? () =>
                    toast.show(EDIT_PHOTO_UNAVAILABLE_MESSAGE, {
                      tone: "warning",
                    })
                : openPhotoSheet
            }
            aria-disabled={isEdit}
            aria-label={
              isEdit ? "사진 추가 불가" : `사진 첨부 (최대 ${MAX_IMAGES}장)`
            }
            className={cn(
              TOOLBAR_PILL_CLASS,
              TOOLBAR_TEXT_CLASS,
              // 수정 모드(비활성처럼 보임)는 눌림 면을 두지 않는다.
              !isEdit && SURFACE_PRESS,
            )}
          >
            <ImageIcon
              size={TOOLBAR_ICON_SIZE}
              className={isEdit ? TOOLBAR_ICON_DISABLED_CLASS : undefined}
            />
            <span
              className={cn(
                "text-label-m",
                isEdit && TOOLBAR_TEXT_DISABLED_CLASS,
              )}
            >
              사진
            </span>
          </button>
          {/* 탭하면 본문 아래 "# 태그" 입력칸으로 포커스(필요하면 그 줄이 보이게 스크롤). 3개면 토스트만(#162). */}
          <button
            type="button"
            data-ga="tag_add"
            onClick={focusTagInput}
            className={cn(
              TOOLBAR_PILL_CLASS,
              TOOLBAR_TEXT_CLASS,
              SURFACE_PRESS,
            )}
          >
            {/* 본문 아래 태그 줄이 "#"으로 쓰이므로 같은 기호로 통일(#397, 예전엔 꼬리표 모양). */}
            <HashIcon size={TOOLBAR_ICON_SIZE} />
            <span className="text-label-m">태그</span>
          </button>
        </div>
      </div>

      {/* 등록 진행 오버레이 — 게시글 생성 중(submitting) 전 영역을 덮어 입력/버튼 재탭을 막고
          (overlay가 포인터 이벤트를 가로챔) 중앙 스피너로 진행을 알린다. 앱바(z-30)까지 덮도록 z-50.
          스피너 색은 Color/Blue/600 — interactive/primary-pressed 토큰. 바탕은 surface/container 60%(다크에서도 화면 바탕을 따른다).
          켜질 때 옅게 나타난다(200ms). */}
      {submitting ? (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center bg-surface-container/60 motion-safe:animate-fade-in"
          role="status"
          aria-live="polite"
          aria-label="게시글 등록 중"
        >
          <span className="h-8 w-8 rounded-full motion-safe:animate-spin motion-reduce:animate-pulse border-[3px] border-interactive-primary-pressed border-t-transparent" />
        </div>
      ) : null}

      {/* 이미지 편집(크롭) — 썸네일 탭으로 열림. 완료 시 크롭본으로 교체 + 재업로드, 취소는 미반영.
          key로 장이 바뀌면 새로 마운트해 이전 장의 배치가 남지 않게 한다. */}
      {editing ? (
        <PostImageCropEditor
          key={editing.localId}
          source={editing.source}
          sourceWidth={editing.sourceWidth}
          sourceHeight={editing.sourceHeight}
          initialCrop={editing.crop}
          onCancel={() => setEditingId(null)}
          onDone={(file, crop) => {
            replaceFile(editing.localId, file, crop);
            setEditingId(null);
          }}
        />
      ) : null}

      {/* 수정 모드 이미지 상세(보기 전용) — 썸네일 탭으로 열려 그 한 장만 보여준다. */}
      {viewerImage ? (
        <PostEditImageViewer
          image={viewerImage}
          onClose={() => setViewerImageId(null)}
        />
      ) : null}

      {/* 사진 선택창 — 앱에서도 웹이 그린다(PhotoSourceSheet 주석 참고). 수정 모드는 사진 추가가 없어 열리지 않는다. */}
      <PhotoSourceSheet
        open={photoSheetOpen}
        onDismiss={() => setPhotoSheetOpen(false)}
        onSelect={handlePhotoSource}
      />

      {/* 작성 이탈 가드(웹 단독 폴백 전용 — 앱에서는 네이티브가 그린다) */}
      {dialog}
    </div>
  );
}

/** 제목 최소 글자 수 미달 — 등록 검사(findValidationError)와 카운터 오류 색(#251)이 같은 기준을 쓴다. */
function isTitleShort(title: string): boolean {
  return visibleLength(title) < TITLE_MIN_LENGTH;
}

/** 보이지 않는 글자(INVISIBLE_CHARS_PATTERN)와 앞뒤 공백을 뺀 글자 수 — 제목이 비었는지·짧은지의 기준. */
function visibleLength(text: string): number {
  return text.replace(INVISIBLE_CHARS_PATTERN, "").trim().length;
}

/**
 * 썸네일 우상단 삭제(✕) 버튼 — 24 원, 모서리에서 8 삐져나옴, 아이콘 16. 작성(첨부)·수정(등록 이미지) 공용.
 * 확인 없이 즉시 삭제(정책).
 */
function ThumbnailRemoveButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-ga="photo_remove"
      onClick={onClick}
      aria-label={label}
      style={{
        width: THUMBNAIL_REMOVE_SIZE,
        height: THUMBNAIL_REMOVE_SIZE,
        top: -THUMBNAIL_REMOVE_OVERHANG,
        right: -THUMBNAIL_REMOVE_OVERHANG,
      }}
      className={cn(
        "absolute inline-flex items-center justify-center rounded-full text-image-delete-icon",
        THUMBNAIL_REMOVE_BG_CLASS,
        // 보이는 원(24)은 두고 누르는 영역만 사방 10씩 보이지 않게 넓혀 44를 만든다 — 옆 사진(편집)을 잘못 누르지 않게.
        "before:absolute before:-inset-2.5 before:content-['']",
        // 눌림: 바탕(surface/secondary)이 짝인 pressed로 한 단계 진해진다.
        "motion-safe:transition-colors motion-safe:duration-120 active:bg-surface-secondary-pressed",
      )}
    >
      <CloseIcon size={THUMBNAIL_REMOVE_ICON_SIZE} />
    </button>
  );
}

/**
 * 글자 수 카운터(n/max) — 자신이 세는 입력칸 바로 아래 우측, 상단 여백 2, 항상 노출(정책).
 * 디자인 Label S(12 · Auto) · textfield_display/counter-text — 코드 스케일의 Label S는 10이라 12 렌더가 같은
 * Label M을 쓴다. 한도에 닿으면 counter-text-limit(error)로 바꿔 "더 못 치는 이유"를 즉시 알린다
 * (maxLength가 조용히 입력을 막는 걸 보완).
 * error: 최소 글자 수 미달로 등록이 막힌 칸(#251) — 같은 오류 색으로 "이 칸이 짧다"를 알린다.
 */
function CharCounter({
  length,
  max,
  error = false,
}: {
  length: number;
  max: number;
  error?: boolean;
}) {
  return (
    <span
      className={cn(
        "mt-0.5 text-right text-label-m tabular-nums",
        error || length >= max ? COUNTER_LIMIT_CLASS : COUNTER_TEXT_CLASS,
      )}
    >
      {length}/{max}
    </span>
  );
}
