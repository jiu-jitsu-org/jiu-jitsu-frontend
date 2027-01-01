"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Avatar } from "@/features/community/presentation/avatar";
import { BeltAvatar } from "@/features/community/presentation/belt-avatar";
import { CommentMoreButton } from "@/features/community/presentation/comment-more-button";
import { clearPostCreated } from "@/features/community/presentation/dirty-posts";
import { useOpenPostDetail } from "@/features/community/presentation/use-open-post-detail";
import { useOpenPostWrite } from "@/features/community/presentation/use-open-post-write";
import {
  COMPETITION_STORY_PREVIEW_COUNT,
  type CompetitionStory,
  type CompetitionStoryList,
} from "@/features/competition/domain/competition-story";
import { DetailSection } from "@/features/competition/presentation/competition-detail-sections";
import { contentIdOf, entryPath, track } from "@/shared/lib/analytics";
import { cn } from "@/shared/lib/cn";
import { bffFetch } from "@/shared/lib/http/bff-fetch";
import { resizeImageKitUrl } from "@/shared/lib/image-resize";
import {
  isNativeBridgeAvailable,
  openNativeHomeFeed,
  openNativeSubview,
} from "@/shared/lib/native-bridge";
import { Button } from "@/shared/ui/button";
import { ChevronLeftIcon, EditIcon, PeopleIcon } from "@/shared/ui/icons";
import { SURFACE_PRESS } from "@/shared/ui/press-styles";
import { RelativeTime } from "@/shared/ui/relative-time";
import { Skeleton } from "@/shared/ui/skeleton";

/** 대회 이야기 구역 id — 위 요약 줄의 '이야기 N'이 여기로 내려온다(#597). */
const STORIES_SECTION_ID = "competition-stories";

/**
 * 대회 이야기 (#366 · #597) — 커뮤니티에서 이 대회를 고른 글.
 *
 * 위에서부터: 쓰기(글이 있든 없든 늘) → 최신 글 3개 → '이 대회 이야기 모아 보기'.
 * - 쓰기: 대회 전엔 이야기(질문만이 아니라 준비 · 동행 · 체급 이야기 등), 끝난 뒤엔 후기로 이끈다. 회색 보통 굵기로 두어
 *   굵은 검정인 글 제목과 같은 위계로 읽히지 않게 한다.
 *   누르면 글쓰기가 '대회' 카테고리와 이 대회를 고른 채 열린다(#433 · #588, 피드 글쓰기와 같은 길: 비로그인은 로그인 안내,
 *   앱은 서브뷰, 웹은 이동). 내용은 선택이라(#589) 제목만으로도 올라간다.
 * - 글은 댓글처럼 보인다(기획: 이 대회에 댓글 달듯이) — 벨트 아바타 · 닉네임 · 시간 줄 아래에 제목과 내용 두 줄, 사진이 있으면
 *   작은 정사각형 하나. 좋아요 · 댓글 수는 두지 않는다(간소하게). 누르면 게시글 상세(피드 카드와 같은 길).
 * - 모아 보기: 홈 피드 '대회' 탭을 이 대회 글만으로 연다(#598 · jiu-jitsu-ios#437).
 * 글을 올리고 상세로 돌아오면 상세가 다시 읽어 새 글과 수가 보인다.
 * 앱 밖에서는 서버가 수만 주고 글은 뺀다(deferred, #750 — 회원 글이 검색 로봇이 읽는 HTML에 남지 않게). 화면이 뜬 뒤 받는다.
 */
export function CompetitionStories({
  competitionId,
  list,
  deferred = false,
  ended,
}: {
  competitionId: number;
  list: CompetitionStoryList;
  /** 글이 있는데 서버가 싣지 않았는지(#750) — 화면이 뜬 뒤 BFF로 받는다. */
  deferred?: boolean;
  /** 끝난 대회인지 — 쓰기 문구를 이야기 대신 후기로 바꾼다. */
  ended: boolean;
}) {
  const { totalCount } = list;
  const { stories, failed, retry } = useStories(competitionId, list, deferred);
  const openPost = useOpenPostDetail("competition_story");
  const openFeed = useOpenCompetitionFeed(competitionId);
  const openPostWrite = useOpenPostWrite({
    competitionId,
    from: "competition_story_ask",
  });
  const openWrite = () => {
    markWriteOpened(competitionId);
    openPostWrite();
  };
  useRefreshAfterWrite(competitionId);

  return (
    <DetailSection
      id={STORIES_SECTION_ID}
      title="대회 이야기"
      icon={<PeopleIcon size={20} />}
      count={totalCount > 0 ? totalCount : undefined}
      // 위 요약 줄에서 내려올 때 붙어 있는 앱바(44) 아래에 제목이 오게.
      className="scroll-mt-[calc(var(--safe-area-top)+44px)]"
    >
      <div className="flex items-center gap-3 py-1">
        <p className="min-w-0 flex-1 text-[15px] leading-[21px] break-keep text-text-secondary">
          {ended ? "대회 후기를 남겨 주세요" : "이 대회 이야기를 나눠 보세요"}
        </p>
        {/* 회색 구역 바탕 위라 옅은 파랑(tint)은 묻혀서, 꽉 찬 파랑으로 둔다. */}
        {/* 펜 아이콘은 버튼 안에 — 쓰기 동작을 그림으로도 알린다(피드 글쓰기 버튼과 같은 아이콘). 아이콘 쪽 여백을 줄여 눈으로 가운데. */}
        <Button
          variant="filled"
          size="s"
          onClick={openWrite}
          className="gap-1 pl-2.5"
        >
          <EditIcon size={16} />
          {ended ? "후기 쓰기" : "글쓰기"}
        </Button>
      </div>
      {stories === null || stories.length > 0 ? (
        <>
          {stories !== null ? (
            <ul className="-mx-2 mt-2 flex flex-col">
              {stories.map((story, index) => (
                <li key={story.postId}>
                  <StoryRow
                    story={story}
                    onPress={() =>
                      openPost(story.postId, null, { position: index + 1 })
                    }
                  />
                </li>
              ))}
            </ul>
          ) : failed ? (
            <CommentMoreButton
              label="이야기 보기"
              status="failed"
              failedMessage="이야기를 불러오지 못했어요"
              onLoad={retry}
              className="mt-4 mb-2"
            />
          ) : (
            <StoryRowsSkeleton
              count={Math.min(totalCount, COMPETITION_STORY_PREVIEW_COUNT)}
            />
          )}
          <button
            type="button"
            onClick={() => openFeed(totalCount)}
            className={cn(
              "-mx-2 mt-1 flex min-h-11 w-[calc(100%+16px)] items-center justify-center gap-0.5 rounded-10 text-[14px] leading-[20px] font-semibold text-text-secondary",
              SURFACE_PRESS,
            )}
          >
            이 대회 이야기 모아 보기
            <ChevronLeftIcon size={16} className="rotate-180" />
          </button>
        </>
      ) : null}
    </DetailSection>
  );
}

/**
 * 보일 글 — 서버가 실어 보냈으면 그대로, 뺐으면(deferred, #750) 화면이 뜬 뒤 BFF로 받는다. 아직 못 받았으면 null.
 * 서버가 다시 그려 목록이 새로 오면(글쓰기에서 돌아옴) 다시 받고, 그동안 · 실패하면 앞서 받은 글을 둔다.
 */
function useStories(
  competitionId: number,
  list: CompetitionStoryList,
  deferred: boolean,
) {
  const [loaded, setLoaded] = useState<CompetitionStory[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!deferred) return;
    let stale = false;
    void fetchStories(competitionId).then((stories) => {
      if (stale) return;
      if (stories) setLoaded(stories);
      setFailed(stories === null);
    });
    return () => {
      stale = true;
    };
  }, [attempt, competitionId, deferred, list]);

  return {
    stories: deferred ? loaded : list.stories,
    failed,
    retry: () => {
      setFailed(false);
      setAttempt((prev) => prev + 1);
    },
  };
}

/** 대회 이야기 글을 받는다. 실패는 null. */
async function fetchStories(
  competitionId: number,
): Promise<CompetitionStory[] | null> {
  try {
    const response = await bffFetch(
      `/api/competition/${competitionId}/stories`,
      // 방금 올린 글이 옛 응답에 가리지 않게 캐시를 쓰지 않고, 멈춘 연결은 15초 뒤 실패로 본다(댓글 목록과 같음).
      { cache: "no-store", signal: AbortSignal.timeout(15_000) },
    );
    if (!response.ok) return null;
    const body = (await response.json()) as {
      data?: Partial<CompetitionStoryList>;
    } | null;
    return Array.isArray(body?.data?.stories) ? body.data.stories : null;
  } catch {
    return null;
  }
}

/** 글을 받는 동안의 자리 — 글 한 줄(아바타 32 · 이름 줄 32 · 제목 21 · 내용 한 줄 20, 위아래 12)과 같은 높이. */
function StoryRowsSkeleton({ count }: { count: number }) {
  return (
    <div
      role="status"
      aria-label="대회 이야기 불러오는 중"
      className="mt-2 flex flex-col motion-safe:animate-pulse"
    >
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex gap-1 py-3">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="flex h-8 items-center">
              <Skeleton className="h-3.5 w-20" />
            </span>
            <span className="flex h-[21px] items-center">
              <Skeleton className="h-3.5 w-2/3" />
            </span>
            <span className="mt-0.5 flex h-5 items-center">
              <Skeleton className="h-3 w-4/5" />
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

/** 글 사진 — 64 정사각형 칸의 3배 */
const STORY_IMAGE_TRANSFORM = "w-192,h-192";

/** 글 한 줄 — 글 상세 댓글과 같은 벨트 아바타 · 닉네임 줄 아래에 제목과 내용 두 줄, 사진. */
function StoryRow({
  story,
  onPress,
}: {
  story: CompetitionStory;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      className={cn(
        "flex w-full gap-1 rounded-10 px-2 py-3 text-left",
        SURFACE_PRESS,
      )}
    >
      {/* 댓글과 같이 사진 24 + 벨트 = 32(벨트가 없으면 회색 점선). 화면 아래쪽이라 첫 사진 뒤로 미룬다. */}
      <span className="flex shrink-0 self-start">
        <BeltAvatar belt={story.authorBelt} size="card">
          <Avatar
            src={story.authorAvatarUrl}
            className="size-full"
            iconSize={16}
            lowPriority
          />
        </BeltAvatar>
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex h-8 min-w-0 items-center gap-1.5">
          {/* 닉네임이 빈 글(탈퇴 등)은 시간만 — 빈 칸이 자리를 차지하지 않게. */}
          {story.author ? (
            <span className="min-w-0 truncate text-body-s text-text-primary">
              {story.author}
            </span>
          ) : null}
          <span className="shrink-0 text-[12px] leading-[16px] text-text-tertiary">
            <RelativeTime iso={story.createdAt} />
          </span>
        </span>
        <span className="line-clamp-1 text-[15px] leading-[21px] font-semibold wrap-anywhere text-text-primary">
          {story.title}
        </span>
        {story.body ? (
          <span className="mt-0.5 line-clamp-2 text-[14px] leading-[20px] wrap-anywhere text-text-secondary">
            {story.body}
          </span>
        ) : null}
        {story.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            // 보이는 크기(64)의 3배까지만 받는다.
            src={resizeImageKitUrl(story.imageUrl, STORY_IMAGE_TRANSFORM)}
            alt=""
            loading="lazy"
            className="mt-2 size-16 rounded-10 object-cover"
          />
        ) : null}
      </span>
    </button>
  );
}

/** 위 요약 줄의 '이야기 N' — 대회 이야기 구역으로 내려간다. 동작 줄이기 설정이면 바로 옮긴다. */
export function scrollToCompetitionStories() {
  const section = document.getElementById(STORIES_SECTION_ID);
  if (!section) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  section.scrollIntoView({
    behavior: reduce ? "auto" : "smooth",
    block: "start",
  });
}

/**
 * '모아 보기' — 홈 피드 '대회' 탭을 이 대회 글만으로 연다(#598). 웹은 `/?competitionId=`로 이동하고,
 * 앱은 홈 탭으로 바꿔 달라며 대회 번호를 함께 보낸다(jiu-jitsu-ios#437 — 번호를 모르는 앱은 지금처럼 피드만).
 * 그 신호를 모르는 더 옛 앱은 같은 주소를 서브뷰로 연다.
 */
function useOpenCompetitionFeed(competitionId: number) {
  const router = useRouter();
  return (totalCount: number) => {
    track("competition_story_more", {
      competition_id: contentIdOf("competition", competitionId),
      story_count: totalCount,
    });
    if (isNativeBridgeAvailable()) {
      // 구버전 앱(홈 피드 열기 미지원)은 서브뷰로 쌓는다 — view=subview로 홈이 서브뷰 앱바를 그린다.
      if (!openNativeHomeFeed({ competitionId }))
        openNativeSubview(
          `${window.location.origin}${entryPath(
            `/?competitionId=${competitionId}&view=subview`,
            "competition_story",
          )}`,
        );
      return;
    }
    router.push(
      entryPath(`/?competitionId=${competitionId}`, "competition_story"),
    );
  };
}

/**
 * 어느 대회 상세에서 글쓰기를 열었는지 — 돌아왔을 때 대회 이야기를 다시 읽을지 정한다(#433).
 * 대회 id를 값으로 남겨, 다른 대회 상세가 이 표시를 가져가 헛되이 다시 읽지 않게 한다.
 */
const WRITE_OPENED_KEY = "oss.competition.write-opened";

function markWriteOpened(competitionId: number) {
  try {
    window.sessionStorage.setItem(WRITE_OPENED_KEY, String(competitionId));
  } catch {
    // 저장소를 못 쓰면 돌아와도 다시 읽지 않는다 — 새 글은 다음에 상세를 열 때 보인다.
  }
}

function takeWriteOpened(competitionId: number): boolean {
  try {
    if (
      window.sessionStorage.getItem(WRITE_OPENED_KEY) !== String(competitionId)
    ) {
      return false;
    }
    window.sessionStorage.removeItem(WRITE_OPENED_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * 글쓰기에서 돌아오면 상세를 다시 읽는다 — 올린 글이 대회 이야기 · 이야기 수에 바로 보이게(#433 · #597).
 * 앱은 작성 서브뷰가 닫히면 상세 웹뷰가 다시 보이며 visibilitychange가 오고, 웹은 뒤로 가기로 상세가 다시 그려질 때
 * (마운트·pageshow) 확인한다. 목록의 상세 복귀 갱신(useRefreshAfterDetail)과 같은 방식이다.
 */
function useRefreshAfterWrite(competitionId: number) {
  const router = useRouter();
  useEffect(() => {
    const refreshIfReturned = () => {
      if (document.visibilityState !== "visible") return;
      if (!takeWriteOpened(competitionId)) return;
      // 새 글은 여기서 다시 읽어 보여 준다. 홈 피드용 등록 표시는 지운다 — 남으면 나중에 홈 피드가
      // 이 글 때문에 읽던 자리에서 최상단으로 튄다(#485).
      clearPostCreated();
      router.refresh();
    };
    refreshIfReturned();
    document.addEventListener("visibilitychange", refreshIfReturned);
    window.addEventListener("pageshow", refreshIfReturned);
    return () => {
      document.removeEventListener("visibilitychange", refreshIfReturned);
      window.removeEventListener("pageshow", refreshIfReturned);
    };
  }, [competitionId, router]);
}
