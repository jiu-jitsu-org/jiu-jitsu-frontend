import { HttpError } from "./http-error";

/**
 * 업스트림 표준 에러 봉투.
 *
 * 성공 응답은 봉투 없이 데이터가 바로 온다(예: GET /board/{id}). 반면 에러 응답은
 * `{ success:false, code, message }` 형태로 오므로, code로 케이스를 분기한다.
 */
export type ApiErrorBody = {
  success: false;
  code: string;
  message: string;
};

/**
 * 자주 쓰는 에러 코드. 여러 도메인/화면에서 분기에 재사용한다.
 * (업스트림 Swagger 기준 — 새 코드는 여기에 추가해 한곳에서 관리)
 */
export const ApiErrorCode = {
  /** 400 잘못된 요청 파라미터. */
  WRONG_PARAMETER: "R0002",
  /** 404 존재하지 않는 이미지 파일. 게시글 등록·수정의 imageFileIdList 중 서버에서 지워진(TEMP 만료) id가 있을 때. */
  IMAGE_FILE_NOT_FOUND: "C0000",
  /** 404 존재하지 않는 게시글. */
  BOARD_NOT_FOUND: "C0002",
  /** 400 금칙어가 들어 있어 글·댓글 등록을 거절(backend#237). 어느 단어인지는 화면에 알리지 않는다. */
  FORBIDDEN_WORD: "C0016",
  /** 400 이미 신고한 게시글·댓글. 동일 대상 중복 신고를 서버가 막을 때. */
  ALREADY_REPORTED: "U0008",
  /**
   * 403 정지 · 영구 차단된 계정의 쓰기 거절(backend#342). `data.suspendedUntil`에 정지가 끝나는 때(영구면 null).
   * 다른 403(로그인 필요 등)과 같은 상태코드라 코드로 가른다.
   */
  ACCOUNT_SUSPENDED: "U0017",
  /** 403 만료된 액세스 토큰. 브라우저는 bffFetch가 네이티브 갱신·재시도로 처리한다. */
  EXPIRED_TOKEN: "A0003",
  /**
   * 401 유효하지 않은 액세스 토큰(서명이 맞지 않거나 서버가 더는 받지 않는 토큰). 토큰이 붙어 있으면 공개 조회도
   * 이 코드로 거절된다. 만료(A0003)와 같이 앱에 갱신을 맡긴다 — `isRefreshableAuthCode`.
   */
  INVALID_TOKEN: "A0006",
  /**
   * 403 영구 이용 정지(backend#371). 서버는 로그인 · 토큰 재발급에서만 이 코드를 주고(웹은 둘 다 부르지 않음),
   * 이미 받은 토큰의 쓰기는 U0017(끝나는 때 없음)로 거절한다 — 웹은 그 거절을 앱 차단 화면에 넘긴다(#716).
   * 서버가 다른 API에도 이 코드를 주게 되면 처리 방식을 따로 정한다. 갱신 대상(`isRefreshableAuthCode`)에
   * 넣으면 차단 화면을 모르는 앱에서 15초 기다린 뒤 '로그인 만료'로 안내하게 된다.
   */
  ACCOUNT_PERMANENTLY_BANNED: "U0018",
  /** 429 글 · 댓글 · 신고 요청 횟수 초과. 잠시 뒤 다시 하면 된다. */
  RATE_LIMIT_EXCEEDED: "R0020",
  /** 500 서버 오류. */
  SERVER_ERROR: "SY002",
} as const;

/**
 * 앱에 토큰 갱신을 맡기면 풀릴 수 있는 인증 실패인지 — 만료(A0003) · 무효(A0006).
 * refreshToken은 네이티브에만 있어 웹은 갱신을 위임하고 다시 부른다(브라우저 bffFetch, SSR "session-expired",
 * 대회 Server Action "expired"). 갱신이 안 되면 앱이 세션 만료로 정리한다.
 */
export function isRefreshableAuthCode(code: unknown): boolean {
  return (
    code === ApiErrorCode.EXPIRED_TOKEN || code === ApiErrorCode.INVALID_TOKEN
  );
}

/**
 * 로그인 안내를 띄울 실패인지 — 401 중 무효 토큰(A0006)은 뺀다.
 * A0006은 bffFetch가 이미 앱에 갱신을 맡겼다가 안 된 응답이다. 갱신이 끝내 안 되면 앱이 "로그인 만료" 알럿과
 * 게스트 전환을 하므로, 여기서 로그인 안내까지 띄우면 알럿이 겹친다. 만료(A0003, 403)처럼 일반 실패로 둔다.
 * 코드 없는 401(BFF가 세션 쿠키가 없어 막음)은 지금처럼 로그인 안내.
 */
export function isLoginRequiredFailure(
  status: number | undefined,
  code: unknown,
): boolean {
  return status === 401 && code !== ApiErrorCode.INVALID_TOKEN;
}

export function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const body = value as Record<string, unknown>;
  return (
    body.success === false &&
    typeof body.code === "string" &&
    typeof body.message === "string"
  );
}

/**
 * 정규화된 API 에러.
 *
 * code(분기용) + message(표시/로깅) + status를 갖는다. 호출부는 `instanceof ApiError`로 받아
 * `error.code`에 맞춰 처리한다(예: BOARD_NOT_FOUND → 404 화면).
 */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * 임의 에러(HttpClient의 HttpError 등)를 ApiError로 변환한다.
 * 에러 봉투에 code/message가 있으면 그대로 사용하고, 없으면 서버 오류로 본다.
 */
export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (error instanceof HttpError) {
    if (isApiErrorBody(error.body)) {
      return new ApiError(error.body.code, error.body.message, error.status);
    }
    return new ApiError(ApiErrorCode.SERVER_ERROR, error.message, error.status);
  }

  const message = error instanceof Error ? error.message : String(error);
  return new ApiError(ApiErrorCode.SERVER_ERROR, message, 500);
}
