/**
 * 네이티브 ↔ 웹뷰 브릿지 메시지 계약 (웹 측 정본).
 *
 * WHY 단일 출처:
 * - iOS/Android/웹이 동일한 message `type`/payload 스키마를 공유해야 한다.
 *   네이티브는 이 문자열들을 Swift `enum` / Kotlin `sealed class`로 1:1 매핑한다.
 * - 브릿지는 "단일 라우터" 방식이다. 행위마다 핸들러를 만들지 않고 하나의 브릿지에
 *   `type`으로 분기한다. (확장·테스트가 쉽고 플랫폼별 멘탈 모델이 동일)
 * - `type`을 UPPER_SNAKE_CASE 문자열로 두는 이유: 세 언어 모두에서 enum rawValue로
 *   그대로 쓸 수 있고 로그에서 grep 하기 쉽다. (전역 고정 상수 → SCREAMING_SNAKE_CASE)
 */

/** 웹 → 네이티브 (window.(webkit.messageHandlers.)AppBridge) */
export const OutboundMessageType = {
  WEBVIEW_READY: "WEBVIEW_READY",
  // 페이지 본문이 그려졌음(jiu-jitsu-ios#261). 앱은 이걸 받으면 그림까지 다 받기(load) 전에 로딩 덮개를 걷는다.
  // WEBVIEW_READY는 공용 껍데기가 보내 로딩 뼈대 단계에서도 오므로 덮개 기준으로 쓸 수 없다(NativePageReady).
  // 결과 회신이 없다. 모르는 구버전 앱은 무시한다.
  PAGE_READY: "PAGE_READY",
  // 로그인 유도: 네이티브가 "로그인이 필요해요" 안내 알럿 → 사용자가 동의해야 로그인 모달 (소프트 유도).
  // 모달을 바로 여는 AUTH_LOGIN_MODAL과 웹 주도 로그아웃 AUTH_LOGOUT_REQUEST는 쓰는 화면이 없어 뺐다(#224).
  // 로그아웃은 앱 설정이 소유하고, 웹은 AUTH_LOGOUT을 받아 세션만 정리한다.
  AUTH_LOGIN_PROMPT: "AUTH_LOGIN_PROMPT",
  // 토큰 만료 복구: refreshToken은 네이티브만 보유하므로 웹은 스스로 갱신할 수 없다.
  // 만료 · 무효(백엔드 A0003 · A0006) 감지 시 네이티브에 갱신을 요청 → 네이티브가 AUTH_LOGIN_SUCCESS(새 토큰)
  // 또는 AUTH_SESSION_EXPIRED로 응답한다.
  AUTH_TOKEN_REFRESH_REQUEST: "AUTH_TOKEN_REFRESH_REQUEST",
  // 네비게이션: 풀 웹뷰 서브뷰 푸시/팝 (게시글 상세 등). 범용이라 대상은 payload.url로 전달.
  OPEN_SUBVIEW: "OPEN_SUBVIEW",
  CLOSE_SUBVIEW: "CLOSE_SUBVIEW",
  // 이탈 가드 토글(#263). 기본은 네이티브가 스와이프 백으로 서브뷰를 바로 닫지만, 이 화면이 지금 닫히면 안 된다고
  // enabled:true로 알리면 네이티브는 스와이프를 시작하지 않고 BACK_PRESSED를 보낸다. 풀리면 enabled:false.
  // 글쓰기·수정은 쓰던 내용이 있거나 화면 안 시트·편집 화면이 열려 있는 동안만 true다.
  SET_LEAVE_GUARD: "SET_LEAVE_GUARD",
  // 확인 알럿·선택 바텀시트 표시 요청. 웹뷰는 자기 프레임 밖(GNB·하단 탭바)을 그릴 수 없어
  // 풀스크린 딤이 필요한 표면은 네이티브가 소유한다. 문구·항목은 웹이 payload로 넘겨
  // 문안 변경이 앱 배포에 묶이지 않게 한다(네이티브는 셸만 소유).
  // 두 메시지는 결과 회신이 필요한 유일한 케이스라 requestId로 요청↔응답을 짝짓는다.
  SHOW_CONFIRM_DIALOG: "SHOW_CONFIRM_DIALOG",
  SHOW_SELECT_SHEET: "SHOW_SELECT_SHEET",
  // 시스템 공유 시트 표시 요청. 위 둘과 달리 결과 회신이 없어 requestId를 두지 않는다 —
  // 어디로 공유했든, 시트를 닫았든 웹이 이어붙일 후처리가 없기 때문(공유 수·공유 기록 미보유 정책).
  // 상시 전송이 아니다: navigator.share는 엔진이 OS 시트를 직접 띄우므로 그게 있으면 웹이 자체 처리하고,
  // 이 메시지는 Web Share API가 없는 웹뷰(Android WebView 등)에서만 나간다.
  SHOW_SHARE_SHEET: "SHOW_SHARE_SHEET",
  // 작성자 프로필 열기 요청(#271). 커뮤니티 글·댓글의 작성자 사진·닉네임을 누르면 보낸다.
  // 남이면 네이티브의 다른 회원 프로필 화면(jiu-jitsu-ios#116), 나(isMe)면 앱 MY 탭을 연다 —
  // 내 이름은 남에게 보이는 모습이 아니라 고칠 수 있는 내 프로필로 가야 하기 때문이다.
  // 브릿지가 없는 일반 브라우저에서는 보내지 않는다(남은 동작 없음, 나는 /community/me).
  OPEN_USER_PROFILE: "OPEN_USER_PROFILE",
  // 앨범 사진 선택 요청(#264). 웹뷰의 file input은 iOS 시스템 메뉴(보관함/사진 찍기/파일 선택)를 건너뛸 수
  // 없어 네이티브가 사진 선택 화면을 직접 연다. 결과(PHOTOS_PICKED)를 받아야 해서 requestId로 짝짓는다.
  // 구버전 앱은 이 메시지를 모르므로 지원 목록(AppBridgeCapabilities)에 있을 때만 보낸다 — 없으면 file input.
  PICK_PHOTOS: "PICK_PHOTOS",
  // 관심 대회 알림 켬(jiu-jitsu-frontend#375 · jiu-jitsu-ios#257). 첫 관심 등록 시트에서 '알림 받기'를 고르면 보낸다.
  // 앱은 기기 알림이 꺼져 있을 때만 켜는 방법을 안내한다(권한 요청은 로그인 직후 앱이 이미 한다).
  // 기기 알림을 켜지 않아도 관심 대회 알림 설정은 켜진 채다. 이 메시지를 모르는 구버전 앱은 무시한다.
  // 앱이 capability로 이 메시지를 알리면 requestId를 실어 보내고 COMPETITION_ALERTS_RESULT를 기다린다(#541 · jiu-jitsu-ios#395).
  // 설정이 켜진 채 상세 종을 켤 때 · 관심 등록할 때도 보낸다(#541).
  // #335의 COMPETITION_INTEREST_FIRST_ADDED(관심 첫 등록 때 권한 창)를 대신한다.
  COMPETITION_ALERTS_ENABLED: "COMPETITION_ALERTS_ENABLED",
  // 글 · 밸런스 게임 상세의 알림 종을 켰다(#633 · jiu-jitsu-ios#466). 앱은 기기 알림을 확인하고(미정이면 권한 창의 답까지)
  // CONTENT_ALERTS_RESULT로 답하며, 꺼져 있으면 대회 쪽과 같은 안내를 띄운다(로그인 동안 한 번, 대회 쪽과 같이 센다).
  // 답을 기다려야 해서 앱이 capability로 이 메시지를 알릴 때만 보낸다 — 없으면(옛 앱 · 브라우저) 보내지 않고 바로 토스트.
  CONTENT_ALERTS_ENABLED: "CONTENT_ALERTS_ENABLED",
  // 홈 피드로 가기(jiu-jitsu-frontend#366 · jiu-jitsu-ios#250). 대회 상세의 "커뮤니티에서 더 보기"가 보낸다.
  // 피드는 앱 홈 탭이 띄우는 화면이라 웹이 서브뷰로 열면 탭 바·헤더 없는 피드가 쌓인다 — 앱이 열린 서브뷰를 닫고
  // 홈 탭으로 바꾼다. 구버전 앱은 모르므로 지원 목록에 있을 때만 보내고, 없으면 피드를 서브뷰로 연다.
  // 대회 이야기 '모두 보기'는 대회 번호를 함께 보낸다(#597 · #598 · jiu-jitsu-ios#437) — 앱이 홈을 `/?competitionId=`로 연다.
  // 글 상세의 카테고리 이름은 카테고리 번호를 보낸다(#643 · jiu-jitsu-ios#480) — 앱이 상세를 닫고 홈을 `/?categoryId=`로 연다.
  // 번호를 모르는 앱은 payload를 읽지 않고 지금처럼 피드만 연다.
  OPEN_HOME_FEED: "OPEN_HOME_FEED",
  // 대회 기록 남기기(jiu-jitsu-frontend#368 · jiu-jitsu-ios#252). 끝난 대회 상세의 "내 기록에 남기기"가 보낸다.
  // 앱의 대회 정보 추가 흐름을 대회 이름·연도를 채운 채로 연다. 지원 목록에 있을 때만 보낸다.
  OPEN_COMPETITION_RECORD: "OPEN_COMPETITION_RECORD",
  // 대회 탭 머리 색(앱이 그리는 '대회' 제목 줄과 상태바). 웹 맨 위에 내 벨트 색 그라데이션이 깔리면, 그 맨 윗색을
  // 보내 앱 머리를 같은 색으로 칠해 이음매를 없앤다. 스크롤로 그라데이션이 올라가면 옅어진 색을 다시 보내고,
  // 다 사라지면 color:null(앱 기본색). 구버전 앱은 모르므로 지원 목록에 있을 때만 보낸다.
  COMPETITION_HEADER_TINT: "COMPETITION_HEADER_TINT",
  // 홈 머리 색(앱이 그리는 로고 줄과 상태바). 홈 맨 위 밸런스 게임 띠가 보이는 동안 그 먹색을 보내 앱 머리를 같은 색으로
  // 칠하고, 피드가 담긴 흰 판이 화면 위에 닿으면 color:null(앱 기본 흰 머리). 구버전 앱은 모르므로 지원 목록에 있을 때만 보낸다.
  HOME_HEADER_TINT: "HOME_HEADER_TINT",
  // 웹 시트 열림·닫힘(#465 · jiu-jitsu-ios#314). 웹 바텀 시트가 화면에 떠 있는 동안 open:true, 다 내려가면 false.
  // 앱은 열려 있는 동안 떠 있는 탭 바를 숨기고 가린 높이(obscuredContentInsets)를 0으로 돌려, 시트가 탭 바 자리까지
  // 내려오고 딤이 그 자리를 덮게 한다. dimmed는 웹 딤이 깔린 동안만 true — 닫기 시작하면 open은 true인 채 dimmed만
  // false로 먼저 알려, 앱 머리줄 딤이 웹 딤과 함께 걷힌다. 구버전 앱은 모르므로 지원 목록에 있을 때만 보낸다(useNativeSheetOpen).
  SET_SHEET_OPEN: "SET_SHEET_OPEN",
  // 머리줄 유리 면(jiu-jitsu-ios 상단 블러). 앱은 홈 · 대회 탭 웹뷰를 앱 머리줄(상태바 포함) 뒤까지 깔고, 그 높이를
  // `--app-header-obscured-top`으로 문서 시작 때 넣는다. 웹은 맨 위를 그만큼 비우고 붙는 줄(칩 · 필터 줄)을 그 아래에 붙이며,
  // 줄 위로 유리 면을 늘여 그리고 active:true를 보낸다 — 앱은 머리줄 바탕을 비워 웹 유리 면 한 장이 머리줄과 줄을 끊김 없이
  // 덮게 한다. 화면을 떠나면 false(앱은 웹뷰를 머리줄 아래로 되돌린다). 구버전 앱은 높이를 넣지 않고 웹뷰를 머리줄 아래에 둔다.
  SET_TOP_GLASS: "SET_TOP_GLASS",
  // 글 · 댓글 등록 성공(#495 · jiu-jitsu-ios#333). 글이면 kind:"POST", 댓글 · 답글 · 밸런스 게임 댓글이면 "COMMENT".
  // 앱은 이걸 받아 알림 권한 안내를 띄울지 정한다 — 언제 · 몇 번 물을지는 앱이 정하고 웹은 등록할 때마다 보내기만 한다.
  // 수정 · 실패 · 예시(데모)에서는 보내지 않는다. 결과 회신이 없고, 모르는 앱(구버전 iOS · 안드로이드)은 무시하므로
  // 지원 목록을 보지 않고 보낸다.
  CONTENT_CREATED: "CONTENT_CREATED",
  // 분석 기록(GA) 하나를 앱에 넘김(#575 · jiu-jitsu-ios#424). 웹뷰 화면의 행동도 앱이 대신 GA에 기록해,
  // 같은 사람이 앱 · 웹뷰에서 한 명으로 세어지게 한다. 웹은 `track()`(shared/lib/analytics)만 부른다.
  // 앱은 사전 검사 뒤 `surface`=webview를 붙여 기록한다. 결과 회신은 없다.
  // 구버전 앱은 모르므로 지원 목록에 있을 때만 보낸다 — 없으면 기록을 버린다.
  ANALYTICS_EVENT: "ANALYTICS_EVENT",
} as const;
export type OutboundMessageType =
  (typeof OutboundMessageType)[keyof typeof OutboundMessageType];

/** 네이티브 → 웹 (window.WebBridge.receive) */
export const InboundMessageType = {
  AUTH_LOGIN_SUCCESS: "AUTH_LOGIN_SUCCESS",
  AUTH_LOGIN_CANCELLED: "AUTH_LOGIN_CANCELLED",
  AUTH_SESSION_EXPIRED: "AUTH_SESSION_EXPIRED",
  AUTH_LOGOUT: "AUTH_LOGOUT",
  // 네이티브 뒤로가기(스와이프 백). 가드를 켠(SET_LEAVE_GUARD enabled:true) 화면에만 보낸다. 웹이 한 단계
  // 위로 처리하고(시트 닫기·이탈 확인 등) 실제로 닫을 때만 스스로 CLOSE_SUBVIEW를 보낸다.
  // 안드로이드 앱은 첫 화면(홈 · 대회 탭) 문서가 SET_SHEET_OPEN open:true를 알린 동안의 시스템 뒤로도 보낸다(#714 ·
  // jiu-jitsu-android#32) — 가드는 켜지 않아도 된다. 웹은 맨 위 웹 시트 하나를 닫고(useNativeSheetBack), 다 내려가면
  // 지금처럼 open:false를 보낸다. 닫을 시트가 없으면(내려가는 중 등) 무시한다. 이탈 가드가 붙은 문서(글쓰기 · 수정 등)에서는
  // 시트 쪽은 손대지 않고 가드가 한 단계 위로 처리한다 — 서브뷰에는 지금처럼 가드를 켠 화면에만 보낸다.
  BACK_PRESSED: "BACK_PRESSED",
  // SHOW_CONFIRM_DIALOG / SHOW_SELECT_SHEET의 결과. requestId로 어느 요청의 답인지 식별한다.
  CONFIRM_DIALOG_RESULT: "CONFIRM_DIALOG_RESULT",
  SELECT_SHEET_RESULT: "SELECT_SHEET_RESULT",
  // PICK_PHOTOS의 결과. 취소하면 files가 빈 배열이다.
  PHOTOS_PICKED: "PHOTOS_PICKED",
  // 내 프로필(벨트 · 닉네임 · 사진 등)을 앱에서 바꿨음(jiu-jitsu-frontend#413 · #686). 앱에서 저장한 뒤 떠 있는 모든 웹뷰에 보낸다.
  // 웹은 내 벨트를 다시 읽고, 벨트가 그대로여도 화면을 한 번 새로 그린다(닉네임 · 사진). payload 없음. 이 메시지가 없어도 웹뷰가 다시 보일 때
  // 한 번 더 확인하므로(MyBeltWatcher) 구버전 앱에서도 결국 맞춰진다 — 이 메시지는 가려지지 않은 화면을 위한 것이다.
  PROFILE_UPDATED: "PROFILE_UPDATED",
  // 앱에서 회원 차단·해제가 바뀌었음(jiu-jitsu-frontend#488, 남의 프로필 ⋯ 메뉴 — jiu-jitsu-ios#328). 떠 있는 모든 웹뷰에 보낸다.
  // 웹은 떠 있는 화면(피드 · 상세 · 댓글)을 다시 불러와 그 회원의 글 · 댓글을 가리거나 다시 보여 준다(BlockChangeWatcher).
  // 이 메시지를 모르는 구버전 앱은 보내지 않을 뿐이라 지금 동작 그대로다.
  USER_BLOCK_CHANGED: "USER_BLOCK_CHANGED",
  // 대회 상세 · 대회 탭 결과 카드에서 연 대회 기록 추가(OPEN_COMPETITION_RECORD)를 앱이 저장했음(jiu-jitsu-frontend#545 ·
  // jiu-jitsu-ios#397). 저장에 성공했을 때만 떠 있는 모든 웹뷰에 보낸다. 웹은 그 대회의 결과 남기기 배너 · 카드를 바로 닫고
  // 내 기록을 다시 읽어 다른 대회도 맞춘다. 이 메시지를 모르는 구버전 앱에서는 다음에 화면을 열 때 서버가 거른다.
  COMPETITION_RECORD_SAVED: "COMPETITION_RECORD_SAVED",
  // COMPETITION_ALERTS_ENABLED { requestId }의 답 — 기기 알림이 켜져 있는지(#541 · jiu-jitsu-ios#395). 보낸 웹뷰에만 온다.
  // 앱이 capability로 COMPETITION_ALERTS_ENABLED를 알릴 때만 requestId를 실어 보내므로, 옛 앱에서는 오지 않는다.
  COMPETITION_ALERTS_RESULT: "COMPETITION_ALERTS_RESULT",
  // CONTENT_ALERTS_ENABLED { requestId }의 답 — 기기 알림이 켜져 있는지(#633 · jiu-jitsu-ios#466). 보낸 웹뷰에만 온다.
  CONTENT_ALERTS_RESULT: "CONTENT_ALERTS_RESULT",
} as const;
export type InboundMessageType =
  (typeof InboundMessageType)[keyof typeof InboundMessageType];

/**
 * 로그인 안내 이유(GA 이벤트 사전 "로그인 안내 이유", #577). 앱은 이 값으로 `login_prompt_view` · 로그인 시작 ·
 * 가입까지 기록하고(jiu-jitsu-ios#426), 브라우저는 "앱에서 계속할 수 있어요" 창 기록에 쓴다.
 * 사전과 다른 값(오타)이 GA에 쌓이지 않게 닫힌 목록으로 둔다. 새 값은 사전에 먼저 더한다.
 * `my_tab`은 앱 MY 탭(네이티브) 값이라 웹에서는 쓰지 않는다.
 *
 * 웹은 로그인 안내를 보낼 때 늘 이 중 하나를 싣는다(#533) — `requireAuth` · `promptLogin` ·
 * `useLoginGuard().guard(action, reason, message)` · `requestNativeLogin(reason)`에서 필수라 빠뜨리면 타입이 막는다.
 * 앱은 이 값으로 알럿 문구를 고른다(jiu-jitsu-ios#392) — 목록에 없는 값이나 이유가 없는 옛 웹은 지금 기본 문구.
 * 어디서 어떤 값인지:
 * - `like` 글 · 피드 · 밸런스 · 댓글 좋아요 / `save` 저장 / `write` 글쓰기
 * - `comment` 댓글쓰기 · 게스트 입력 바 / `reply` 답글 버튼 · 답글 등록 401
 * - `vote` 밸런스 게임 투표 / `interest` · `interest_filter` 대회 관심 · '관심 대회만' 필터
 * - `alert` 대회 알림 · 글 '알림 받기' 401 / `info_report` 대회 정보 제보 / `record` 내 기록에 남기기
 * - `report` · `block` 신고 · 차단 401 / `profile` 브라우저에서 남의 작성자 누름
 * - `session_expired` 로그인으로 알던 화면에서 세션이 끝남(삭제 · 숨기기 등 401) — 앱은 기본 문구가 맞다
 */
export const LOGIN_PROMPT_REASONS = [
  "write",
  "comment",
  "reply",
  "like",
  "save",
  "vote",
  "interest",
  "interest_filter",
  "alert",
  "info_report",
  "record",
  "report",
  "block",
  "my_tab",
  "profile",
  "session_expired",
] as const;

export type LoginPromptReason = (typeof LOGIN_PROMPT_REASONS)[number];

/** `AUTH_LOGIN_PROMPT` payload. 이유는 사전 코드 — 앱은 기록과 알럿 문구 고르기에 쓴다(jiu-jitsu-ios#392 · #426). */
export type AuthLoginPayload = {
  reason: LoginPromptReason;
};

/** `SET_LEAVE_GUARD` payload — 지금 화면을 스와이프 백으로 바로 닫으면 안 되는지. */
export type LeaveGuardPayload = {
  enabled: boolean;
};

/**
 * `OPEN_SUBVIEW` payload — 네이티브가 풀스크린 웹뷰로 열 대상.
 * url은 동일 origin 절대경로여야 한다(httpOnly 세션 쿠키 공유 → 로그인 상태 유지).
 * 표시는 항상 push다. 제목은 웹 앱바가 그리므로 임시 제목도 넘기지 않는다.
 */
export type OpenSubviewPayload = {
  url: string;
};

/**
 * 확인 알럿 제목을 "말줄임 가능한 부분 + 항상 온전히 보여야 하는 접미사"로 나눈 것.
 *
 * WHY: "{닉네임}님 차단"처럼 가변 문자열이 섞인 제목은 1줄 고정 정책상 닉네임만 tail 말줄임하고
 * "님 차단"은 항상 보여야 한다. 말줄임 폭은 렌더링 시점에만 정해지므로 웹이 잘라 보낼 수 없고,
 * 완성 문자열 하나로는 알럿을 그리는 쪽이 닉네임 경계를 알 수 없어 경계를 계약으로 넘긴다.
 */
export type ConfirmDialogTitleParts = {
  /** 폭이 모자라면 tail 말줄임되는 부분(닉네임 등). */
  truncatable: string;
  /** 절대 잘리지 않는 접미사("님 차단" 등). */
  suffix: string;
};

/**
 * `SHOW_CONFIRM_DIALOG` payload — 네이티브가 그릴 확인 알럿.
 *
 * 문구·라벨은 전부 웹이 채운다(네이티브는 셸만 소유). destructive면 확인 버튼을 위험색으로 그린다.
 */
export type ConfirmDialogPayload = {
  /** 웹이 발급하는 요청 식별자 — 결과 회신을 이 값으로 매칭한다. */
  requestId: string;
  /** 완성 제목. titleParts가 있어도 항상 채운다 — titleParts를 모르는 구버전 앱은 이 값으로 그린다. */
  title: string;
  /** 있으면 title 대신 이 조합으로 그린다(truncatable만 말줄임, suffix는 온전히). */
  titleParts?: ConfirmDialogTitleParts;
  message?: string;
  confirmText: string;
  /** 미지정 시 네이티브가 "취소"를 쓴다. */
  cancelText?: string;
  destructive?: boolean;
};

/** 알럿 종료 사유. dismiss = 바깥 탭·뒤로가기 등 명시적 취소가 아닌 닫힘. */
export type ConfirmDialogResult = "confirm" | "cancel" | "dismiss";

/** `CONFIRM_DIALOG_RESULT` payload. */
export type ConfirmDialogResultPayload = {
  requestId: string;
  result: ConfirmDialogResult;
};

/** 선택 시트의 단일 항목. value는 API로 보낼 코드, label은 사용자에게 보일 문구. */
export type SelectSheetOption = {
  value: string;
  label: string;
  /** 이 항목을 고르면 자유 입력 필드를 함께 노출한다(신고 사유의 "기타" 등). */
  allowsCustomText?: boolean;
};

/**
 * `SHOW_SELECT_SHEET` payload — 네이티브가 그릴 선택 바텀시트(신고 사유 등).
 *
 * 신고 전용으로 두지 않는 이유: 항목을 웹이 넘기면 사유가 늘어도 앱을 건드리지 않는다.
 */
export type SelectSheetPayload = {
  requestId: string;
  title: string;
  /** 제목 아래 보조 설명(선택). */
  message?: string;
  options: SelectSheetOption[];
  /** 자유 입력 필드의 placeholder(선택) — 문구를 웹이 소유하기 위해 payload로 넘긴다. */
  customTextPlaceholder?: string;
  /**
   * 자유 입력 최대 글자 수(선택, UTF-16 단위). 숫자를 웹이 소유해 앱 배포 없이 바꾼다.
   * 값이 없으면 네이티브 기본값(200)을 쓴다.
   */
  customTextMaxLength?: number;
  submitText: string;
};

/** 시트 종료 사유. dismiss = 제출 없이 닫힘. */
export type SelectSheetResult = "submit" | "dismiss";

/**
 * `SELECT_SHEET_RESULT` payload. submit일 때만 value/customText가 채워진다.
 *
 * value는 항상 선택된 항목의 코드다(자유 입력 항목이어도 그 항목의 value를 그대로 보낸다).
 * customText는 `allowsCustomText` 항목을 골라 입력했을 때만 함께 채운다.
 */
export type SelectSheetResultPayload = {
  requestId: string;
  result: SelectSheetResult;
  value?: string;
  customText?: string;
};

/**
 * `SHOW_SHARE_SHEET` payload — 네이티브가 띄울 시스템 공유 시트.
 *
 * url은 공유 대상(게시글 상세)의 절대 URL이다. 환경별 origin을 그대로 실어 보내 dev는 dev,
 * 운영은 운영 링크가 공유된다. 정렬 등 열람 쿼리는 떼고, 공유 표시(utm_source · utm_medium=share · utm_campaign, #579)만 붙인다.
 */
export type ShareSheetPayload = {
  url: string;
};

/**
 * `COMPETITION_ALERTS_ENABLED` payload — 관심 대회 알림을 켰다(첫 관심 시트의 '알림 받기' — PUT /notice/setting/competition 성공,
 * 또는 설정이 켜진 채 대회 상세 종으로 이 대회 알림을 켬 — PUT /competitions/{id}/notice 성공, #541).
 * 앱은 이 신호로 열린 설정 화면을 다시 읽고, 기기 알림이 꺼져 있으면 켜는 방법을 안내한다.
 * competitionId는 시트가 묻던(또는 종을 켠) 대회의 서버 id를 숫자 문자열로 보낸다(예 "32"). 이미 깔린 앱은 문자열만 받고,
 * 새 앱(jiu-jitsu-ios#281)은 숫자·숫자 문자열 둘 다 받는다 — 구버전 호환을 위해 문자열이다. 대회 없이 켰으면 빠진다.
 */
export type CompetitionAlertsEnabledPayload = {
  competitionId?: string;
  /**
   * 앱이 기기 알림 확인 결과를 돌려주길 원할 때만 싣는다(#541 · jiu-jitsu-ios#395). 앱이 capability(`AppBridgeCapabilities`)에
   * `COMPETITION_ALERTS_ENABLED`를 알릴 때만 보낸다 — 앱은 권한 확인(미정이면 권한 창의 답) 뒤 `COMPETITION_ALERTS_RESULT`로 답한다.
   * 없으면 앱은 답하지 않고 안내만 한다(옛 웹 · 옛 앱과 같은 모양).
   */
  requestId?: string;
};

/**
 * `COMPETITION_ALERTS_RESULT` payload — `COMPETITION_ALERTS_ENABLED { requestId }`의 답(#541 · jiu-jitsu-ios#395).
 * deviceEnabled는 기기 알림이 켜져 있는지(허용 · 방금 허용). false면 앱이 "기기 알림이 꺼져 있어요"를 띄우는데,
 * 웹에서 온 요청에는 로그인 동안 한 번만 띄운다 — 그래서 웹은 false일 때마다 짧은 안내를 직접 띄운다.
 */
export type CompetitionAlertsResultPayload = {
  requestId: string;
  deviceEnabled: boolean;
};

/**
 * `CONTENT_ALERTS_ENABLED` payload — 글 · 밸런스 게임 상세의 알림 종을 켰다(#633 · jiu-jitsu-ios#466).
 * contentId는 앱 로그용 숫자 문자열(대회 쪽과 같은 모양). requestId는 늘 싣는다 — capability가 있을 때만 보내기 때문이다.
 */
export type ContentAlertsEnabledPayload = {
  requestId: string;
  contentId?: string;
};

/** `CONTENT_ALERTS_RESULT` payload — `CONTENT_ALERTS_ENABLED`의 답. 모양은 대회 쪽 답과 같다. */
export type ContentAlertsResultPayload = {
  requestId: string;
  deviceEnabled: boolean;
};

/**
 * `SET_SHEET_OPEN` payload — 웹 시트가 하나라도 떠 있으면 open true, 마지막 시트가 다 내려가면 false.
 * dimmed는 딤이 깔린 동안만 true(내려가기 시작하면 false).
 */
export type SheetOpenPayload = {
  open: boolean;
  dimmed: boolean;
};

/** `SET_TOP_GLASS` payload — 웹이 머리줄 뒤까지 유리 면을 그리는 동안 true, 화면을 떠나면 false. */
export type TopGlassPayload = {
  active: boolean;
};

/**
 * `CONTENT_CREATED` payload — 방금 등록한 것. 답글 · 밸런스 게임 댓글도 COMMENT다.
 * VOTE는 밸런스 게임 투표가 서버에 반영되고 최종 선택이 남았을 때다(#696, 취소로 끝나면 보내지 않음).
 * 이 값을 모르는 옛 앱은 로그만 남기고 무시한다.
 */
export type ContentCreatedPayload = {
  kind: "POST" | "COMMENT" | "VOTE";
};

/**
 * `ANALYTICS_EVENT` payload — GA 이벤트 하나.
 *
 * - name: 이벤트 사전의 이름(영문자로 시작, 영문 · 숫자 · 밑줄, 40자 이내).
 * - params: 꼬리표. 값은 문자열 또는 정수뿐이다(참 · 거짓은 "true" · "false" 문자열, 빈 값은 키째 빠짐).
 *   문자열은 100자 이내 코드 값이다(안내 문구 · 사람이 쓴 글 · 검색어는 싣지 않는다).
 *   `surface`는 싣지 않는다 — 앱이 붙인다. 꼬리표가 없으면 빈 객체다.
 */
export type AnalyticsEventPayload = {
  name: string;
  params: Record<string, string | number>;
};

/** `COMPETITION_HEADER_TINT` payload — 앱 머리를 칠할 색. "#RRGGBB" 이거나 null(앱 기본 머리색으로). */
export type CompetitionHeaderTintPayload = {
  color: string | null;
};

/** `HOME_HEADER_TINT` payload — 앱 홈 머리를 칠할 색. "#RRGGBB" 이거나 null(앱 기본 머리색으로). */
export type HomeHeaderTintPayload = {
  color: string | null;
};

/**
 * `OPEN_HOME_FEED` payload(선택) — 홈 피드를 어떤 글로 열지. 둘 중 하나만 보낸다.
 * - competitionId: 이 대회 글만(서버 대회 id, 숫자 — #597 · jiu-jitsu-ios#437)
 * - categoryId: 이 카테고리 탭(서버 카테고리 id, 숫자 — #643 · jiu-jitsu-ios#480)
 * 없으면 홈 피드를 그대로 연다.
 */
export type OpenHomeFeedPayload = {
  competitionId?: number;
  categoryId?: number;
};

/**
 * `OPEN_COMPETITION_RECORD` payload — 결과를 남길 대회. 앱은 이름·연도를 미리 채운다.
 * competitionId는 서버 대회 id를 숫자 문자열로 보낸다(예 "32") — 이미 깔린 앱은 문자열만 받고,
 * 새 앱(jiu-jitsu-ios#281)은 숫자·숫자 문자열 둘 다 받는다.
 */
export type OpenCompetitionRecordPayload = {
  competitionId: string;
  name: string;
  /** 대회 연도. 예: 2026 */
  year: number;
};

/** `PICK_PHOTOS` payload — 네이티브가 열 사진 선택 화면. */
export type PickPhotosPayload = {
  requestId: string;
  /** 고를 수 있는 최대 장수(남은 첨부 자리). 네이티브는 이만큼만 고르게 한다(PHPicker selectionLimit). */
  limit: number;
};

/**
 * 네이티브가 고른 사진 1장.
 *
 * 네이티브가 HEIC를 JPEG로 바꾸고 긴 변을 2400px 이내로 줄여 보낸다 — 원본을 그대로 실으면 장당 수 MB의
 * base64가 evaluateJavaScript를 지나야 해서 느리다. 2400은 크롭으로 확대해도 업로드 기준(긴 변 1600)을
 * 지키는 여유이고, 최종 압축은 웹이 지금처럼 한다(compressImage).
 */
export type PickedPhoto = {
  /** 파일 이름(확장자 포함). 로그·업로드 파일명에 쓴다. */
  name: string;
  /** 예: "image/jpeg" */
  mimeType: string;
  /** 바이트의 base64 문자열(`data:` 접두사 없이). */
  data: string;
};

/** `PHOTOS_PICKED` payload. 고른 순서대로이며, 취소하면 files가 빈 배열이다. */
export type PhotosPickedPayload = {
  requestId: string;
  files: PickedPhoto[];
  /**
   * 골랐지만 변환에 실패해 files에서 빠진 장수. 없으면 0으로 본다(이 값을 모르는 구버전 앱).
   * 전부 실패하면 files는 비고 이 값만 남는다 — 취소(files 빈 배열, failedCount 0)와 구분하기 위함.
   */
  failedCount?: number;
};

/** `USER_BLOCK_CHANGED` payload. 웹은 다시 불러오기에만 쓰고 이 값으로 화면을 직접 바꾸지 않는다. */
export type UserBlockChangedPayload = {
  /** 차단·해제한 회원 id. */
  userId: number;
  /** 바뀐 뒤 상태. true=차단. */
  blocked: boolean;
};

/**
 * `COMPETITION_RECORD_SAVED` payload. competitionId는 기록에 건 서버 대회 id — OPEN_COMPETITION_RECORD로 보낸 값 그대로
 * 숫자 문자열(예 "32")로 받는다(숫자로 와도 읽는다). 빠져 있으면 웹은 내 기록을 다시 읽기만 한다.
 */
export type CompetitionRecordSavedPayload = {
  competitionId?: string | number;
};

/** `AUTH_LOGIN_SUCCESS` payload. refreshToken은 네이티브가 보관하고 웹엔 accessToken만 전달. */
export type AuthLoginSuccessPayload = {
  accessToken: string;
};

/** 모든 브릿지 메시지의 공통 봉투(Envelope). */
/** `OPEN_USER_PROFILE` payload — 프로필을 열 회원. */
export type OpenUserProfilePayload = {
  /** 글·댓글 응답의 author.id. */
  userId: number;
  /** 내 글·댓글이면 true — 네이티브는 userId 대신 MY 탭을 연다. */
  isMe: boolean;
};

export type BridgeMessage<P = unknown> = {
  type: string;
  payload?: P;
};

/**
 * 네이티브 → 웹 인바운드 메시지의 판별 유니온.
 * 핸들러에서 `switch (message.type)`으로 안전하게 좁혀 쓰기 위함.
 */
export type InboundMessage =
  | {
      type: typeof InboundMessageType.AUTH_LOGIN_SUCCESS;
      payload: AuthLoginSuccessPayload;
    }
  | { type: typeof InboundMessageType.AUTH_LOGIN_CANCELLED }
  | { type: typeof InboundMessageType.AUTH_SESSION_EXPIRED }
  | { type: typeof InboundMessageType.AUTH_LOGOUT }
  | { type: typeof InboundMessageType.BACK_PRESSED }
  | {
      type: typeof InboundMessageType.CONFIRM_DIALOG_RESULT;
      payload: ConfirmDialogResultPayload;
    }
  | {
      type: typeof InboundMessageType.SELECT_SHEET_RESULT;
      payload: SelectSheetResultPayload;
    }
  | {
      type: typeof InboundMessageType.PHOTOS_PICKED;
      payload: PhotosPickedPayload;
    }
  | { type: typeof InboundMessageType.PROFILE_UPDATED }
  | {
      type: typeof InboundMessageType.USER_BLOCK_CHANGED;
      payload: UserBlockChangedPayload;
    }
  | {
      type: typeof InboundMessageType.COMPETITION_RECORD_SAVED;
      payload?: CompetitionRecordSavedPayload;
    }
  | {
      type: typeof InboundMessageType.COMPETITION_ALERTS_RESULT;
      payload: CompetitionAlertsResultPayload;
    }
  | {
      type: typeof InboundMessageType.CONTENT_ALERTS_RESULT;
      payload: ContentAlertsResultPayload;
    };
