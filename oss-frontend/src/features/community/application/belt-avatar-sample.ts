import type { Belt } from "@/features/community/domain/belt";
import type { Comment } from "@/features/community/domain/comment";
import type { PostDetail } from "@/features/community/domain/post";
import type { PostSummary } from "@/features/community/domain/post-summary";
import { isDevelopmentRuntime } from "@/config/env";

/**
 * (dev 전용) 벨트 아바타 확인용 예시 벨트·그랄 (#265) — `next dev`에서 홈 `/?belt=sample`,
 * 글 상세 `/community/{id}?belt=sample`.
 *
 * 서버가 글 작성자(author)에 벨트·그랄을 아직 주지 않아 화면을 눈으로 확인할 방법이 없어 둔다.
 * 관장·사범 배지(#272)도 같은 이유로 여기서 함께 붙인다 — 블랙 벨트 예시에만 붙인다.
 * 운영자 배지(#595)는 dev에 운영자 계정이 생기기 전까지 벨트 없는 회원 · 블랙 벨트(관장·사범과 겹침) 예시에 붙인다.
 * production 빌드에선 readBeltAvatarSample이 늘 false라 쓰이지 않는다.
 * 서버가 값을 주기 시작하면 이 파일과 belt 분기를 지운다.
 */
export function readBeltAvatarSample(
  value: string | string[] | undefined,
): boolean {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === "sample" && isDevelopmentRuntime();
}

/** 카드 순서대로 돌려 쓴다 — 이슈 시안과 같은 순서(흰2 · 파랑1 · 보라3 · 갈색0 · 검정4) 뒤에 벨트 없는 회원. */
const SAMPLE_BELTS: (Belt | null)[] = [
  { rank: "white", grau: 2 },
  { rank: "blue", grau: 1 },
  { rank: "purple", grau: 3 },
  { rank: "brown", grau: 0 },
  { rank: "black", grau: 4 },
  null,
];

function sampleBeltAt(index: number): Belt | null {
  return SAMPLE_BELTS[index % SAMPLE_BELTS.length];
}

/** 블랙 벨트 예시만 관장·사범으로 둔다(#272). */
function isSampleCoach(belt: Belt | null): boolean {
  return belt?.rank === "black";
}

/** 벨트 없는 회원 · 블랙 벨트 예시를 운영자로 둔다(#595) — 블랙 벨트는 관장·사범 배지와 겹친 모습. */
function isSampleOperator(belt: Belt | null): boolean {
  return belt === null || belt.rank === "black";
}

export function withSampleBelts(items: PostSummary[]): PostSummary[] {
  return items.map((post, index) => {
    const belt = sampleBeltAt(index);
    return {
      ...post,
      author: {
        ...post.author,
        belt,
        isCoach: isSampleCoach(belt),
        isOperator: isSampleOperator(belt),
      },
    };
  });
}

/**
 * 상세: 글 작성자는 첫 벨트, 댓글·대댓글은 그려지는 순서대로 다음 벨트부터 돌려 쓴다.
 * 글 작성자는 배지 모습을 바로 보도록 관장·사범 · 운영자로 둔다(#272 · #595).
 */
export function withSampleDetailBelts(
  post: PostDetail,
  comments: Comment[],
): { post: PostDetail; comments: Comment[] } {
  let order = 0;
  const mark = (items: Comment[]): Comment[] =>
    items.map((comment) => {
      order += 1;
      const belt = sampleBeltAt(order);
      return {
        ...comment,
        author: {
          ...comment.author,
          belt,
          isCoach: isSampleCoach(belt),
          isOperator: isSampleOperator(belt),
        },
        replies: mark(comment.replies),
      };
    });

  return {
    post: {
      ...post,
      author: {
        ...post.author,
        belt: sampleBeltAt(0),
        isCoach: true,
        isOperator: true,
      },
    },
    comments: mark(comments),
  };
}
