import type { Competition } from "@/features/competition/domain/competition";
import type {
  PostAuthor,
  PostCounts,
  PostImage,
  PostViewerState,
} from "@/features/community/domain/post";

/**
 * 커뮤니티 게시글 목록 도메인 타입.
 *
 * 업스트림: GET /board (카테고리별·페이징 목록 조회) 응답 계약.
 * 상세(PostDetail)와 작성자/이미지/카운트/viewer 의미는 공유하되, 목록 항목은
 * 조회수·알림설정 등 단건 전용 필드를 갖지 않는다(가벼운 카드 표시용).
 */
export type PostSummary = {
  id: number;
  categoryId: number;
  categoryName: string;
  author: PostAuthor;
  title: string;
  body: string;
  /** imageList. 목록 카드에서는 대표 1장만 노출. */
  images: PostImage[];
  /** 태그 이름 목록(상세와 같은 string[]). 카드는 없으면 태그 영역 미노출(정책 #153). */
  tags: string[];
  /** likeCount/commentCount/saveCount. */
  counts: PostCounts;
  viewer: PostViewerState;
  /** createdAt(ISO 8601, 오프셋 명시). 화면이 공통 규칙으로 상대 시간을 계산한다(#188). */
  createdAt: string;
  /** updatedAt(ISO 8601). */
  updatedAt?: string | null;
  /** isUpdated → "수정됨" 표시 여부. */
  edited: boolean;
  /** '대회' 카테고리 글이 고른 대회 카드(#379) — 글 목록 응답에 실려 온다. 고르지 않았거나 미공개면 없다. */
  competition?: Competition;
};

/**
 * 페이지네이션된 게시글 목록.
 *
 * Spring Page 응답에서 화면이 실제로 쓰는 메타만 추린다(다음 페이지 로드/끝 표식 판단).
 */
export type PostList = {
  items: PostSummary[];
  /** 현재 페이지 번호(0-base). */
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  /** 마지막 페이지 여부 → 피드 끝 표식/추가 로드 중단 판단. */
  isLast: boolean;
};

/**
 * 목록 종류. 종류가 늘면 union에 추가한다(예: 인기글/공지 등).
 * - FEED: 전체 피드(대회 조건 competitionId와 함께 쓰면 그 대회 글만, backend#269)
 * - CATEGORY: 한 카테고리 글만(categoryId 필수) — 홈 카테고리 탭(#590) · 글 상세 맨 끝 "○○의 다른 글"(#594)
 * - SEARCH: 글 검색(#591) — searchKeyword를 띄어쓰기로 나눈 모든 단어가 제목 · 본문 · 태그 어딘가에 든 글,
 *   최신순 · 모든 카테고리. 빈 검색어는 서버가 빈 페이지를 돌려주므로 웹은 아예 요청하지 않는다(post-search).
 */
export type BoardListType = "FEED" | "CATEGORY" | "SEARCH";

/**
 * GET /board 요청 파라미터.
 *
 * Spring의 `boardListRequest`/`pageable` 객체 쿼리는 실제 전송 시 평탄한 쿼리스트링으로
 * 펼쳐진다(?boardListType=&categoryId=&searchKeyword=&page=&size=&sort=).
 * categoryId/searchKeyword는 선택값 — 없으면 전체 피드.
 */
export type BoardListQuery = {
  boardListType: BoardListType;
  categoryId?: number;
  searchKeyword?: string;
  /** 이 대회를 고른 글만(backend#269). 없거나 미공개 대회면 서버가 404 — 호출부가 먼저 확인한다. */
  competitionId?: number;
  /** 0-base 페이지 번호. */
  page: number;
  size: number;
  /**
   * 커서 — 이전 응답의 마지막 글 id(#723, backend#324). 주면 서버가 그 글 다음부터 size개를 준다(page는 무시하고
   * 응답 page는 0, totalElements는 커서 뒤 남은 수). 그 글이 지워졌어도 이어 준다. 없으면 페이지 번호로.
   */
  cursorId?: number;
  /** Spring sort 표현(예: "createdAt,desc"). 미지정 시 서버 기본 정렬. */
  sort?: string;
};

/**
 * 메인 피드 페이지당 게시글 수(무한 스크롤 단위).
 *
 * 이미지 포함 카드라 첫 페인트를 가볍게 유지하려 10으로 둔다. 초기 조회(Server Component)와
 * 다음 페이지 조회(BFF GET) 모두 이 값을 공유해 페이지 경계가 어긋나지 않게 한다.
 */
export const FEED_PAGE_SIZE = 10;

/**
 * 내 커뮤니티 활동 목록 종류.
 * - written: 내가 쓴 글(GET /board/write)
 * - saved: 내가 저장한 글(GET /board/save)
 *
 * 두 목록 모두 항목 모양이 메인 피드(GET /board)와 같아 PostList를 그대로 쓴다.
 */
export type MyPostListKind = "written" | "saved";

/** 내 커뮤니티 활동 목록 요청 파라미터(Spring Pageable만 받는다 — 카테고리·검색 없음). */
export type MyPostListQuery = {
  kind: MyPostListKind;
  /** 0-base 페이지 번호. */
  page: number;
  size: number;
  /** Spring sort 표현(예: "createdAt,desc"). 미지정 시 서버 기본 정렬. */
  sort?: string;
};

/** 화면이 받은 문자열을 목록 종류로 좁힌다. 모르는 값이면 null. */
export function parseMyPostListKind(raw: string | null): MyPostListKind | null {
  return raw === "written" || raw === "saved" ? raw : null;
}

/** 메인 피드 기본 쿼리 — 전체 FEED, 첫 페이지. */
export const DEFAULT_BOARD_LIST_QUERY: BoardListQuery = {
  boardListType: "FEED",
  page: 0,
  size: FEED_PAGE_SIZE,
};
