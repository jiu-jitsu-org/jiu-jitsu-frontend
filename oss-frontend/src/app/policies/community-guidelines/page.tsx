import { isPolicySubview } from "@/features/policies/domain/policy-subview";
import { CommunityGuidelinesPage } from "@/features/policies/presentation/community-guidelines-page";

/**
 * 커뮤니티 운영정책 라우트 (얇은 엔트리) — /policies/community-guidelines.
 *
 * 앱 설정 메뉴는 약관 웹뷰로 그대로 열고, 글쓰기 안내문은 앱 서브뷰로 `?view=subview`를 붙여 연다
 * (이때만 뒤로 앱바).
 */
export default async function CommunityGuidelinesRoutePage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const { view } = await searchParams;
  return <CommunityGuidelinesPage inSubview={isPolicySubview(view)} />;
}
