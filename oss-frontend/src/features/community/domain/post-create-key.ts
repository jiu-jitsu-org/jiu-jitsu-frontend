import type { CreatePostInput } from "./post";

/** 서버가 받는 Idempotency-Key 최대 길이(backend#321). */
export const IDEMPOTENCY_KEY_MAX_LENGTH = 128;

/**
 * 글 만들기 한 번의 시도 — 같은 글 내용(fingerprint)이면 같은 키로 다시 보내
 * 타임아웃·네트워크 실패 뒤 재시도나 다시 누르기가 글을 두 번 만들지 않게 한다.
 */
export type CreatePostAttempt = {
  fingerprint: string;
  key: string;
};

/** 같은 글인지 가르는 값 — 서버에 보내는 내용 전부(제목·본문·사진·태그·대회·카테고리)로 만든다. */
export function createPostFingerprint(input: CreatePostInput): string {
  return JSON.stringify([
    input.categoryId,
    input.title,
    input.body,
    input.imageFileIdList,
    input.tags,
    input.competitionId ?? null,
  ]);
}

/**
 * 이전 시도와 글 내용이 같으면 그 키를 그대로, 다르거나 처음이면 새 키를 만든 시도를 돌려준다.
 * 내용을 고친 글은 다른 글이라 새 키여야 한다 — 서버는 같은 키면 처음 글을 돌려주기 때문이다.
 */
export function resolveCreatePostAttempt(
  previous: CreatePostAttempt | null,
  fingerprint: string,
  generateKey: () => string,
): CreatePostAttempt {
  if (previous && previous.fingerprint === fingerprint) return previous;
  return { fingerprint, key: generateKey() };
}

/** 요청 헤더 값을 서버가 받는 키로 정리한다. 비었거나 128자를 넘으면 쓰지 않는다(undefined). */
export function parseIdempotencyKey(raw: string | null): string | undefined {
  const key = raw?.trim() ?? "";
  return key.length > 0 && key.length <= IDEMPOTENCY_KEY_MAX_LENGTH
    ? key
    : undefined;
}
