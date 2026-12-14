/**
 * 지금 게시하는 약관 · 정책 문서의 판(이용약관 · 개인정보 처리방침 · 커뮤니티 운영정책 ·
 * 마케팅 정보 알림 수신 동의). 네 문서가 같은 판으로 함께 바뀌어 한 값을 쓴다.
 *
 * 문서를 고치면 본문과 함께 이 값을 바꾼다. 이전 판은 처리방침 제15조대로 메일 요청으로 보낸다.
 */
export type PolicyVersion = {
  version: string;
  /** 공고일 — 이 판을 웹에 처음 게시한 날(운영 배포일). */
  announcedOn: string;
  /** 시행일 — 각 문서 부칙의 날짜와 같아야 한다. */
  effectiveOn: string;
};

export const CURRENT_POLICY_VERSION: PolicyVersion = {
  version: "v1.0.0",
  announcedOn: "2026년 12월 20일",
  effectiveOn: "2026년 12월 20일",
};
