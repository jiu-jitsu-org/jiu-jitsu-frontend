import { EmptyState } from "@/shared/ui/empty-state";

/**
 * 댓글이 없을 때의 빈 상태 (서버 컴포넌트). 모양은 공용 EmptyState(검색 0건 · 알림함과 같은 규격)다.
 *
 * - 화면 한 구역 안이라 layout section — 제목·정렬 줄 바텀과 24 간격(그 줄의 pb-3 12 + 여기 pt-3 12),
 *   아래 여백 32: 아래 "○○의 다른 글" 띠까지 40(+ 띠 mt-2 8) — 문구가 띠에 붙어 보이지 않게.
 * - 오스 손 그림 : 40 그대로(알림함 종과 크기를 억지로 맞추지 않는다). 3D 손동작 세트의 "OSS · 샤카" 손에
 *   하늘색을 입힌 그림(배경을 걷어낸 PNG). 흰 장갑은 흰 배경에서 옅어서, 밝기에 따라 blue-50(밝은 면) ·
 *   blue-100(중간) · blue-300~500(음영)으로 물들였다 — 세트의 다른 손동작도 같은 값으로 맞춘다.
 *   문구가 떠오른 뒤 손목(왼쪽 아래 소매)을 축으로 딸랑딸랑 두 번만 흔들린다(oss-wave, 반복 없음).
 *   동작 줄이기면 멈춘 그림만.
 * - 글 상세의 첫 화면 최소 높이는 data-comment-empty가 있으면 풀린다(post-detail-view) — 빈 칸이 화면 끝까지 늘어나지 않게.
 */
export function CommentEmpty() {
  return (
    <div data-comment-empty>
      <EmptyState
        layout="section"
        illustration={
          // 장식 그림이라 alt를 비운다. 정적 자산이라 next/image 불필요.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src="/images/comment/oss-hand.png"
            alt=""
            width={40}
            height={40}
            className="size-10 origin-[35%_90%] motion-safe:animate-oss-wave"
          />
        }
        title="댓글이 아직 없어요"
        description="첫 댓글을 남겨 주세요! 오스!"
      />
    </div>
  );
}
