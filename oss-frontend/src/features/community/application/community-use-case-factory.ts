import { CreateCommentUseCase } from "@/features/community/application/create-comment";
import { CreatePostUseCase } from "@/features/community/application/create-post";
import { UpdatePostUseCase } from "@/features/community/application/update-post";
import { CreateReportUseCase } from "@/features/community/application/create-report";
import { DeleteCommentUseCase } from "@/features/community/application/delete-comment";
import { RestoreCommentUseCase } from "@/features/community/application/restore-comment";
import { DeletePostUseCase } from "@/features/community/application/delete-post";
import { GetCommentThreadUseCase } from "@/features/community/application/get-comment-thread";
import { GetCommentsUseCase } from "@/features/community/application/get-comments";
import { GetMyBeltUseCase } from "@/features/community/application/get-my-belt";
import { GetMyRecordedCompetitionIdsUseCase } from "@/features/community/application/get-my-recorded-competition-ids";
import { GetImageUploadAuthUseCase } from "@/features/community/application/get-image-upload-auth";
import { GetRepliesUseCase } from "@/features/community/application/get-replies";
import { SaveMyBeltUseCase } from "@/features/community/application/save-my-belt";
import { RegisterImageUseCase } from "@/features/community/application/register-image";
import { DeleteImageUseCase } from "@/features/community/application/delete-image";
import { GetPostDetailUseCase } from "@/features/community/application/get-post-detail";
import { GetPostCategoriesUseCase } from "@/features/community/application/get-post-categories";
import { GetPostListUseCase } from "@/features/community/application/get-post-list";
import { GetMyPostListUseCase } from "@/features/community/application/get-my-post-list";
import { ToggleBookmarkUseCase } from "@/features/community/application/toggle-bookmark";
import { ToggleHideUseCase } from "@/features/community/application/toggle-hide";
import { GetNoticeEnabledUseCase } from "@/features/community/application/get-notice-enabled";
import { ToggleNoticeUseCase } from "@/features/community/application/toggle-notice";
import { ToggleCommentLikeUseCase } from "@/features/community/application/toggle-comment-like";
import { ToggleLikeUseCase } from "@/features/community/application/toggle-like";
import { BlockUserUseCase } from "@/features/community/application/block-user";
import { GetBlockedMembersUseCase } from "@/features/community/application/get-blocked-members";
import { UnblockUserUseCase } from "@/features/community/application/unblock-user";
import { GetBalanceGameDetailUseCase } from "@/features/community/application/get-balance-game-detail";
import { GetCurrentBalanceGameUseCase } from "@/features/community/application/get-current-balance-game";
import { GetParticipatedBalanceGamesUseCase } from "@/features/community/application/get-participated-balance-games";
import { RecordBalanceGameResultViewUseCase } from "@/features/community/application/record-balance-game-result-view";
import {
  RecordBalanceGameViewUseCase,
  RecordPostViewUseCase,
} from "@/features/community/application/record-content-view";
import { VoteBalanceGameUseCase } from "@/features/community/application/vote-balance-game";
import { GetInboxNotificationsUseCase } from "@/features/community/application/get-inbox-notifications";
import { MarkAllInboxNotificationsReadUseCase } from "@/features/community/application/mark-all-inbox-notifications-read";
import { MarkInboxNotificationReadUseCase } from "@/features/community/application/mark-inbox-notification-read";
import { ExternalBalanceGameRepository } from "@/features/community/infrastructure/external-balance-game-repository";
import { ExternalCommunityProfileRepository } from "@/features/community/infrastructure/external-community-profile-repository";
import { ExternalInboxNotificationRepository } from "@/features/community/infrastructure/external-inbox-notification-repository";
import { ExternalCommunityWriteRepository } from "@/features/community/infrastructure/external-community-write-repository";
import { ExternalPostRepository } from "@/features/community/infrastructure/external-post-repository";
import {
  createAuthedServerHttpClient,
  createServerHttpClient,
} from "@/shared/lib/http/create-server-http-client";

/**
 * community feature 조립부.
 *
 * 읽기(상세/댓글): 토큰이 있으면 authed 클라이언트로 viewer 상태까지 채우고, 없으면
 *   unauthed 클라이언트로 익명 조회한다(비로그인도 본문 열람 가능).
 * 쓰기(댓글/좋아요/북마크): 반드시 인증이 필요하므로 authed 클라이언트만 사용한다.
 *
 * Server Component와 Route Handler가 동일 use case를 공유한다(bootstrap/profile 패턴).
 */

/** 토큰 유무에 따라 읽기용 클라이언트를 고른다. */
function createReadRepository(
  accessToken: string | null,
): ExternalPostRepository {
  const httpClient = accessToken
    ? createAuthedServerHttpClient(accessToken)
    : createServerHttpClient();

  return new ExternalPostRepository(httpClient);
}

export function createGetPostCategoriesUseCase(
  accessToken: string | null,
): GetPostCategoriesUseCase {
  return new GetPostCategoriesUseCase(createReadRepository(accessToken));
}

export function createGetPostListUseCase(
  accessToken: string | null,
): GetPostListUseCase {
  return new GetPostListUseCase(createReadRepository(accessToken));
}

/** 내 커뮤니티 활동 목록. 읽기지만 로그인 전용이라 토큰을 강제한다. */
export function createGetMyPostListUseCase(
  accessToken: string,
): GetMyPostListUseCase {
  return new GetMyPostListUseCase(createReadRepository(accessToken));
}

export function createGetPostDetailUseCase(
  accessToken: string | null,
): GetPostDetailUseCase {
  return new GetPostDetailUseCase(createReadRepository(accessToken));
}

/** 글 상세 조회수 +1(#523). 비로그인도 셈 — 토큰이 있으면 붙여 작성자 본인은 첫 1회만 세게 한다. */
export function createRecordPostViewUseCase(
  accessToken: string | null,
): RecordPostViewUseCase {
  return new RecordPostViewUseCase(createReadRepository(accessToken));
}

export function createGetCommentsUseCase(
  accessToken: string | null,
): GetCommentsUseCase {
  return new GetCommentsUseCase(createReadRepository(accessToken));
}

/** 알림에서 연 댓글 하나(#596). 비로그인도 조회한다 — 토큰이 있으면 viewer 상태까지 채운다. */
export function createGetCommentThreadUseCase(
  accessToken: string | null,
): GetCommentThreadUseCase {
  return new GetCommentThreadUseCase(createReadRepository(accessToken));
}

export function createGetRepliesUseCase(
  accessToken: string | null,
): GetRepliesUseCase {
  return new GetRepliesUseCase(createReadRepository(accessToken));
}

/** 쓰기 use case는 인증 토큰을 강제한다. */
function createWriteRepository(
  accessToken: string,
): ExternalCommunityWriteRepository {
  const httpClient = createAuthedServerHttpClient(accessToken);

  return new ExternalCommunityWriteRepository(httpClient);
}

export function createCreateCommentUseCase(
  accessToken: string,
): CreateCommentUseCase {
  return new CreateCommentUseCase(createWriteRepository(accessToken));
}

export function createDeleteCommentUseCase(
  accessToken: string,
): DeleteCommentUseCase {
  return new DeleteCommentUseCase(createWriteRepository(accessToken));
}

export function createRestoreCommentUseCase(
  accessToken: string,
): RestoreCommentUseCase {
  return new RestoreCommentUseCase(createWriteRepository(accessToken));
}

export function createDeletePostUseCase(
  accessToken: string,
): DeletePostUseCase {
  return new DeletePostUseCase(createWriteRepository(accessToken));
}

export function createCreateReportUseCase(
  accessToken: string,
): CreateReportUseCase {
  return new CreateReportUseCase(createWriteRepository(accessToken));
}

export function createToggleLikeUseCase(
  accessToken: string,
): ToggleLikeUseCase {
  return new ToggleLikeUseCase(createWriteRepository(accessToken));
}

export function createToggleCommentLikeUseCase(
  accessToken: string,
): ToggleCommentLikeUseCase {
  return new ToggleCommentLikeUseCase(createWriteRepository(accessToken));
}

export function createToggleBookmarkUseCase(
  accessToken: string,
): ToggleBookmarkUseCase {
  return new ToggleBookmarkUseCase(createWriteRepository(accessToken));
}

export function createToggleHideUseCase(
  accessToken: string,
): ToggleHideUseCase {
  return new ToggleHideUseCase(createWriteRepository(accessToken));
}

export function createToggleNoticeUseCase(
  accessToken: string,
): ToggleNoticeUseCase {
  return new ToggleNoticeUseCase(createWriteRepository(accessToken));
}

/** 알림 수신 여부 조회. 토글과 같은 repository를 쓰고 인증이 필요하다. */
export function createGetNoticeEnabledUseCase(
  accessToken: string,
): GetNoticeEnabledUseCase {
  return new GetNoticeEnabledUseCase(createWriteRepository(accessToken));
}

export function createGetImageUploadAuthUseCase(
  accessToken: string,
): GetImageUploadAuthUseCase {
  return new GetImageUploadAuthUseCase(createWriteRepository(accessToken));
}

export function createRegisterImageUseCase(
  accessToken: string,
): RegisterImageUseCase {
  return new RegisterImageUseCase(createWriteRepository(accessToken));
}

export function createDeleteImageUseCase(
  accessToken: string,
): DeleteImageUseCase {
  return new DeleteImageUseCase(createWriteRepository(accessToken));
}

export function createCreatePostUseCase(
  accessToken: string,
): CreatePostUseCase {
  return new CreatePostUseCase(createWriteRepository(accessToken));
}

export function createUpdatePostUseCase(
  accessToken: string,
): UpdatePostUseCase {
  return new UpdatePostUseCase(createWriteRepository(accessToken));
}

export function createBlockUserUseCase(accessToken: string): BlockUserUseCase {
  return new BlockUserUseCase(createWriteRepository(accessToken));
}

export function createUnblockUserUseCase(
  accessToken: string,
): UnblockUserUseCase {
  return new UnblockUserUseCase(createWriteRepository(accessToken));
}

export function createGetBlockedMembersUseCase(
  accessToken: string,
): GetBlockedMembersUseCase {
  return new GetBlockedMembersUseCase(createWriteRepository(accessToken));
}

/**
 * 밸런스 게임 repository.
 *
 * 조회는 비로그인도 가능하고(토큰이 있으면 myVote가 채워진다), 투표는 인증이 필요하다.
 * 두 동작이 같은 업스트림 컨트롤러라 구현 하나를 토큰 유무만 달리해 조립한다.
 */
function createBalanceGameRepository(
  accessToken: string | null,
): ExternalBalanceGameRepository {
  const httpClient = accessToken
    ? createAuthedServerHttpClient(accessToken)
    : createServerHttpClient();

  return new ExternalBalanceGameRepository(httpClient);
}

export function createGetCurrentBalanceGameUseCase(
  accessToken: string | null,
): GetCurrentBalanceGameUseCase {
  return new GetCurrentBalanceGameUseCase(
    createBalanceGameRepository(accessToken),
  );
}

/** 상세 단건 조회. 열람은 비로그인도 가능하므로 토큰은 선택 — 있으면 myVote·isLiked가 채워진다. */
export function createGetBalanceGameDetailUseCase(
  accessToken: string | null,
): GetBalanceGameDetailUseCase {
  return new GetBalanceGameDetailUseCase(
    createBalanceGameRepository(accessToken),
  );
}

/** 밸런스 게임 상세 조회수 +1(#523). 비로그인도 셈. */
export function createRecordBalanceGameViewUseCase(
  accessToken: string | null,
): RecordBalanceGameViewUseCase {
  return new RecordBalanceGameViewUseCase(
    createBalanceGameRepository(accessToken),
  );
}

/** 끝난 판 결과를 본 것으로 남긴다(#685). 로그인 전용이라 토큰을 강제한다. */
export function createRecordBalanceGameResultViewUseCase(
  accessToken: string,
): RecordBalanceGameResultViewUseCase {
  return new RecordBalanceGameResultViewUseCase(
    createBalanceGameRepository(accessToken),
  );
}

/**
 * 참여한 밸런스 게임 목록. 로그인 전용이라 토큰을 강제한다.
 */
export function createGetParticipatedBalanceGamesUseCase(
  accessToken: string,
): GetParticipatedBalanceGamesUseCase {
  return new GetParticipatedBalanceGamesUseCase(
    createBalanceGameRepository(accessToken),
  );
}

/** 투표는 인증 전용이라 토큰을 강제한다(쓰기 use case와 동일 원칙). */
export function createVoteBalanceGameUseCase(
  accessToken: string,
): VoteBalanceGameUseCase {
  return new VoteBalanceGameUseCase(createBalanceGameRepository(accessToken));
}

/** 알림함(#187). 목록 · 읽음 처리 모두 로그인 전용이라 토큰을 강제한다. */
function createInboxNotificationRepository(
  accessToken: string,
): ExternalInboxNotificationRepository {
  return new ExternalInboxNotificationRepository(
    createAuthedServerHttpClient(accessToken),
  );
}

export function createGetInboxNotificationsUseCase(
  accessToken: string,
): GetInboxNotificationsUseCase {
  return new GetInboxNotificationsUseCase(
    createInboxNotificationRepository(accessToken),
  );
}

export function createMarkInboxNotificationReadUseCase(
  accessToken: string,
): MarkInboxNotificationReadUseCase {
  return new MarkInboxNotificationReadUseCase(
    createInboxNotificationRepository(accessToken),
  );
}

export function createMarkAllInboxNotificationsReadUseCase(
  accessToken: string,
): MarkAllInboxNotificationsReadUseCase {
  return new MarkAllInboxNotificationsReadUseCase(
    createInboxNotificationRepository(accessToken),
  );
}

function createCommunityProfileRepository(
  accessToken: string,
): ExternalCommunityProfileRepository {
  return new ExternalCommunityProfileRepository(
    createAuthedServerHttpClient(accessToken),
  );
}

export function createGetMyBeltUseCase(accessToken: string): GetMyBeltUseCase {
  return new GetMyBeltUseCase(createCommunityProfileRepository(accessToken));
}

export function createGetMyRecordedCompetitionIdsUseCase(
  accessToken: string,
): GetMyRecordedCompetitionIdsUseCase {
  return new GetMyRecordedCompetitionIdsUseCase(
    createCommunityProfileRepository(accessToken),
  );
}

export function createSaveMyBeltUseCase(
  accessToken: string,
): SaveMyBeltUseCase {
  return new SaveMyBeltUseCase(createCommunityProfileRepository(accessToken));
}
