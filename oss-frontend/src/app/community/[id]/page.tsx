import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SessionHintProvider } from "@/features/auth/presentation/session-hint";
import { AppClientHint } from "@/shared/lib/app-client/app-client-hint";
import { readBeltAvatarSample } from "@/features/community/application/belt-avatar-sample";
import { getPostShareMetadata } from "@/features/community/application/get-post-share-metadata";
import { normalizeCommentSort } from "@/features/community/domain/post";
import { parseFocusedCommentId } from "@/features/community/presentation/focused-comment-param";
import { PostDetailScreen } from "@/features/community/presentation/post-detail-screen";
import { readSessionToken } from "@/shared/lib/auth";
import { readServerNow } from "@/shared/lib/time";
import { ServerClockProvider } from "@/shared/ui/server-clock";
import { getRequestOrigin } from "@/shared/lib/request-origin";
import {
  buildShareMetadata,
  summarizeForShare,
} from "@/shared/lib/site-metadata";

type PostPageParams = Promise<{ id: string }>;

/** URL의 id를 정수 postId로 푼다. 잘못된 URL이면 null. */
function parsePostId(id: string): number | null {
  const postId = Number(id);
  return Number.isInteger(postId) && postId > 0 ? postId : null;
}

/**
 * 공유 미리보기(카카오톡 등) 메타데이터 — 제목 · 본문 요약 · 대표 이미지.
 *
 * 요약을 실패하면(없는 글·네트워크 등) 루트 기본 메타데이터로 둔다. 실제 에러 화면 분기는
 * 같은 조회를 공유하는 PostDetailScreen이 담당하므로 여기서는 미리보기만 포기한다.
 *
 * 검색에 여는 글(운영자 글, #750)만 여기서 커뮤니티 공통 noindex(layout.tsx)를 푼다. 정렬 · 알림 댓글 쿼리가 붙은 주소가
 * 따로 잡히지 않게 쿼리 없는 주소를 대표 주소(canonical)로 알린다. 나머지 글은 robots를 건드리지 않아 noindex가 남는다.
 */
export async function generateMetadata({
  params,
}: {
  params: PostPageParams;
}): Promise<Metadata> {
  const { id } = await params;
  const postId = parsePostId(id);
  if (postId === null) return {};

  const [share, origin] = await Promise.all([
    getPostShareMetadata(postId),
    getRequestOrigin(),
  ]);
  if (!share) return {};

  const metadata = buildShareMetadata({
    metadataBase: origin,
    title: share.title,
    description: summarizeForShare(share.body),
    imageUrl: share.imageUrl,
  });
  // 도메인을 모르면(host 없는 비정상 요청) 대표 주소를 만들 수 없어 열지 않는다.
  if (!share.openToSearch || !origin) return metadata;

  return {
    ...metadata,
    robots: { index: true, follow: true },
    alternates: { canonical: `/community/${postId}` },
  };
}

/**
 * 게시글 상세 라우트 (얇은 엔트리).
 *
 * Next.js 16: params/searchParams는 Promise이므로 await로 푼다.
 * 라우팅·파라미터 추출만 담당하고 데이터 조회/렌더는 PostDetailScreen(feature)에 위임한다.
 *
 * `?belt=sample`은 `next dev` 전용 벨트 아바타 예시다(production에선 무시 — belt-avatar-sample).
 * `?commentId=`는 알림 · 푸시로 열 때 그 댓글을 맨 위에 먼저 보여 준다(#596).
 */
export default async function CommunityPostPage({
  params,
  searchParams,
}: {
  params: PostPageParams;
  searchParams: Promise<{
    sort?: string;
    belt?: string | string[];
    commentId?: string | string[];
  }>;
}) {
  const { id } = await params;
  const { sort, belt, commentId } = await searchParams;

  const postId = parsePostId(id);
  if (postId === null) {
    notFound();
  }

  const sessionToken = await readSessionToken();

  // 앱바 알림 종·⋮, 댓글 입력창이 로그인 여부로 갈린다 — 세션 판정 전에도 맞게 그리도록 힌트를 깐다(#173).
  return (
    <SessionHintProvider authenticated={sessionToken !== null}>
      <AppClientHint>
        {/* 상대 시간("5분 전")을 서버 시각 기준으로 계산하고 60초마다 갱신한다(#188). */}
        <ServerClockProvider serverNow={readServerNow()}>
          <PostDetailScreen
            postId={postId}
            sort={normalizeCommentSort(sort)}
            sampleBelts={readBeltAvatarSample(belt)}
            focusCommentId={parseFocusedCommentId(commentId)}
          />
        </ServerClockProvider>
      </AppClientHint>
    </SessionHintProvider>
  );
}
