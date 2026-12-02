import assert from "node:assert/strict";
import { test } from "node:test";

import { POST_TITLE_MAX_LENGTH } from "@/features/community/domain/post";
import { parsePostWritePrefill } from "@/features/community/domain/post-write-prefill";

const categories = [
  { id: 1, name: "자유", description: "", weeklyTopic: null },
];

test("제한 길이 끝에 걸린 이모지는 반쪽을 남기지 않는다", () => {
  const raw = `${"가".repeat(POST_TITLE_MAX_LENGTH - 1)}🥋끝`;
  const { title } = parsePostWritePrefill({ title: raw }, categories);
  assert.equal(title, "가".repeat(POST_TITLE_MAX_LENGTH - 1));
  assert.equal(/\p{Cs}/u.test(title), false);
});

test("제한 안의 이모지는 그대로 둔다", () => {
  const raw = `${"가".repeat(POST_TITLE_MAX_LENGTH - 2)}🥋끝`;
  const { title } = parsePostWritePrefill({ title: raw }, categories);
  assert.equal(title, `${"가".repeat(POST_TITLE_MAX_LENGTH - 2)}🥋`);
});

test("주소에 섞인 짝 없는 반쪽 글자도 지운다", () => {
  const { title } = parsePostWritePrefill(
    { title: "오픈\uD83C매트" },
    categories,
  );
  assert.equal(title, "오픈매트");
});

test("줄바꿈은 공백으로 바꾸고 앞뒤 공백은 지운다", () => {
  const { title } = parsePostWritePrefill(
    { title: "  노기\n대회  " },
    categories,
  );
  assert.equal(title, "노기 대회");
});
