import { isPolicySubview } from "@/features/policies/domain/policy-subview";
import { CommunityGuidelinesPage } from "@/features/policies/presentation/community-guidelines-page";

/**
 * 커뮤니티 운영정책 라우트 (얇은 엔트리) — /policies/community-guidelines.
 *
 * 앱 설정 메뉴는 약관 웹뷰로 그대로 연다. 글쓰기 안내문은 `?view=subview`를 붙여 OPEN_SUBVIEW로 열고,
 * iOS는 닫기 덮개로 바꿔 열며 표시를 빼고(iOS #580), 안드로이드는 서브뷰로 쌓아 뒤로 앱바를 그린다.
 */
export default async function CommunityGuidelinesRoutePage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const { view } = await searchParams;
  return <CommunityGuidelinesPage inSubview={isPolicySubview(view)} />;
}
