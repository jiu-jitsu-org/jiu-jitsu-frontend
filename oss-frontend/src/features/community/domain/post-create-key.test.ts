import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createPostFingerprint,
  parseIdempotencyKey,
  resolveCreatePostAttempt,
} from "@/features/community/domain/post-create-key";

const input = {
  categoryId: 1,
  title: "제목",
  body: "내용",
  imageFileIdList: [3, 4],
  tags: ["bjj"],
  competitionId: null,
};

test("같은 글 내용으로 다시 보내면 같은 키를 쓴다", () => {
  let count = 0;
  const generate = () => `key-${++count}`;
  const first = resolveCreatePostAttempt(
    null,
    createPostFingerprint(input),
    generate,
  );
  const retry = resolveCreatePostAttempt(
    first,
    createPostFingerprint({ ...input }),
    generate,
  );
  assert.equal(retry.key, first.key);
  assert.equal(count, 1);
});

test("내용을 고치면 새 키를 쓴다", () => {
  let count = 0;
  const generate = () => `key-${++count}`;
  const first = resolveCreatePostAttempt(
    null,
    createPostFingerprint(input),
    generate,
  );
  for (const edited of [
    { ...input, title: "다른 제목" },
    { ...input, body: "" },
    { ...input, imageFileIdList: [3] },
    { ...input, tags: [] },
    { ...input, competitionId: 7 },
    { ...input, categoryId: 2 },
  ]) {
    const next = resolveCreatePostAttempt(
      first,
      createPostFingerprint(edited),
      generate,
    );
    assert.notEqual(next.key, first.key);
  }
});

test("대회를 생략한 것과 null은 같은 글이다", () => {
  const omitted = {
    categoryId: input.categoryId,
    title: input.title,
    body: input.body,
    imageFileIdList: input.imageFileIdList,
    tags: input.tags,
  };
  assert.equal(createPostFingerprint(omitted), createPostFingerprint(input));
});

test("키는 비었거나 128자를 넘으면 쓰지 않는다", () => {
  assert.equal(parseIdempotencyKey(null), undefined);
  assert.equal(parseIdempotencyKey("  "), undefined);
  assert.equal(parseIdempotencyKey("a".repeat(129)), undefined);
  assert.equal(parseIdempotencyKey("a".repeat(128)), "a".repeat(128));
  assert.equal(parseIdempotencyKey(" abc "), "abc");
});
