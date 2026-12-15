/**
 * 정책 문서를 OPEN_SUBVIEW로 열 때 주소에 붙이는 표시(`?view=subview`).
 * 이 표시가 있을 때만 뒤로 앱바를 그린다(설정 약관 웹뷰 · 브라우저는 표시 없이 연다).
 * iOS는 `/policies/` 주소를 닫기 덮개로 열면서 이 표시를 빼므로 앱바가 그려지지 않는다(iOS #580). 지금 표시가 남는 곳은 안드로이드 서브뷰.
 */
export const POLICY_SUBVIEW_PARAM = "view";
export const POLICY_SUBVIEW_VALUE = "subview";

/** 커뮤니티 운영정책 주소 — 앱 설정 메뉴(iOS · Android)가 이 주소를 연다. 바꾸면 앱도 바꿔야 한다. */
export const COMMUNITY_GUIDELINES_PATH = "/policies/community-guidelines";

/** 서브뷰로 열 주소(`/policies/community-guidelines?view=subview`). */
export function policySubviewPath(path: string): string {
  return `${path}?${POLICY_SUBVIEW_PARAM}=${POLICY_SUBVIEW_VALUE}`;
}

/** 라우트의 searchParams 값이 서브뷰 표시인지. */
export function isPolicySubview(value: string | string[] | undefined): boolean {
  return value === POLICY_SUBVIEW_VALUE;
}
