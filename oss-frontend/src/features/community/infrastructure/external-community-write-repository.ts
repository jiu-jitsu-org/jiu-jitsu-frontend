import type { BlockedMember } from "@/features/community/domain/blocked-member";
import type { Comment } from "@/features/community/domain/comment";
import {
  type CommentDto,
  toComment,
} from "@/features/community/infrastructure/comment-dto";
import type {
  ImageUploadAuth,
  RegisterImageInput,
  RegisteredImage,
} from "@/features/community/domain/image";
import type {
  CreatePostInput,
  CreatedPost,
  UpdatePostInput,
} from "@/features/community/domain/post";
import type {
  CommunityWriteRepository,
  ToggleCommentLikeResult,
  ToggleLikeResult,
  ToggleSaveResult,
} from "@/features/community/domain/post-repository";
import type { CreateReportInput } from "@/features/community/domain/report";
import type { HttpClient } from "@/shared/lib/http";

/**
 * 업스트림 커뮤니티 쓰기 API를 사용하는 infrastructure 구현.
 *
 * 모든 쓰기는 인증이 필요하므로 주입되는 HttpClient는 반드시 authed(Bearer 부착) 클라이언트다.
 *
 * 댓글 생성은 Swagger 확정 계약(POST /community/comments, body { contentId, parentId, body }).
 * 대댓글은 parentId에 부모 댓글 id를 넣어 같은 엔드포인트로 보낸다.
 * 게시글 삭제는 Swagger 확정 계약(DELETE /board/{id}) — 200 OK, 응답 본문은 사용하지 않는다.
 * 게시글 수정은 Swagger 확정 계약(PUT /board/{id}, body { categoryId, title, body, imageFileIdList }) —
 * BoardResponse를 돌려주지만 화면은 닫히므로 사용하지 않는다.
 * 좋아요는 Swagger 확정 계약(PUT /board/like/{id}) — 서버가 토글하고 isLiked·likeCount를 돌려준다.
 * 저장(북마크)은 Swagger 확정 계약(PUT /board/save/{id}) — 서버가 토글하고 isSaved·saveCount를 돌려준다.
 * 게시글 알림 수신은 Swagger 확정 계약(PUT /notice/setting/board/{boardId}) — 서버가 토글하고
 * enabled를 돌려준다. 게시글이 아니라 알림 도메인(notice-controller)에 있어 경로 prefix가 다르다.
 *
 * FIXME: 이미지 경로는 가정 계약이다(Swagger 미확인). 백엔드 확정 시 정합 확인 필요.
 */
const BOARD_ENDPOINT_PATH = "/api/board";
const IMAGE_ENDPOINT_PATH = "/api/image";
const COMMENT_ENDPOINT_PATH = "/api/community/comments";
const REPORT_ENDPOINT_PATH = "/api/reports";
const USER_ENDPOINT_PATH = "/api/user";
const NOTICE_ENDPOINT_PATH = "/api/notice";

type Envelope<T> = {
  success: boolean;
  code: string;
  message: string;
  data: T;
};

export class ExternalCommunityWriteRepository implements CommunityWriteRepository {
  constructor(private readonly httpClient: HttpClient) {}

  async createComment(
    postId: number,
    body: string,
    parentId?: number,
    mentionCommentId?: number,
  ): Promise<Comment> {
    // POST /community/comments — contentId(게시글 id) + parentId + body (+ mentionCommentId).
    // 최상위 댓글은 업스트림 규약상 parentId=0으로 보낸다(null 아님).
    // mentionCommentId는 태그한 대댓글이 있을 때만 싣는다 — 없으면 지금과 같은 태그 없는 답글이다(backend#219).
    const response = await this.httpClient.post<Envelope<CommentDto>>({
      path: COMMENT_ENDPOINT_PATH,
      body: {
        contentId: postId,
        parentId: parentId ?? 0,
        body,
        ...(mentionCommentId ? { mentionCommentId } : {}),
      },
    });

    return toComment(response.data);
  }

  async deleteComment(commentId: number): Promise<void> {
    // DELETE /community/comments/{id} — 본인 댓글 삭제. 응답 본문은 사용하지 않는다.
    await this.httpClient.delete<Envelope<null>>({
      path: `${COMMENT_ENDPOINT_PATH}/${commentId}`,
    });
  }

  async restoreComment(commentId: number): Promise<void> {
    // PUT /community/comments/{id}/restore — 삭제한 본인 댓글 복구(backend#112). 응답 본문은 사용하지 않는다.
    // 복구 가능 시간이 지났으면 업스트림이 400 C0008을, 본인 댓글이 아니면 403 U0003을 내려주고,
    // 이미 복구된 댓글은 성공으로 돌려준다(더블탭 방어) — 성공/실패 판정은 HTTP 상태가 담당한다.
    await this.httpClient.put<Envelope<null>>({
      path: `${COMMENT_ENDPOINT_PATH}/${commentId}/restore`,
    });
  }

  async deletePost(postId: number): Promise<void> {
    // DELETE /board/{id} — 본인 게시글 삭제. 응답 본문은 사용하지 않는다.
    await this.httpClient.delete<Envelope<null>>({
      path: `${BOARD_ENDPOINT_PATH}/${postId}`,
    });
  }

  async report(input: CreateReportInput): Promise<void> {
    // POST /reports — { reportType, targetId, reason, detail? }. 응답 본문은 사용하지 않는다.
    // 동일 대상 중복 신고는 서버가 막는다(400 + U0008) → HttpError로 상위에 전달.
    await this.httpClient.post<Envelope<null>>({
      path: REPORT_ENDPOINT_PATH,
      body: input,
    });
  }

  async toggleCommentLike(commentId: number): Promise<ToggleCommentLikeResult> {
    // POST /community/comments/like — 단일 엔드포인트 토글(등록/취소).
    // 응답 data.isLiked가 토글 후 상태, likeCount가 토글 직후 서버 기준 좋아요 수다.
    // likeCount는 구버전 응답 호환을 위해 optional — 없으면 그대로 undefined로 흘려보낸다.
    const response = await this.httpClient.post<
      Envelope<{ commentId: number; isLiked: boolean; likeCount?: number }>
    >({
      path: `${COMMENT_ENDPOINT_PATH}/like`,
      body: { commentId },
    });

    return {
      liked: response.data.isLiked,
      likeCount: response.data.likeCount,
    };
  }

  async toggleLike(postId: number): Promise<ToggleLikeResult> {
    // PUT /board/like/{id} — 단일 엔드포인트 토글(등록/취소).
    // 응답 data.isLiked가 토글 후 상태, likeCount가 토글 직후 서버 기준 좋아요 수다.
    // likeCount는 구버전 응답 호환을 위해 optional — 없으면 그대로 undefined로 흘려보낸다.
    const response = await this.httpClient.put<
      Envelope<{ contentID: number; isLiked: boolean; likeCount?: number }>
    >({
      path: `${BOARD_ENDPOINT_PATH}/like/${postId}`,
    });

    return {
      liked: response.data.isLiked,
      likeCount: response.data.likeCount,
    };
  }

  async toggleSave(postId: number): Promise<ToggleSaveResult> {
    // PUT /board/save/{id} — 단일 엔드포인트 토글(저장/취소).
    // 응답 data.isSaved가 토글 후 상태, saveCount가 토글 직후 서버 기준 저장 수다.
    // saveCount는 구버전 응답 호환을 위해 optional — 없으면 그대로 undefined로 흘려보낸다.
    const response = await this.httpClient.put<
      Envelope<{ contentID: number; isSaved: boolean; saveCount?: number }>
    >({
      path: `${BOARD_ENDPOINT_PATH}/save/${postId}`,
    });

    return {
      saved: response.data.isSaved,
      saveCount: response.data.saveCount,
    };
  }

  async toggleHide(postId: number): Promise<boolean> {
    // PUT /board/hide/{id} — 단일 엔드포인트 토글(숨김/숨김해제).
    // 컨트롤러는 Boolean을 돌려주고 공통 봉투가 감싸 `{ data: true | false }`로 온다. 봉투 없는 raw boolean,
    // `{ data: { isHidden } }`도 받아 둔다. 모르는 모양이면 숨김으로 추정하지 않고 실패로 올린다 —
    // 화면은 이 값으로 '숨겼어요 / 숨김을 풀었어요'와 되돌리기 성공을 가른다(#530).
    const response = await this.httpClient.put<
      | Envelope<boolean | { contentID: number; isHidden?: boolean }>
      | boolean
    >({
      path: `${BOARD_ENDPOINT_PATH}/hide/${postId}`,
    });

    if (typeof response === "boolean") return response;
    const data = response.data;
    if (typeof data === "boolean") return data;
    if (typeof data?.isHidden === "boolean") return data.isHidden;
    throw new Error("Unexpected hide toggle response shape.");
  }

  async getNoticeEnabled(contentId: number): Promise<boolean> {
    // GET /notice/setting/board/{contentId} — 현재 수신 여부. 설정한 적이 없으면 false가 온다.
    // 토글과 같은 컨트롤러라 응답 형태도 같게 다룬다(봉투 밖 형태도 허용).
    const response = await this.httpClient.get<
      Envelope<{ boardId: number; enabled: boolean }> | { enabled: boolean }
    >({
      path: `${NOTICE_ENDPOINT_PATH}/setting/board/${contentId}`,
    });

    if ("data" in response) return response.data.enabled;
    return response.enabled;
  }

  async toggleNotice(contentId: number): Promise<boolean> {
    // PUT /notice/setting/board/{contentId} — 단일 엔드포인트 토글(알림 켜기/끄기).
    // 경로에 board가 들어가지만 파라미터는 contentId다 — 게시글도 밸런스 게임도 같은 경로를 쓴다.
    // 응답 data.enabled가 토글 후 상태다. 다른 토글(숨김·차단)에서 봉투 없이 내려온 전례가 있어
    // 봉투 밖 형태도 함께 허용한다.
    const response = await this.httpClient.put<
      Envelope<{ boardId: number; enabled: boolean }> | { enabled: boolean }
    >({
      path: `${NOTICE_ENDPOINT_PATH}/setting/board/${contentId}`,
    });

    if ("data" in response) return response.data.enabled;
    return response.enabled;
  }

  async getImageUploadAuth(): Promise<ImageUploadAuth> {
    const response = await this.httpClient.get<Envelope<ImageUploadAuth>>({
      path: `${IMAGE_ENDPOINT_PATH}/auth`,
    });

    return response.data;
  }

  async registerImage(input: RegisterImageInput): Promise<RegisteredImage> {
    const response = await this.httpClient.post<Envelope<RegisteredImage>>({
      path: IMAGE_ENDPOINT_PATH,
      body: input,
    });

    return response.data;
  }

  async deleteImage(imageId: number): Promise<void> {
    // DELETE /image/{id} — 내 이미지 삭제(CDN 포함). 응답 본문은 없다.
    await this.httpClient.delete<unknown>({
      path: `${IMAGE_ENDPOINT_PATH}/${imageId}`,
    });
  }

  async createPost(
    input: CreatePostInput,
    idempotencyKey?: string,
  ): Promise<CreatedPost> {
    const response = await this.httpClient.post<Envelope<CreatedPost>>({
      path: BOARD_ENDPOINT_PATH,
      body: input,
      ...(idempotencyKey
        ? { headers: { "Idempotency-Key": idempotencyKey } }
        : {}),
    });

    return response.data;
  }

  async updatePost(postId: number, input: UpdatePostInput): Promise<void> {
    // PUT /board/{id} — 본인 게시글 수정. imageFileIdList는 남길 이미지 전체(서버가 목록을 통째로 교체).
    await this.httpClient.put<Envelope<unknown>>({
      path: `${BOARD_ENDPOINT_PATH}/${postId}`,
      body: input,
    });
  }

  async toggleBlock(userId: number): Promise<boolean> {
    // POST /user/block/{id} — 단일 엔드포인트 토글(차단/차단해제). 대상은 댓글이 아니라 작성자 회원이다.
    //
    // 응답은 다른 토글(좋아요/저장)처럼 data가 객체가 아니라 boolean 그 자체다
    // (실측: {"success":true,...,"data":true}). Swagger 스키마는 봉투 없는 raw boolean으로
    // 적혀 있어 실제와 다르므로, 둘 다 토글 후 상태로 읽는다.
    const response = await this.httpClient.post<Envelope<boolean> | boolean>({
      path: `${USER_ENDPOINT_PATH}/block/${userId}`,
    });

    return typeof response === "boolean" ? response : response.data;
  }

  async unblock(userId: number): Promise<void> {
    // DELETE /user/block/{id} — 해제 전용. 응답 data는 null이라 쓰지 않는다(성공 여부 = HTTP 상태).
    await this.httpClient.delete<Envelope<null>>({
      path: `${USER_ENDPOINT_PATH}/block/${userId}`,
    });
  }

  async getBlockedMembers(): Promise<BlockedMember[]> {
    // GET /user/block — 내가 차단한 회원 목록(최신순). 토글과 같은 컨트롤러라 봉투 밖 raw 배열도 함께 허용한다.
    const response = await this.httpClient.get<
      Envelope<BlockedMember[]> | BlockedMember[]
    >({
      path: `${USER_ENDPOINT_PATH}/block`,
    });

    const members = Array.isArray(response) ? response : response.data;
    return members ?? [];
  }
}
