import type { Competition } from "@/features/competition/domain/competition";
/**
 * 커뮤니티 게시글 상세 도메인 타입.
 *
 * 업스트림: GET /board/{id} (게시글 단건 조회) 응답 계약.
 * 프레임워크/인프라에 의존하지 않는 순수 타입만 둔다. (DTO → 이 타입 매핑은 infrastructure가 담당)
 */

import type { Belt } from "@/features/community/domain/belt";

export type PostAuthor = {
  /** 작성자 식별자. 단건 조회 응답에 노출되면 매핑, 없으면 0. */
  userId: number;
  nickname: string;
  avatarUrl?: string | null;
  /** 벨트·그랄(#265). 서버가 아직 주지 않는다 — 없으면 벨트 없는 기존 아바타를 그린다. */
  belt?: Belt | null;
  /** 관장·사범 인증 회원인지(#272). 서버가 아직 주지 않는다 — 없으면 배지를 그리지 않는다. */
  isCoach?: boolean;
  /** 운영자 계정인지(#595). 닉네임 옆에 '운영자' 배지를 붙인다. 없으면 false로 본다. */
  isOperator?: boolean;
};

export type PostImage = {
  id: number;
  imageUrl: string;
};

export type PostCounts = {
  /** commentCount */
  comments: number;
  /** likeCount */
  likes: number;
  /** saveCount(저장/북마크 수). */
  saves?: number;
};

/**
 * 게시글에 대한 "내" 상태.
 *
 * FeedCard의 controlled 패턴과 동일 철학 — 상태는 상위(서버에서 주입)가 소유하고,
 * 액션바는 표현만 한 뒤 토글 결과를 콜백으로 위임한다.
 * 비로그인 조회 시 false로 내려온다.
 */
export type PostViewerState = {
  /** isLiked */
  liked: boolean;
  /** isSaved (저장 = 북마크) */
  bookmarked: boolean;
  /** isCommented (내가 댓글을 남겼는지) */
  commented: boolean;
  /** 작성자 본인 여부 — ⋮ 메뉴의 수정/삭제 노출을 결정. */
  isOwner: boolean;
};

export type PostDetail = {
  id: number;
  categoryId: number;
  categoryName: string;
  author: PostAuthor;
  title: string;
  body: string;
  /** imageList */
  images: PostImage[];
  /** 태그 이름 목록. 서버가 id 없이 문자열만 내려준다(GET /board/{id} tags: ["BJJ"]). */
  tags: string[];
  counts: PostCounts;
  /** 조회수. 단건 조회 응답에 필드가 있으면 매핑(optional). */
  views?: number;
  viewer: PostViewerState;
  /** createdAt(ISO 8601, 오프셋 명시). 화면이 공통 규칙으로 상대 시간을 계산한다(#188). */
  createdAt: string;
  /** updatedAt(ISO 8601). */
  updatedAt?: string | null;
  /** isUpdated → "수정됨" 표시 여부. */
  edited: boolean;
  /** noticeEnabled → 이 글의 알림 수신 여부(헤더 종 토글 초기 상태). */
  noticeEnabled: boolean;
  /**
   * 이 글이 고른 대회 id(#417). 대회가 미공개로 바뀌어 카드(competition)가 없어도 id는 온다 — 수정 때 다시 보낸다.
   */
  competitionId: number | null;
  /** 고른 대회 카드(#380). 고르지 않았거나 대회가 미공개면 없다. */
  competition?: Competition;
};

/**
 * 게시글 카테고리 — GET /board/category 응답 항목(categoryId로 그대로 전송).
 * 서버가 보이는 순서대로 내려준다(backend#263) — 화면은 받은 순서 그대로 그린다.
 */
export type PostCategory = {
  id: number;
  name: string;
  /** 설명 한 줄(backend#263). 글쓰기에서 고른 칩 아래 · 홈 카테고리 탭 위에 보인다. 없으면 "". */
  description: string;
  /** 이번 주 써 볼 주제(backend#267). 관리자가 정하지 않았으면 null — 자리째 없다. */
  weeklyTopic: string | null;
};

/** '대회' 카테고리 이름. id보다 이름으로 찾는다 — 카테고리 API가 실패한 폴백 목록에서도 같은 이름이다. */
export const COMPETITION_CATEGORY_NAME = "대회";

/** '대회' 카테고리를 찾는다. 없으면 undefined. */
export function findCompetitionCategory(
  categories: PostCategory[],
): PostCategory | undefined {
  return categories.find(
    (category) => category.name === COMPETITION_CATEGORY_NAME,
  );
}

/** 제목 글자 수 상한(정책 2~45). 글쓰기 입력 제한과 미리 채운 제목(#588)이 같은 값을 쓴다. */
export const POST_TITLE_MAX_LENGTH = 45;

/** 게시글 생성 요청 — POST /board body. */
export type CreatePostInput = {
  categoryId: number;
  title: string;
  body: string;
  /** 등록(TEMP)된 이미지의 서버 int imageId 목록. 표시 순서 = 저장 순서. */
  imageFileIdList: number[];
  /** 태그 이름 목록(Swagger: tags ["BJJ","운동"]). 서버가 공백 제거·소문자·중복 제거를 한 번 더 한다. */
  tags: string[];
  /**
   * 고른 대회(#421) — '대회' 카테고리만. 없으면 null.
   * 수정(PUT)에서는 보낸 값으로 바꾸고 null이면 연결을 푼다 — 수정 화면은 그 글의 값을 늘 다시 보낸다(#417).
   * 생략하면 요청에 싣지 않는다 — 대회 화면이 꺼진 배포의 BFF가 뺀다.
   */
  competitionId?: number | null;
};

/**
 * 게시글 수정 화면 초기값 — 상세(PostDetail)에서 편집 가능한 필드만 추린 것.
 * 이미지는 삭제만 가능하므로 id·url만 있으면 되고(PostImage), 태그는 이름만 편집한다.
 */
export type PostEditInitial = {
  categoryId: number;
  title: string;
  body: string;
  images: PostImage[];
  tags: string[];
  /** 이 글이 고른 대회(#417) — 글 상세 응답의 competitionId. 고르기 칸이 없어도 수정 때 그대로 다시 보낸다. */
  competitionId: number | null;
};

/**
 * 게시글 수정 요청 — PUT /board/{id} body. imageFileIdList는 "남길 이미지 전체" 목록
 * (삭제 = 목록에서 빼기, 서버가 기존 목록을 비우고 이 목록으로 다시 만든다). 수정 화면은 추가·크롭이
 * 없어 상세 imageList[].id(= ImageFile id)를 그대로 보낸다.
 *
 * tags도 "남길 태그 전체" 목록이다 — 서버가 기존 태그를 비우고 생성과 같은 정규화로 다시 만든다
 * (빈 배열 = 전부 삭제, null = 변경 없음이지만 FE는 항상 전체 목록을 보낸다. backend#146).
 */
export type UpdatePostInput = CreatePostInput;

/** 게시글 생성 결과. 최소한 생성된 글 id를 받는다(상세 이동용). */
export type CreatedPost = {
  id: number;
};

/** 댓글 정렬 기준. 최신순 / 등록순(오래된 순). */
export type CommentSort = "latest" | "oldest";

/** 기본 정렬 — mockup의 "최신순". */
export const DEFAULT_COMMENT_SORT: CommentSort = "latest";

/** 임의 문자열을 안전한 CommentSort로 정규화한다(쿼리스트링 방어). */
export function normalizeCommentSort(value: string | undefined): CommentSort {
  return value === "oldest" ? "oldest" : "latest";
}
