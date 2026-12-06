import { NextResponse } from "next/server";

import { normalizeAccountSuspensionBody } from "@/features/community/application/normalize-account-suspension-error";
import { isCompetitionEnabled } from "@/features/competition/application/is-competition-enabled";
import { SessionRequiredError, requireSessionToken } from "@/shared/lib/auth";
import { HttpError, clientErrorDetails } from "@/shared/lib/http";
import type { ApiErrorResponse } from "@/shared/types/api";

/**
 * community BFF route 공통 헬퍼.
 *
 * 네 개의 route(상세/댓글/좋아요/북마크)가 반복하는 BFF 책임 — 경로 파라미터 검증,
 * 세션 가드, HttpError → 표준 에러 응답 변환 — 을 한곳에 모은다.
 * 비즈니스 로직이 아니라 HTTP 응답 형태(presentation) 책임이므로 app/api 아래에 둔다.
 */

export function jsonError(
  message: string,
  statusCode: number,
  details?: unknown,
) {
  return NextResponse.json<ApiErrorResponse>(
    { success: false, message, statusCode, details },
    { status: statusCode },
  );
}

/**
 * `[id]` 동적 세그먼트를 양의 정수로 파싱한다.
 * 실패하면 400 응답을 반환하므로 호출부는 `if ("response" in r) return r.response` 로 분기한다.
 */
export function parsePostId(
  raw: string,
): { postId: number } | { response: NextResponse } {
  const postId = Number(raw);
  if (!Number.isInteger(postId) || postId <= 0) {
    return { response: jsonError("잘못된 게시글 ID입니다.", 400) };
  }

  return { postId };
}

/**
 * 댓글 `[id]` 동적 세그먼트를 양의 정수로 파싱한다(parsePostId와 동일 규약).
 */
export function parseCommentId(
  raw: string,
): { commentId: number } | { response: NextResponse } {
  const commentId = Number(raw);
  if (!Number.isInteger(commentId) || commentId <= 0) {
    return { response: jsonError("잘못된 댓글 ID입니다.", 400) };
  }

  return { commentId };
}

/** 이미지 `[id]` 동적 세그먼트를 양의 정수로 파싱한다(parsePostId와 동일 규약). */
export function parseImageId(
  raw: string,
): { imageId: number } | { response: NextResponse } {
  const imageId = Number(raw);
  if (!Number.isInteger(imageId) || imageId <= 0) {
    return { response: jsonError("잘못된 이미지 ID입니다.", 400) };
  }

  return { imageId };
}

/**
 * 보호된 쓰기 진입부의 세션 가드.
 * 토큰이 있으면 반환, 없으면 401 응답을 반환한다.
 */
export async function requireSessionOr401(): Promise<
  { accessToken: string } | { response: NextResponse }
> {
  try {
    const accessToken = await requireSessionToken();
    return { accessToken };
  } catch (error) {
    if (error instanceof SessionRequiredError) {
      return { response: jsonError("로그인이 필요합니다.", 401) };
    }
    throw error;
  }
}

/**
 * 업스트림 호출 실패를 표준 에러 응답으로 변환한다.
 * - HttpError: 상태코드 그대로 전달(401/403은 재로그인 유도 메시지). 본문은 4xx만 details로 싣는다(clientErrorDetails).
 * - 그 외(예: env 누락): 진짜 500.
 */
export function toErrorResponse(
  error: unknown,
  context: string,
  fallbackMessage: string,
): NextResponse {
  if (error instanceof HttpError) {
    console.error(
      `[community:${context}] upstream call failed:`,
      error.status,
      error.url,
      error.body,
    );

    const message =
      error.status === 401 || error.status === 403
        ? "인증에 실패했습니다. 다시 로그인해 주세요."
        : fallbackMessage;

    // 정지 거절(403 U0017)은 끝나는 때를 화면이 읽을 수 있게 KST 오프셋을 붙여 넘긴다.
    return jsonError(
      message,
      error.status,
      normalizeAccountSuspensionBody(clientErrorDetails(error)),
    );
  }

  console.error(`[community:${context}] unexpected (non-HTTP) error:`, error);
  return jsonError(fallbackMessage, 500);
}

/**
 * 컨텐츠 `[contentId]` 동적 세그먼트를 양의 정수로 파싱한다(parsePostId와 동일 규약).
 *
 * 밸런스 게임처럼 식별자가 게시글 id가 아니라 컨텐츠 id인 라우트가 쓴다. 값의 성격이 달라
 * 에러 문구도 달라야 하므로 parsePostId를 재사용하지 않는다.
 */
export function parseContentId(
  raw: string,
): { contentId: number } | { response: NextResponse } {
  const contentId = Number(raw);
  if (!Number.isInteger(contentId) || contentId <= 0) {
    return { response: jsonError("잘못된 컨텐츠 ID입니다.", 400) };
  }

  return { contentId };
}

/**
 * 유저 `[id]` 동적 세그먼트를 양의 정수로 파싱한다(parsePostId와 동일 규약).
 * 차단처럼 대상이 컨텐츠가 아니라 회원인 라우트가 쓴다.
 */
export function parseUserId(
  raw: string,
): { userId: number } | { response: NextResponse } {
  const userId = Number(raw);
  if (!Number.isInteger(userId) || userId <= 0) {
    return { response: jsonError("잘못된 유저 ID입니다.", 400) };
  }

  return { userId };
}

/** 게시글 생성/수정 body 공통 필드(둘 다 업스트림 계약이 같다). */
export type PostBodyFields = {
  categoryId: number;
  title: string;
  body: string;
  imageFileIdList: number[];
  tags: string[];
  /**
   * 고른 대회(#421). 양의 정수가 아니면 null — 수정에서는 연결을 푼다(#417).
   * 대회 화면이 꺼진 배포에서는 키를 아예 빼 업스트림에 싣지 않는다.
   */
  competitionId?: number | null;
};

/**
 * 게시글 생성/수정 요청 body를 파싱·정리한다. 파싱 실패는 빈 값으로 흘려보내 호출부의 검증(400)에 맡긴다.
 * - imageFileIdList: 정수 id만 통과(잘못된 항목 제거), 없으면 빈 배열
 * - tags: 문자열만 통과 + 공백 제거 + 빈 값 제거(정규화 자체는 화면과 서버가 한다)
 * - competitionId: 양의 정수만, 아니면 null. 대회 화면이 꺼진 배포(COMPETITION_ENABLED)에서는 키를 뺀다.
 */
export async function parsePostBody(request: Request): Promise<PostBodyFields> {
  const fields: PostBodyFields = {
    categoryId: NaN,
    title: "",
    body: "",
    imageFileIdList: [],
    tags: [],
    competitionId: null,
  };
  try {
    const json = await request.json();
    fields.categoryId = Number(json?.categoryId);
    fields.title = String(json?.title ?? "").trim();
    fields.body = String(json?.body ?? "").trim();
    fields.imageFileIdList = Array.isArray(json?.imageFileIdList)
      ? json.imageFileIdList.map(Number).filter(Number.isInteger)
      : [];
    fields.tags = Array.isArray(json?.tags)
      ? json.tags
          .filter((tag: unknown): tag is string => typeof tag === "string")
          .map((tag: string) => tag.trim())
          .filter((tag: string) => tag.length > 0)
      : [];
    const competitionId = Number(json?.competitionId);
    fields.competitionId =
      Number.isSafeInteger(competitionId) && competitionId > 0
        ? competitionId
        : null;
  } catch {
    // 파싱 실패는 호출부 검증에서 400으로 처리된다.
  }
  // 대회 화면이 꺼진 배포(대회 API가 없는 백엔드)에는 대회를 싣지 않는다 — 키 자체를 뺀다.
  if (!isCompetitionEnabled()) delete fields.competitionId;
  return fields;
}

/** 생성/수정 공통 검증 — 실패하면 400 응답, 통과하면 null. */
export function validatePostBody(fields: PostBodyFields) {
  if (!Number.isInteger(fields.categoryId) || fields.categoryId <= 0) {
    return jsonError("유효한 카테고리를 선택해 주세요.", 400);
  }
  // 내용은 선택이다(#589, backend#264) — 비면 서버가 ""로 저장하고, 수정에서는 내용을 지운다.
  if (!fields.title) {
    return jsonError("제목을 입력해 주세요.", 400);
  }
  return null;
}

/**
 * 알림 `[id]` 동적 세그먼트를 양의 정수로 파싱한다(parsePostId와 동일 규약).
 */
export function parseNotificationId(
  raw: string,
): { notificationId: number } | { response: NextResponse } {
  const notificationId = Number(raw);
  if (!Number.isInteger(notificationId) || notificationId <= 0) {
    return { response: jsonError("잘못된 알림 ID입니다.", 400) };
  }

  return { notificationId };
}
