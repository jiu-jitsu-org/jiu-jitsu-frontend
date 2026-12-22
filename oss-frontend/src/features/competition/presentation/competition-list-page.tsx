import { SessionExpiredRecovery } from "@/features/auth/presentation/session-expired-recovery";
import type { CompetitionListPageData } from "@/features/competition/application/get-competition-list-page-data";
import { FeedErrorState } from "@/features/community/presentation/feed-error-state";
import { CompetitionAlertProvider } from "@/features/competition/presentation/competition-alert-provider";
import { CompetitionListOpenInAppBanner } from "@/features/competition/presentation/competition-list-open-in-app-banner";
import { CompetitionListSkeleton } from "@/features/competition/presentation/competition-list-skeleton";
import { CompetitionListView } from "@/features/competition/presentation/competition-list-view";
import { NativePageReady } from "@/shared/lib/native-bridge";
import { readServerNow } from "@/shared/lib/time";
import { EmptyState } from "@/shared/ui/empty-state";

/**
 * 대회 탭 첫 화면 — 위 필터 줄 (#334) + 월별 묶음 대회 목록 (#332·#333).
 *
 * 앱 하단 탭이 웹뷰로 띄우는 화면이다. 위 헤더와 아래 탭 바는 앱 쪽에 있어 웹은 안전 영역 여백을
 * 따로 두지 않는다(홈 피드와 같은 기준). 실패·예정 대회 없음은 여기서 서버로 그리고, 대회가 있으면
 * 거르기를 하는 CompetitionListView(클라이언트)에 넘긴다 — 걸러 낼 대회가 없으면 필터 줄도 두지 않는다.
 */
export function CompetitionListPage({
  data,
}: {
  data: CompetitionListPageData;
}) {
  // 토큰이 만료됐으면 앱에 갱신을 맡기고 다시 그린다 — 익명으로 그리면 관심 · 배너가 비고 다시 그려지지 않는다(#524).
  // 스켈레톤이 화면 틀(main)까지 그린다.
  if (!data.ok && data.reason === "session-expired") {
    return <SessionExpiredRecovery loading={<CompetitionListSkeleton />} />;
  }
  return (
    // 홈 피드처럼 맨 위에서 당기면 앱의 당겨서 새로고침이 걸리게 바운스를 연다(feed-bounce-scroll, globals.css).
    <main className="feed-bounce-scroll min-h-screen bg-surface-container">
      {/* 브라우저(SNS 링크로 들어온 첫 화면)면 맨 위에 '앱으로 보기' 배너(#745) — 실패 · 빈 목록에도. 앱 웹뷰는 없음. */}
      <CompetitionListOpenInAppBanner />
      {/* 띠 색 그라데이션(CompetitionTopTint, absolute)이 배너 아래 목록 시작점부터 깔리도록 기준을 여기에 둔다. */}
      <div className="relative">
        {/* 목록이 그려지면 앱이 글꼴 · 그림을 다 받기 전에 로딩 덮개를 걷는다(jiu-jitsu-ios#261) — 홈 피드와 같이
            실패 · 빈 목록에서도 보낸다. 탭 첫 화면이라 웹 뒤로가기 · 이탈 가드가 없어 오류 화면에 보내도 막히지 않는다.
            앱은 이 신호까지를 화면이 뜬 시간으로 잰다(jiu-jitsu-ios#431, #583). */}
        <NativePageReady />
        {renderBody(data)}
      </div>
    </main>
  );
}

function renderBody(data: CompetitionListPageData) {
  // 불러오기 실패는 홈 피드와 같은 화면(안내 + 재시도)을 쓴다 — 탭마다 실패 모양이 다르지 않게.
  if (!data.ok) return <FeedErrorState />;
  if (data.list.items.length === 0) {
    return (
      <EmptyState
        title="예정된 대회가 없어요"
        description="새 대회가 올라오면 여기에 보여 드릴게요"
        className="pt-[35vh]"
      />
    );
  }
  return (
    // 처음 관심 등록하면 마감 알림을 받을지 묻는 시트(#375)를 이 아래 어디서든 띄운다.
    <CompetitionAlertProvider
      settings={data.alertSettings}
      serverNow={readServerNow()}
    >
      <CompetitionListView
        list={data.list}
        currentYear={data.currentYear}
        today={data.today}
        interestedUpcoming={data.interestedUpcoming}
        myBeltRank={data.myBeltRank}
        endedInterested={data.endedInterested}
        availableRegions={data.availableRegions}
        initialView={data.initialView}
        initialFiltered={data.initialFiltered}
        initialCalendarMonth={data.initialCalendarMonth}
      />
    </CompetitionAlertProvider>
  );
}
