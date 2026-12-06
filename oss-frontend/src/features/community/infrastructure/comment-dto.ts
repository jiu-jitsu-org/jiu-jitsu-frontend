import {
  type Comment,
  WITHDRAWN_AUTHOR_NICKNAME,
} from "@/features/community/domain/comment";
import { type AuthorBeltDto, toBelt } from "@/features/community/infrastructure/belt-dto";
import {
  type AuthorRoleDto,
  toIsCoach,
  toIsOperator,
} from "@/features/community/infrastructure/author-role-dto";
import { toKstIso } from "@/shared/lib/time";

/**
 * 업스트림 댓글 응답 DTO(봉투 data 안의 형태).
 *
 * 출처: Swagger "댓글 상세" 200 응답 + POST /community/comments 생성 응답.
 * 단건 조회/생성 모두 이 단일 형태를 반환한다(목록은 이 객체의 배열로 가정 — 목록 엔드포인트 확정 후 검증).
 *
 * childrenList: 대댓글 목록. Swagger 예시는 재귀 타입이 ["string"]으로 렌더되지만 실제로는
 *               같은 댓글 객체 배열이다. 없으면 null/누락될 수 있어 매핑 시 빈 배열로 정규화.
 */
export type CommentDto = {
  id: number;
  /** 게시글 id(도메인의 postId). */
  contentId: number;
  /** 부모 댓글 id. 최상위 댓글은 null 또는 0(백엔드가 둘 다 사용). */
  parentId: number | null;
  /** 본문. 차단·삭제처럼 서버가 마스킹하는 경우 null로 온다. */
  body: string | null;
  /** 좋아요 수. */
  likes: number;
  /** 내가 좋아요 했는지. */
  isLiked: boolean;
  /** 내 댓글 여부(삭제 노출 판단). */
  isAuthor: boolean;
  /**
   * 작성자. 차단한 회원의 댓글은 서버가 전 필드를 null로 마스킹해 내려준다(backend#105).
   * placeholder만 그리므로 값은 쓰이지 않지만, 타입은 실제 응답을 따라 nullable로 둔다.
   */
  author: ({
    id: number | null;
    nickname: string | null;
    /** 프로필 이미지(없으면 null). */
    profileImage: { id: number; imageUrl: string } | null;
  } & AuthorBeltDto &
    AuthorRoleDto) | null;
  /** 작성 시각(ISO 8601). */
  createdAt: string;
  /** 서버가 계산한 상대 시각. 웹은 쓰지 않는다 — createdAt으로 직접 계산한다(#188). */
  timeAgo?: string;
  /** 수정 시각(ISO 8601). */
  updatedAt?: string | null;
  /**
   * 대댓글 **미리보기** 목록(같은 DTO 형태). 서버가 sortType 기준 상위 3개까지만 내려준다.
   * 4번째부터는 GET /community/comments/{id}/replies로 따로 가져온다(backend#115).
   */
  childrenList?: CommentDto[] | null;
  /**
   * 삭제/신고 여부. 둘 다 placeholder 노출 판단에 쓴다(신고 #48 · 삭제 #61).
   * deletedYn은 isDeleted와 같은 값의 중복 필드다 — 응답에 따라 한쪽만 오므로 둘 다 본다.
   */
  isDeleted?: boolean;
  isReported?: boolean;
  deletedYn?: boolean;
  /**
   * 차단한 작성자의 댓글인지(backend#105 · #53). 신고와 마찬가지로 차단한 계정 화면에서만 true다.
   * 서버가 제거하지 않고 본문·작성자를 마스킹한 채 내려주므로, 프론트는 자리를 남겨 스레드를 유지한다.
   */
  isBlocked?: boolean;
  /**
   * 답글 총 개수. childrenList는 서버가 상위 3개로 자른 목록이라 여기서 세면 안 된다(#62).
   * 삭제·차단된 자식도 포함한 전체 수가 정책상 맞는 값이라 프론트에서 걸러내지 않는다(backend#117 검증).
   */
  childCount?: number;
  /**
   * 내가 이 댓글에 답글을 단 적 있는지(답글 아이콘 fill 판단).
   *
   * 신고·차단과 마찬가지로 계정별로 갈리는 값이라, 서버가 뷰어 기준으로 계산해 내려준다
   * (backend#111 · dev 교차 확인 완료). 잘린 childrenList로는 도출할 수 없다 —
   * 내 답글이 상위 3개 밖에 있으면 목록에 없어 아이콘이 틀리게 꺼진다.
   */
  isReplied?: boolean;
};

/**
 * 댓글 DTO → 도메인 Comment 매핑.
 *
 * isPostAuthor: 응답에 직접 필드가 없어 여기선 false로 두고, 게시글 작성자 id를 아는
 *   get-post-detail-page-data에서 댓글 author id와 비교해 최종 확정한다(작성자 배지).
 *
 * replyCount·replied는 반드시 서버값이어야 한다 — childrenList는 서버가 상위 3개로 자른
 *   목록이라(backend#111) 여기서 세면 답글이 몇 개든 항상 3이 된다.
 */
export function toComment(dto: CommentDto): Comment {
  const children = dto.childrenList ?? [];
  // 탈퇴한 회원(backend#323): 작성자 id만 null이고 닉네임은 "탈퇴회원"으로 온다(소프트 · 영구 삭제 모두).
  // 차단 댓글도 id가 null이지만 placeholder로 갈리므로 isBlocked로 걸러 낸다.
  const isWithdrawn = !dto.isBlocked && dto.author?.id == null;

  return {
    id: dto.id,
    postId: dto.contentId,
    // 차단 댓글은 작성자가 통째로 마스킹돼 온다 — placeholder로 갈리므로 화면에 쓰이지 않는
    // 값이지만, 타입 계약(비-nullable)을 지키려 빈 값으로 정규화한다.
    author: {
      userId: dto.author?.id ?? 0,
      nickname: isWithdrawn
        ? dto.author?.nickname || WITHDRAWN_AUTHOR_NICKNAME
        : (dto.author?.nickname ?? ""),
      avatarUrl: dto.author?.profileImage?.imageUrl ?? null,
      belt: toBelt(dto.author),
      isCoach: toIsCoach(dto.author),
      isOperator: toIsOperator(dto.author),
      isWithdrawn,
    },
    body: dto.body ?? "",
    createdAt: toKstIso(dto.createdAt),
    // 탈퇴한 회원의 댓글은 내 댓글일 수 없다 — 서버가 비로그인 요청에 isAuthor=true로 내려 주는 일이 있어
    // (작성자 null끼리 같다고 봄) 그대로 쓰면 '삭제하기' 메뉴와 내 프로필 열기가 붙는다.
    isOwner: dto.isAuthor && !isWithdrawn,
    isPostAuthor: false,
    likeCount: dto.likes,
    liked: dto.isLiked,
    // children.length로 폴백하지 않는다 — 잘린 목록이라 항상 3을 돌려주고, 그러면
    // 「대댓글 더보기」 노출 판정(replyCount > 내려온 개수)이 영영 거짓이 된다.
    replyCount: dto.childCount ?? 0,
    replied: dto.isReplied ?? false,
    // 같은 값의 중복 필드라 한쪽만 와도 삭제로 본다. 둘 다 없으면 삭제가 아닌 것으로 둔다.
    isDeleted: dto.isDeleted ?? dto.deletedYn ?? false,
    // 서버가 신고자 본인에게만 true로 내려준다. 필드가 없으면 가리지 않는다(원문 노출이 안전한 기본값).
    isReported: dto.isReported ?? false,
    // 차단도 계정별로 갈린다. 필드가 없으면 가리지 않는다(원문 노출이 안전한 기본값).
    isBlocked: dto.isBlocked ?? false,
    replies: children.map(toComment),
  };
}
