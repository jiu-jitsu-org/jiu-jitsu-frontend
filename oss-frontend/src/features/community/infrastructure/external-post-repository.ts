import type {
  CommentList,
  CommentThread,
  ReplyPage,
} from "@/features/community/domain/comment";
import type {
  CommentSort,
  PostDetail,
  PostCategory,
} from "@/features/community/domain/post";
import type { PostRepository } from "@/features/community/domain/post-repository";
import type {
  BoardListQuery,
  MyPostListKind,
  MyPostListQuery,
  PostList,
  PostSummary,
} from "@/features/community/domain/post-summary";
import {
  type CommentDto,
  toComment,
} from "@/features/community/infrastructure/comment-dto";
import { type AuthorBeltDto, toBelt } from "@/features/community/infrastructure/belt-dto";
import {
  type AuthorRoleDto,
  toIsCoach,
  toIsOperator,
} from "@/features/community/infrastructure/author-role-dto";
import {
  toCompetition,
  type CompetitionListItemDto,
} from "@/features/competition/infrastructure/competition-dto";
import type { HttpClient } from "@/shared/lib/http";
import { toKstIso } from "@/shared/lib/time";

/**
 * 업스트림 커뮤니티 읽기 API를 사용하는 infrastructure 구현.
 *
 * viewer(isLiked/isSaved/isCommented) 상태는 주입된 HttpClient에 Authorization 헤더가
 * 있을 때 업스트림이 채워준다. 비로그인(unauthed client)이면 false로 내려온다.
 *
 * 경로 prefix `/api`: 업스트림은 {API_BASE_URL}/api/... 아래에 라우트가 있다.
 * (Swagger의 /board/{id}는 base가 이미 /api 포함)
 *
 * 응답 봉투: 이 백엔드는 모든 응답을 { success, code, message, data }로 감싼다(성공/에러 공통).
 * 성공 시 실제 페이로드는 data 안에 있으므로 한 겹 벗겨 매핑한다. 에러(success:false)의 code 분기는
 * 공통 ApiError(toApiError)가 처리한다.
 *
 * 작성자(author)·isAuthor(본인 여부)는 응답에 포함된다. 조회수·태그 필드는 아직 없어 optional.
 *
 * 댓글 목록: GET /community/comments?id={게시글id}&sortType=CREATE_DESC|CREATE_ASC&page=.
 *   응답 봉투 data는 최상위 댓글 Slice(20개씩, backend#161). 한 번에 한 페이지만 받고,
 *   상세 화면이 첫 페이지를 SSR한 뒤 무한 스크롤로 다음 페이지를 이어 받는다(#222).
 *   대댓글은 이 응답에 상위 3개만 딸려 오고(backend#111), 나머지는 아래 getReplies로 이어 받는다.
 */
const BOARD_ENDPOINT_PATH = "/api/board";
const COMMENT_ENDPOINT_PATH = "/api/community/comments";

/**
 * 내 커뮤니티 활동 목록 종류 → 업스트림 경로.
 * 응답(PageBoardListResponse)은 GET /board와 같은 모양이라 같은 매퍼(toPostList)를 쓴다.
 */
const MY_POST_LIST_PATH: Record<MyPostListKind, string> = {
  written: `${BOARD_ENDPOINT_PATH}/write`,
  saved: `${BOARD_ENDPOINT_PATH}/save`,
};

/**
 * 대댓글 추가 조회 한 페이지 크기 — 서버가 정한 고정값(backend#115).
 * 요청에 실어 보내는 값이 아니라, last가 없는 응답에서 다음 페이지 유무를 추정할 때만 쓴다.
 */
const REPLY_PAGE_SIZE = 10;

/**
 * 최상위 댓글 목록 한 페이지 크기 — 서버 기본값(backend#161). REPLY_PAGE_SIZE와 마찬가지로
 * last가 없는 응답에서 다음 페이지 유무를 추정할 때만 쓴다.
 */
const COMMENT_PAGE_SIZE = 20;

/** 도메인 정렬 → 업스트림 sortType 쿼리 값. */
const COMMENT_SORT_TYPE: Record<CommentSort, string> = {
  latest: "CREATE_DESC",
  oldest: "CREATE_ASC",
};

type Envelope<T> = {
  success: boolean;
  code: string;
  message: string;
  data: T;
};

/**
 * GET /community/comments, GET /community/comments/{id}/replies 성공 응답 DTO(봉투 data 안의 형태).
 *
 * Spring Slice 직렬화라 totalElements가 없다 — 남은 개수는 알 수 없고 last로만 판단한다.
 */
type CommentSliceDto = {
  content?: CommentDto[] | null;
  /** 마지막 페이지 여부. 다음 페이지 존재 판정의 정본. */
  last?: boolean;
};

/** GET /community/comments/{id} 성공 응답 DTO(봉투 data 안의 형태, backend#271). */
type CommentThreadDto = {
  contentId: number;
  /** 최상위 댓글 — 목록 항목과 같은 모양(대댓글 미리보기 3개 · childCount). */
  comment: CommentDto;
  /** 연 것이 대댓글이면 그 대댓글, 댓글이면 null. */
  reply: CommentDto | null;
};

/** GET /board/{id} 성공 응답 DTO(봉투 data 안의 형태). */
type BoardDetailDto = {
  id: number;
  categoryId: number;
  categoryName: string;
  title: string;
  body: string | null;
  createdAt: string;
  updatedAt?: string | null;
  isUpdated: boolean;
  commentCount: number;
  likeCount: number;
  isCommented: boolean;
  isLiked: boolean;
  isSaved: boolean;
  imageList: { id: number; imageUrl: string }[];
  /**
   * 미설정이면 null로 온다. 서버는 설정이 없는 글을 켜진 것으로 보고 알림을 보내므로(NoticeService
   * findOrDefaultSetting · isContentNoticeEnabled 기본 ON) 매핑 시 true로 정규화한다(#527).
   */
  noticeEnabled: boolean | null;
  author: {
    id: number;
    nickname: string;
    /** 프로필 이미지(없으면 null). 객체 형태 { id, imageUrl }. */
    profileImage: { id: number; imageUrl: string } | null;
  } & AuthorBeltDto &
    AuthorRoleDto;
  /** 본인 게시글 여부(viewer.isOwner). */
  isAuthor: boolean;
  /** 고른 대회 id(#417). 대회가 미공개로 바뀌어도 온다. */
  competitionId?: number | null;
  /** 고른 대회 카드(#380). 미공개면 null. */
  competition?: CompetitionListItemDto | null;
  /** 조회수. */
  viewCount?: number;
  /** 저장(북마크) 수. */
  saveCount?: number;
  /** 서버가 계산한 상대 시각. 웹은 쓰지 않는다 — 정책상 60초마다 다시 계산해야 해서 createdAt으로 직접 계산한다(#188). */
  timeAgo?: string;
  /**
   * 태그 이름 목록. 초기 계약 문서는 `tagList: {id,name}[]`였지만 실제 응답은 `tags: string[]`다 —
   * 객체로 가정하면 `tag.name`이 undefined가 되어 '#'만 보이는 회귀가 있었다(#151).
   */
  tags?: string[];
};

/**
 * GET /board content[] 항목 DTO.
 *
 * 상세(BoardDetailDto)와 달리 알림설정(noticeEnabled)이 없고, 목록 전용 필드(timeAgo)가 있다.
 * 아래 필드는 응답에는 오지만 아직 도메인/화면에서 쓰지 않는다 — 계약을 먼저 고정해 둔다:
 *   viewCount(조회수) · categoryName · updatedAt.
 */
type BoardSummaryDto = {
  id: number;
  categoryId: number;
  categoryName: string;
  title: string;
  body: string | null;
  createdAt: string;
  updatedAt?: string | null;
  /** 응답에서 누락되는 경우가 있어 optional — 매핑 시 false로 정규화. */
  isUpdated?: boolean;
  commentCount: number;
  likeCount: number;
  /** 저장(북마크) 수. 구버전 응답 호환을 위해 optional로 두고 매핑 시 0으로 정규화. */
  saveCount?: number;
  /** 조회수. 목록 카드 노출 스펙은 미확정(이전 표시 시도는 롤백됨). */
  viewCount?: number;
  /** 태그 이름 목록. 상세와 같은 `string[]` 형태. */
  tags?: string[];
  /** 서버가 계산한 상대 시각. 웹은 쓰지 않는다 — createdAt으로 직접 계산한다(#188). */
  timeAgo?: string;
  isCommented: boolean;
  isLiked: boolean;
  isSaved: boolean;
  imageList: { id: number; imageUrl: string }[];
  author: {
    id: number;
    nickname: string;
    profileImage: { id: number; imageUrl: string } | null;
  } & AuthorBeltDto &
    AuthorRoleDto;
  isAuthor: boolean;
  /** 고른 대회 카드(#379). 고르지 않았거나 미공개면 null. */
  competition?: CompetitionListItemDto | null;
};

/** GET /board 성공 응답 DTO(봉투 data 안의 Spring Page 형태). 화면이 쓰는 메타만 선언. */
type BoardListDto = {
  content: BoardSummaryDto[];
  totalElements: number;
  totalPages: number;
  size: number;
  number: number;
  last: boolean;
};

function toPostSummary(dto: BoardSummaryDto): PostSummary {
  return {
    id: dto.id,
    categoryId: dto.categoryId,
    categoryName: dto.categoryName,
    author: {
      userId: dto.author.id,
      nickname: dto.author.nickname,
      avatarUrl: dto.author.profileImage?.imageUrl ?? null,
      belt: toBelt(dto.author),
      isCoach: toIsCoach(dto.author),
      isOperator: toIsOperator(dto.author),
    },
    title: dto.title,
    // 내용 없는 글은 ""로 온다(backend#264). 옛 응답이 null을 줘도 화면이 같은 빈 값으로 다루게 맞춘다.
    body: dto.body ?? "",
    images: dto.imageList ?? [],
    tags: dto.tags ?? [],
    counts: {
      comments: dto.commentCount,
      likes: dto.likeCount,
      saves: dto.saveCount ?? 0,
    },
    viewer: {
      liked: dto.isLiked,
      bookmarked: dto.isSaved,
      commented: dto.isCommented,
      isOwner: dto.isAuthor,
    },
    createdAt: toKstIso(dto.createdAt),
    updatedAt: dto.updatedAt ? toKstIso(dto.updatedAt) : null,
    edited: dto.isUpdated ?? false,
    ...(dto.competition ? { competition: toCompetition(dto.competition) } : {}),
  };
}

function toPostList(dto: BoardListDto): PostList {
  return {
    items: (dto.content ?? []).map(toPostSummary),
    page: dto.number,
    size: dto.size,
    totalElements: dto.totalElements,
    totalPages: dto.totalPages,
    isLast: dto.last,
  };
}

function toPostDetail(dto: BoardDetailDto): PostDetail {
  return {
    id: dto.id,
    categoryId: dto.categoryId,
    categoryName: dto.categoryName,
    author: {
      userId: dto.author.id,
      nickname: dto.author.nickname,
      avatarUrl: dto.author.profileImage?.imageUrl ?? null,
      belt: toBelt(dto.author),
      isCoach: toIsCoach(dto.author),
      isOperator: toIsOperator(dto.author),
    },
    title: dto.title,
    // 내용 없는 글은 ""로 온다(backend#264). 옛 응답이 null을 줘도 화면이 같은 빈 값으로 다루게 맞춘다.
    body: dto.body ?? "",
    images: dto.imageList ?? [],
    tags: dto.tags ?? [],
    counts: {
      comments: dto.commentCount,
      likes: dto.likeCount,
      saves: dto.saveCount ?? 0,
    },
    views: dto.viewCount,
    viewer: {
      liked: dto.isLiked,
      bookmarked: dto.isSaved,
      commented: dto.isCommented,
      isOwner: dto.isAuthor,
    },
    createdAt: toKstIso(dto.createdAt),
    updatedAt: dto.updatedAt ? toKstIso(dto.updatedAt) : null,
    edited: dto.isUpdated,
    noticeEnabled: dto.noticeEnabled ?? true,
    competitionId: dto.competitionId ?? null,
    ...(dto.competition ? { competition: toCompetition(dto.competition) } : {}),
  };
}

export class ExternalPostRepository implements PostRepository {
  constructor(private readonly httpClient: HttpClient) {}

  async getCategories(): Promise<PostCategory[]> {
    // GET /board/category — data: [{ id, categoryName, description, weeklyTopic }], 보이는 순서대로(backend#263 · #267).
    const response = await this.httpClient.get<
      Envelope<
        {
          id: number;
          categoryName: string;
          description?: string | null;
          weeklyTopic?: string | null;
        }[]
      >
    >({
      path: `${BOARD_ENDPOINT_PATH}/category`,
    });

    return (response.data ?? []).map((item) => ({
      id: item.id,
      name: item.categoryName,
      description: item.description?.trim() ?? "",
      weeklyTopic: item.weeklyTopic?.trim() || null,
    }));
  }

  async getPostList(query: BoardListQuery): Promise<PostList> {
    // Spring 객체 쿼리(boardListRequest/pageable)는 평탄한 쿼리스트링으로 펼쳐 전송한다.
    // undefined 값(categoryId/searchKeyword/cursorId/sort)은 HttpClient가 알아서 생략한다.
    const response = await this.httpClient.get<Envelope<BoardListDto>>({
      path: BOARD_ENDPOINT_PATH,
      query: {
        boardListType: query.boardListType,
        categoryId: query.categoryId,
        searchKeyword: query.searchKeyword,
        competitionId: query.competitionId,
        page: query.page,
        size: query.size,
        cursorId: query.cursorId,
        sort: query.sort,
      },
    });

    return toPostList(response.data);
  }

  async getMyPostList(query: MyPostListQuery): Promise<PostList> {
    // Spring Pageable만 받는다 — page/size/sort를 평탄한 쿼리스트링으로 보낸다(sort 미지정이면 생략).
    const response = await this.httpClient.get<Envelope<BoardListDto>>({
      path: MY_POST_LIST_PATH[query.kind],
      query: { page: query.page, size: query.size, sort: query.sort },
    });

    return toPostList(response.data);
  }

  async getPostDetail(postId: number): Promise<PostDetail> {
    // 성공 응답은 { ..., data: BoardDetailDto } 봉투 → data를 한 겹 벗긴다.
    const response = await this.httpClient.get<Envelope<BoardDetailDto>>({
      path: `${BOARD_ENDPOINT_PATH}/${postId}`,
    });

    return toPostDetail(response.data);
  }

  async recordView(postId: number): Promise<number> {
    const response = await this.httpClient.post<
      Envelope<{ contentId: number; viewCount: number }>
    >({ path: `${BOARD_ENDPOINT_PATH}/${postId}/views` });
    return response.data.viewCount;
  }

  async getComments(
    postId: number,
    sort: CommentSort,
    page: number,
  ): Promise<CommentList> {
    // GET /community/comments?id=&sortType=&page= → 봉투 data는 최상위 댓글 Slice(20개씩).
    const response = await this.httpClient.get<Envelope<CommentSliceDto>>({
      path: COMMENT_ENDPOINT_PATH,
      query: { id: postId, sortType: COMMENT_SORT_TYPE[sort], page },
    });

    const content = response.data?.content ?? [];
    const hasNext =
      typeof response.data?.last === "boolean"
        ? !response.data.last
        : content.length >= COMMENT_PAGE_SIZE;

    return { items: content.map(toComment), hasNext };
  }

  async getCommentThread(
    commentId: number,
    sort: CommentSort,
  ): Promise<CommentThread> {
    // GET /community/comments/{id}?sortType= → 봉투 data는 { contentId, comment, reply }.
    // sortType은 원 댓글에 딸린 대댓글 미리보기 정렬이다 — 목록과 같게 보낸다.
    const response = await this.httpClient.get<Envelope<CommentThreadDto>>({
      path: `${COMMENT_ENDPOINT_PATH}/${commentId}`,
      query: { sortType: COMMENT_SORT_TYPE[sort] },
    });

    const { contentId, comment, reply } = response.data;
    return {
      contentId,
      comment: toComment(comment),
      reply: reply ? toComment(reply) : null,
    };
  }

  async getReplies(
    parentCommentId: number,
    sort: CommentSort,
    page: number,
  ): Promise<ReplyPage> {
    // GET /community/comments/{id}/replies?page=&sortType= → 봉투 data는 Slice.
    // 서버가 미리보기 3개를 제외하고 내려주므로 오프셋 계산은 하지 않는다.
    const response = await this.httpClient.get<Envelope<CommentSliceDto>>({
      path: `${COMMENT_ENDPOINT_PATH}/${parentCommentId}/replies`,
      query: { page, sortType: COMMENT_SORT_TYPE[sort] },
    });

    const items = (response.data?.content ?? []).map(toComment);

    return {
      items,
      // last가 빠진 응답에서는 "가득 찬 페이지면 더 있다"로 폴백한다. 여기서 잘못 false를 주면
      // 버튼이 사라져 나머지 대댓글에 접근할 수단이 아예 없어지기 때문이다.
      hasNext:
        typeof response.data?.last === "boolean"
          ? !response.data.last
          : items.length >= REPLY_PAGE_SIZE,
    };
  }
}
