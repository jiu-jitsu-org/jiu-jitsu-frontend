import assert from "node:assert/strict";
import { test } from "node:test";

import {
  accountSuspendedNotice,
  isPermanentSuspension,
  readAccountSuspension,
  type AccountSuspension,
} from "@/features/community/domain/account-suspension";
import { normalizeAccountSuspensionBody } from "@/features/community/infrastructure/account-suspension-dto";
import { isRefreshableAuthCode } from "@/shared/lib/http/api-error";
import {
  SessionRefreshError,
  waitForSessionRefresh,
} from "@/shared/lib/native-bridge/session-refresh";

const NONE: AccountSuspension = {
  until: null,
  startedAt: null,
  reason: null,
  reasonDetail: null,
};

test("403 U0017은 정지 거절로 읽고 끝나는 때 · 시작한 때 · 사유를 꺼낸다", () => {
  assert.deepEqual(
    readAccountSuspension({
      success: false,
      code: "U0017",
      message: "정지된 계정입니다. 쓰기 기능이 제한됩니다.",
      data: {
        suspendedUntil: "2026-12-20T15:00:00+09:00",
        sanctionReason: "PROFANITY",
        reasonDetail: null,
        startedAt: "2026-12-13T15:00:00+09:00",
      },
    }),
    {
      until: "2026-12-20T15:00:00+09:00",
      startedAt: "2026-12-13T15:00:00+09:00",
      reason: "PROFANITY",
      reasonDetail: null,
    },
  );
});

test("값이 없거나 읽을 수 없으면 null — 모르는 사유 코드도 null", () => {
  assert.deepEqual(
    readAccountSuspension({ code: "U0017", data: { suspendedUntil: null } }),
    NONE,
  );
  assert.deepEqual(readAccountSuspension({ code: "U0017" }), NONE);
  assert.deepEqual(
    readAccountSuspension({
      code: "U0017",
      data: { suspendedUntil: "언젠가", sanctionReason: "UNKNOWN", reasonDetail: "  " },
    }),
    NONE,
  );
});

test("다른 403(로그인 필요 U0001 · 만료 토큰 A0003)과 본문 없음은 정지 거절이 아니다", () => {
  assert.equal(readAccountSuspension({ code: "U0001", data: null }), null);
  assert.equal(readAccountSuspension({ code: "A0003" }), null);
  assert.equal(readAccountSuspension(undefined), null);
  assert.equal(readAccountSuspension(null), null);
  assert.equal(readAccountSuspension("U0017"), null);
});

test("기간 정지는 끝나는 때(M월 D일 HH:mm)를 제목에, 사유 · 이의 제기 기한을 본문에 쓴다", () => {
  assert.deepEqual(
    accountSuspendedNotice({
      until: "2026-12-20T15:00:00+09:00",
      startedAt: "2026-12-13T15:00:00+09:00",
      reason: "PROFANITY",
      reasonDetail: null,
    }),
    {
      title: "12월 20일 15:00까지 제한돼요",
      message:
        "운영정책 위반(욕설·비방) 때문이에요. 이의는 12월 13일부터 7일 안에 메일로 알려 주세요.",
    },
  );
});

test("시각은 기기 타임존이 아니라 KST로 쓴다", () => {
  // UTC로 온 값도 KST로 바꿔 읽는다(06:30Z = KST 15:30, 15:10Z = 다음 날 00:10).
  const notice = accountSuspendedNotice({
    ...NONE,
    until: "2026-12-20T06:30:00Z",
    startedAt: "2026-12-12T15:10:00Z",
  });
  assert.equal(notice.title, "12월 20일 15:30까지 제한돼요");
  assert.match(notice.message, /이의는 12월 13일부터/);
  assert.equal(
    accountSuspendedNotice({ ...NONE, until: "2027-01-05T09:05:00+09:00" }).title,
    "1월 5일 09:05까지 제한돼요",
  );
});

test("사유 — 기타는 운영자가 적은 사유(12자 넘으면 말줄임), 모르면 괄호 없이", () => {
  const until = "2026-12-20T15:00:00+09:00";
  assert.match(
    accountSuspendedNotice({ ...NONE, until, reason: "OTHER", reasonDetail: "도배" })
      .message,
    /^운영정책 위반\(도배\) 때문이에요\./,
  );
  assert.match(
    accountSuspendedNotice({
      ...NONE,
      until,
      reason: "OTHER",
      reasonDetail: "같은 글을 여러 번 올려 도배한 경우",
    }).message,
    /^운영정책 위반\(같은 글을 여러 번 올\u2026\) 때문이에요\./,
  );
  assert.match(
    accountSuspendedNotice({ ...NONE, until, reason: "OTHER" }).message,
    /^운영정책 위반\(기타\) 때문이에요\./,
  );
  assert.equal(
    accountSuspendedNotice({ ...NONE, until }).message,
    "운영정책 위반 때문이에요. 이의는 제한된 날부터 7일 안에 메일로 알려 주세요.",
  );
});

test("영구 차단(끝나는 때 없음)은 제목만 다르고 본문은 같은 틀", () => {
  assert.deepEqual(
    accountSuspendedNotice({
      ...NONE,
      startedAt: "2026-12-10T10:00:00+09:00",
      reason: "HATE",
    }),
    {
      title: "계정 이용이 영구히 제한됐어요",
      message:
        "운영정책 위반(혐오·괴롭힘) 때문이에요. 이의는 12월 10일부터 7일 안에 메일로 알려 주세요.",
    },
  );
});

test("BFF는 타임존 없는 서버 시각(KST)에 +09:00을 붙이고, 다른 오류 본문은 그대로 둔다", () => {
  assert.deepEqual(
    normalizeAccountSuspensionBody({
      success: false,
      code: "U0017",
      message: "정지된 계정입니다. 쓰기 기능이 제한됩니다.",
      data: {
        suspendedUntil: "2026-12-20T15:00:00.123456",
        sanctionReason: "ADVERTISING",
        reasonDetail: null,
        startedAt: "2026-12-13T15:00:00.654321",
      },
    }),
    {
      success: false,
      code: "U0017",
      message: "정지된 계정입니다. 쓰기 기능이 제한됩니다.",
      data: {
        suspendedUntil: "2026-12-20T15:00:00.123+09:00",
        sanctionReason: "ADVERTISING",
        reasonDetail: null,
        startedAt: "2026-12-13T15:00:00.654+09:00",
      },
    },
  );
  assert.deepEqual(
    normalizeAccountSuspensionBody({ code: "U0017", data: { suspendedUntil: null } }),
    { code: "U0017", data: { suspendedUntil: null, startedAt: null } },
  );
  const other = { code: "U0001", message: "로그인이 필요합니다." };
  assert.equal(normalizeAccountSuspensionBody(other), other);
  assert.equal(normalizeAccountSuspensionBody(undefined), undefined);
});

test("끝나는 때가 없는 정지만 영구 차단으로 보고 앱 차단 화면에 넘긴다(#716 P0-3)", () => {
  assert.equal(isPermanentSuspension(NONE), true);
  assert.equal(
    isPermanentSuspension({ ...NONE, until: "2026-12-20T15:00:00+09:00" }),
    false,
  );
});

test("영구 정지(U0018)는 갱신 대상이 아니다 — 앱이 답하지 않으면 15초 뒤 '로그인 만료'가 된다", () => {
  assert.equal(isRefreshableAuthCode("U0018"), false);
  assert.equal(isRefreshableAuthCode("A0003"), true);
  assert.equal(isRefreshableAuthCode("A0006"), true);
});

test("영구 차단 넘기기 — 앱이 세션을 끝내면 ended, 갱신되면 refreshed, 답이 없거나 다른 실패면 no-answer", async () => {
  assert.equal(await waitForSessionRefresh(50, async () => {}), "refreshed");
  assert.equal(
    await waitForSessionRefresh(50, () =>
      Promise.reject(new SessionRefreshError("ended", "session expired")),
    ),
    "ended",
  );
  for (const failure of ["not-established", "timeout", "unavailable"] as const) {
    assert.equal(
      await waitForSessionRefresh(50, () =>
        Promise.reject(new SessionRefreshError(failure, failure)),
      ),
      "no-answer",
    );
  }
  assert.equal(
    await waitForSessionRefresh(50, () => Promise.reject(new Error("x"))),
    "no-answer",
  );
  assert.equal(
    await waitForSessionRefresh(20, () => new Promise<void>(() => {})),
    "no-answer",
  );
});
