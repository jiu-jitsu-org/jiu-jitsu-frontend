import type {
  BalanceGame,
  BalanceGameList,
  BalanceGameListQuery,
  BalanceGameOption,
  BalanceOptionKey,
} from "@/features/community/domain/balance-game";
import type { BalanceGameRepository } from "@/features/community/domain/balance-game-repository";
import { HttpError, type HttpClient } from "@/shared/lib/http";

/**
 * 업스트림 밸런스 게임 API를 사용하는 infrastructure 구현.
 *
 * 경로 prefix `/api`: 업스트림은 {API_BASE_URL}/api/... 아래에 라우트가 있다(기존 repository와 동일).
 * 응답 봉투 { success, code, message, data }에서 data를 한 겹 벗겨 도메인으로 매핑한다.
 *
 * 조회는 토큰 유무에 따라 myVote가 채워지고(비로그인 가능), 투표는 authed 클라이언트가 필요하다.
 * 어느 쪽이든 응답 형태가 같아 매핑을 공유한다.
 */
const BALANCE_GAME_ENDPOINT_PATH = "/api/community/balance-game";

type Envelope<T> = {
  success: boolean;
  code: string;
  message: string;
  data: T;
};

/** 선택지 DTO. image는 미등록 시 null로 온다. */
type BalanceGameOptionDto = {
  option: BalanceOptionKey;
  text: string;
  image: { id: number; imageUrl: string } | null;
  voteCount: number;
};

type BalanceGameDto = {
  contentId: number;
  /** 판 타이틀(#682, 최대 30자). 없는 지난 판은 null — 없거나 빈 값이면 타이틀 없는 판. */
  title?: string | null;
  endAt: string;
  serverTime: string;
  closed: boolean;
  /** 투표 시작 일시(jiu-jitsu-backend#198). */
  startAt?: string;
  /** 투표 시작 여부. */
  started?: boolean;
  /** 메인이 마감된 게임을 결과로 줄 때 그 끝 시각. 그 외에는 null. */
  resultUntil?: string | null;
  optionA: BalanceGameOptionDto;
  optionB: BalanceGameOptionDto;
  totalVoteCount: number;
  /** 미투표면 null. */
  myVote: BalanceOptionKey | null;
  /** 결과를 봤는지(#685). 내가 투표한 끝난 판만 true/false, 그 밖은 null. */
  resultSeen?: boolean | null;
  commentCount: number;
  /** 내가 댓글을 남겼는지. 비로그인은 false. */
  isCommented: boolean;
  likeCount: number;
  /** 비로그인은 false. */
  isLiked: boolean;
  /** 조회수. */
  viewCount?: number;
  /** 미설정이면 null로 온다 — 서버 기본이 켜짐이라 매핑 시 true로 정규화(게시글 상세와 같다, #527). */
  noticeEnabled?: boolean | null;
  /** 게임 진행 날짜(ISO 8601 date, 시각 없음 — 예: "2026-09-10"). */
  gameDate?: string;
};

/**
 * 참여한 게임 목록 응답 DTO(봉투 data 안의 형태, jiu-jitsu-backend#156).
 *
 * 내가 쓴 글(GET /board/write)과 같은 Spring Page 모양에 항목만 상세 DTO(BalanceGameDto)를 담는다.
 * 정렬은 gameDate 최신순으로 서버가 고정하고, 마감된 판은 포함 · 투표를 취소한 판은 빠진다.
 */
type BalanceGameListDto = {
  content: BalanceGameDto[];
  totalElements: number;
  totalPages: number;
  size: number;
  number: number;
  last: boolean;
};

/**
 * 참여한 게임 목록 경로.
 */
const PARTICIPATED_PATH = `${BALANCE_GAME_ENDPOINT_PATH}/participated`;

/**
 * 선택지 매핑.
 *
 * key는 DTO의 option을 그대로 쓴다 — 투표 요청 body에 되돌려 보내는 값이라, 화면이 A/B를
 * 다시 만들어내지 않고 서버가 준 식별자를 왕복시키는 편이 안전하다.
 */
function toBalanceGameOption(dto: BalanceGameOptionDto): BalanceGameOption {
  return {
    key: dto.option,
    text: dto.text,
    imageUrl: dto.image?.imageUrl ?? null,
    voteCount: dto.voteCount ?? 0,
  };
}

function toBalanceGame(dto: BalanceGameDto): BalanceGame {
  return {
    contentId: dto.contentId,
    title: dto.title?.trim() || null,
    endAt: dto.endAt,
    serverTime: dto.serverTime,
    closed: dto.closed,
    // 교체 버퍼 계약(jiu-jitsu-backend#198)도 나중에 생겨 방어적으로 읽는다 — 없으면 지금까지처럼
    // 시작한 판, 결과 노출 끝 시각 없음으로 본다.
    startAt: dto.startAt,
    started: dto.started ?? true,
    resultUntil: dto.resultUntil ?? null,
    optionA: toBalanceGameOption(dto.optionA),
    optionB: toBalanceGameOption(dto.optionB),
    totalVoteCount: dto.totalVoteCount ?? 0,
    myVote: dto.myVote ?? null,
    // 서버(jiu-jitsu-backend#290)보다 먼저 나가도 화면이 뜨게 방어적으로 읽는다 — 없으면 모름(null)이라 어제 결과를 그리지 않는다.
    resultSeen: dto.resultSeen ?? null,
    commentCount: dto.commentCount ?? 0,
    // 좋아요·댓글여부·알림·조회수는 나중에 추가된 계약이라 방어적으로 읽는다 — 배포 순서상 아직
    // 내려오지 않는 환경에서도 화면이 뜨는 편이 낫다(카운트 0 · 미선택으로 보인다. 종은 서버 기본인 켜짐).
    commented: dto.isCommented ?? false,
    likeCount: dto.likeCount ?? 0,
    isLiked: dto.isLiked ?? false,
    noticeEnabled: dto.noticeEnabled ?? true,
    // 날짜는 폴백을 만들지 않는다 — 없는 날짜를 endAt 등으로 지어내면 마감 정책이 바뀔 때
    // 하루씩 밀린 값을 조용히 그린다. 값이 없으면 메타 행이 날짜 항목째 뺀다.
    gameDate: dto.gameDate,
    views: dto.viewCount ?? 0,
  };
}

function toBalanceGameList(dto: BalanceGameListDto): BalanceGameList {
  return {
    items: (dto.content ?? []).map(toBalanceGame),
    page: dto.number,
    size: dto.size,
    totalElements: dto.totalElements,
    totalPages: dto.totalPages,
    isLast: dto.last,
  };
}

export class ExternalBalanceGameRepository implements BalanceGameRepository {
  constructor(private readonly httpClient: HttpClient) {}

  async getCurrent(): Promise<BalanceGame | null> {
    // 진행 중인 게임이 없으면 data가 null로 온다(200 + success:true). 에러로 올리지 않고
    // 그대로 null을 돌려줘 화면이 "카드 미노출"로 처리하게 한다.
    const response = await this.httpClient.get<Envelope<BalanceGameDto | null>>(
      { path: BALANCE_GAME_ENDPOINT_PATH },
    );

    return response.data ? toBalanceGame(response.data) : null;
  }

  async getById(contentId: number): Promise<BalanceGame | null> {
    // 없는 컨텐츠를 업스트림이 404로 줄지 200 + data:null로 줄지 계약이 확정되지 않았다.
    // 호출부가 분기할 것은 "화면을 닫는다" 하나뿐이라 두 형태를 여기서 null로 합친다.
    try {
      const response = await this.httpClient.get<
        Envelope<BalanceGameDto | null>
      >({ path: `${BALANCE_GAME_ENDPOINT_PATH}/${contentId}` });

      return response.data ? toBalanceGame(response.data) : null;
    } catch (error) {
      if (error instanceof HttpError && error.status === 404) return null;
      throw error;
    }
  }

  async recordView(contentId: number): Promise<number> {
    const response = await this.httpClient.post<
      Envelope<{ contentId: number; viewCount: number }>
    >({ path: `${BALANCE_GAME_ENDPOINT_PATH}/${contentId}/views` });
    return response.data.viewCount;
  }

  async recordResultView(contentId: number): Promise<void> {
    // 응답 data는 null이다 — 남겼는지만 안다.
    await this.httpClient.post<Envelope<null>>({
      path: `${BALANCE_GAME_ENDPOINT_PATH}/${contentId}/result-views`,
    });
  }

  async getParticipated(query: BalanceGameListQuery): Promise<BalanceGameList> {
    // 내가 쓴 글(GET /board/write)처럼 Spring Pageable만 평탄한 쿼리스트링으로 보낸다.
    const response = await this.httpClient.get<Envelope<BalanceGameListDto>>({
      path: PARTICIPATED_PATH,
      query: { page: query.page, size: query.size },
    });

    return toBalanceGameList(response.data);
  }

  async vote(
    contentId: number,
    option: BalanceOptionKey,
  ): Promise<BalanceGame> {
    // 응답이 투표 반영 후의 최신 전체 상태라 별도 재조회가 필요 없다.
    const response = await this.httpClient.post<Envelope<BalanceGameDto>>({
      path: `${BALANCE_GAME_ENDPOINT_PATH}/${contentId}/vote`,
      body: { option },
    });

    return toBalanceGame(response.data);
  }
}
