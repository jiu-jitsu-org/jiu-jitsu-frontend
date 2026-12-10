import assert from "node:assert/strict";
import { test } from "node:test";

import {
  accountSuspendedNotice,
  readAccountSuspension,
  type AccountSuspension,
} from "@/features/community/domain/account-suspension";
import { normalizeAccountSuspensionBody } from "@/features/community/infrastructure/account-suspension-dto";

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

test("기간 정지는 사유 · 끝나는 때(M월 D일 HH:mm) · 이의 제기 기한을 알린다", () => {
  const notice = accountSuspendedNotice({
    until: "2026-12-20T15:00:00+09:00",
    startedAt: "2026-12-13T15:00:00+09:00",
    reason: "PROFANITY",
    reasonDetail: null,
  });
  assert.equal(notice.title, "이용이 제한된 계정이에요");
  assert.equal(
    notice.message,
    "운영정책 위반(욕설·비방)으로 12월 20일 15:00까지 글·댓글 쓰기, 밸런스 게임 참여, 신고, 프로필 수정이 제한됐어요.\n" +
      "이의가 있으면 제한된 날(12월 13일)부터 7일 안에 jiujitsulab.team@gmail.com으로 알려 주세요.",
  );
});

test("시각은 기기 타임존이 아니라 KST로 쓴다", () => {
  // UTC로 온 값도 KST로 바꿔 읽는다(06:30Z = KST 15:30, 15:10Z = 다음 날 00:10).
  const notice = accountSuspendedNotice({
    ...NONE,
    until: "2026-12-20T06:30:00Z",
    startedAt: "2026-12-12T15:10:00Z",
  });
  assert.match(notice.message, /12월 20일 15:30까지/);
  assert.match(notice.message, /제한된 날\(12월 13일\)부터/);
  assert.match(
    accountSuspendedNotice({ ...NONE, until: "2027-01-05T09:05:00+09:00" }).message,
    /1월 5일 09:05까지/,
  );
});

test("사유 — 기타는 운영자가 적은 사유, 모르면 괄호 없이", () => {
  assert.match(
    accountSuspendedNotice({
      ...NONE,
      until: "2026-12-20T15:00:00+09:00",
      reason: "OTHER",
      reasonDetail: "도배",
    }).message,
    /^운영정책 위반\(도배\)으로/,
  );
  assert.match(
    accountSuspendedNotice({ ...NONE, until: "2026-12-20T15:00:00+09:00", reason: "OTHER" })
      .message,
    /^운영정책 위반\(기타\)으로/,
  );
  assert.match(
    accountSuspendedNotice({ ...NONE, until: "2026-12-20T15:00:00+09:00" }).message,
    /^운영정책 위반으로 12월 20일 15:00까지.*\n이의가 있으면 제한된 날부터 7일 안에/,
  );
});

test("영구 차단(끝나는 때 없음)은 시작한 날부터 영구히 제한됐다고 알린다", () => {
  assert.equal(
    accountSuspendedNotice({
      ...NONE,
      startedAt: "2026-12-10T10:00:00+09:00",
      reason: "HATE",
    }).message,
    "운영정책 위반(혐오·괴롭힘)으로 2026년 12월 10일부터 계정 이용이 영구히 제한됐어요.\n" +
      "이 결정에 이의가 있으면 제한된 날부터 7일 안에 jiujitsulab.team@gmail.com으로 닉네임과 가입한 로그인 방법을 적어 보내 주세요.",
  );
  assert.match(
    accountSuspendedNotice(NONE).message,
    /^운영정책 위반으로 계정 이용이 영구히 제한됐어요\./,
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
