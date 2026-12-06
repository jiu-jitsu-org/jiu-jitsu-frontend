import assert from "node:assert/strict";
import { test } from "node:test";

import {
  accountSuspendedMessage,
  readAccountSuspension,
} from "@/features/community/domain/account-suspension";
import { normalizeAccountSuspensionBody } from "@/features/community/infrastructure/account-suspension-dto";

test("403 U0017은 정지 거절로 읽고 끝나는 때를 꺼낸다", () => {
  assert.deepEqual(
    readAccountSuspension({
      success: false,
      code: "U0017",
      message: "정지된 계정입니다. 쓰기 기능이 제한됩니다.",
      data: { suspendedUntil: "2026-12-20T15:00:00+09:00" },
    }),
    { until: "2026-12-20T15:00:00+09:00" },
  );
});

test("영구 차단(suspendedUntil null)·끝나는 때를 읽을 수 없으면 until은 null", () => {
  assert.deepEqual(
    readAccountSuspension({ code: "U0017", data: { suspendedUntil: null } }),
    { until: null },
  );
  assert.deepEqual(readAccountSuspension({ code: "U0017" }), { until: null });
  assert.deepEqual(
    readAccountSuspension({ code: "U0017", data: { suspendedUntil: "언젠가" } }),
    { until: null },
  );
});

test("다른 403(로그인 필요 U0001 · 만료 토큰 A0003)과 본문 없음은 정지 거절이 아니다", () => {
  assert.equal(readAccountSuspension({ code: "U0001", data: null }), null);
  assert.equal(readAccountSuspension({ code: "A0003" }), null);
  assert.equal(readAccountSuspension(undefined), null);
  assert.equal(readAccountSuspension(null), null);
  assert.equal(readAccountSuspension("U0017"), null);
});

test("기간 정지는 끝나는 때(KST 오전/오후 h시)까지 막힌다고 알린다", () => {
  const until = { until: "2026-12-20T15:00:00+09:00" };
  assert.equal(
    accountSuspendedMessage(until, "write"),
    "이용이 제한된 계정이에요. 12월 20일 오후 3시까지 글 · 댓글을 쓸 수 없어요.",
  );
  assert.equal(
    accountSuspendedMessage(until, "like"),
    "이용이 제한된 계정이에요. 12월 20일 오후 3시까지 좋아요를 누를 수 없어요.",
  );
  assert.equal(
    accountSuspendedMessage(until, "vote"),
    "이용이 제한된 계정이에요. 12월 20일 오후 3시까지 투표할 수 없어요.",
  );
  assert.equal(
    accountSuspendedMessage(until, "report"),
    "이용이 제한된 계정이에요. 12월 20일 오후 3시까지 신고할 수 없어요.",
  );
});

test("시각은 기기 타임존이 아니라 KST로, 분이 있으면 분까지, 0시·12시도 읽기 쉽게 쓴다", () => {
  // UTC로 온 값도 KST로 바꿔 읽는다(06:30Z = KST 15:30).
  assert.match(
    accountSuspendedMessage({ until: "2026-12-20T06:30:00Z" }, "write"),
    /12월 20일 오후 3시 30분까지/,
  );
  assert.match(
    accountSuspendedMessage({ until: "2027-01-05T00:00:00+09:00" }, "write"),
    /1월 5일 오전 12시까지/,
  );
  assert.match(
    accountSuspendedMessage({ until: "2026-12-20T12:00:00+09:00" }, "write"),
    /12월 20일 오후 12시까지/,
  );
  assert.match(
    accountSuspendedMessage({ until: "2026-12-20T09:05:00+09:00" }, "write"),
    /12월 20일 오전 9시 5분까지/,
  );
});

test("영구 차단은 끝나는 때 없이 알린다", () => {
  assert.equal(
    accountSuspendedMessage({ until: null }, "write"),
    "이용이 제한된 계정이라 글 · 댓글을 쓸 수 없어요.",
  );
  assert.equal(
    accountSuspendedMessage({ until: null }, "like"),
    "이용이 제한된 계정이라 좋아요를 누를 수 없어요.",
  );
});

test("BFF는 타임존 없는 서버 시각(KST)에 +09:00을 붙이고, 다른 오류 본문은 그대로 둔다", () => {
  assert.deepEqual(
    normalizeAccountSuspensionBody({
      success: false,
      code: "U0017",
      message: "정지된 계정입니다. 쓰기 기능이 제한됩니다.",
      data: { suspendedUntil: "2026-12-20T15:00:00.123456" },
    }),
    {
      success: false,
      code: "U0017",
      message: "정지된 계정입니다. 쓰기 기능이 제한됩니다.",
      data: { suspendedUntil: "2026-12-20T15:00:00.123+09:00" },
    },
  );
  assert.deepEqual(
    normalizeAccountSuspensionBody({ code: "U0017", data: { suspendedUntil: null } }),
    { code: "U0017", data: { suspendedUntil: null } },
  );
  const other = { code: "U0001", message: "로그인이 필요합니다." };
  assert.equal(normalizeAccountSuspensionBody(other), other);
  assert.equal(normalizeAccountSuspensionBody(undefined), undefined);
});
