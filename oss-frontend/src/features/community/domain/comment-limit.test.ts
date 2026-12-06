import assert from "node:assert/strict";
import { test } from "node:test";

import { COMMENT_MAX_LENGTH, isCommentTooLong } from "@/features/community/domain/comment";

test("댓글 상한은 1,000자이고 서버처럼 UTF-16 코드 유닛으로 센다", () => {
  assert.equal(COMMENT_MAX_LENGTH, 1000);
  assert.equal(isCommentTooLong("가".repeat(1000)), false);
  assert.equal(isCommentTooLong("가".repeat(1001)), true);
  // 이모지는 2로 센다 — 500개면 1,000이라 통과, 한 글자 더하면 넘는다.
  assert.equal(isCommentTooLong("😀".repeat(500)), false);
  assert.equal(isCommentTooLong(`${"😀".repeat(500)}a`), true);
});
