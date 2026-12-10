import type {
  Competition,
  CompetitionDivision,
  CompetitionFee,
  CompetitionStatus,
} from "@/features/competition/domain/competition";
import {
  entrySiteName,
  isWebUrl,
  type CompetitionEntryLink,
  type CompetitionEntryLinkKind,
  type CompetitionEntrySite,
  type CompetitionEntrySiteKind,
} from "@/features/competition/domain/competition-entry-link";
import {
  COMPETITION_REGIONS,
  type CompetitionRegion,
} from "@/features/competition/domain/competition-region";
import {
  isDateKey,
  type CompetitionRegistration,
} from "@/features/competition/domain/competition-registration";

/**
 * 대회 API 공통 응답 모양(backend#193)과 도메인 매핑 — 대회 목록·상세·고르기와 게시글 응답의 대회 카드가 같이 쓴다.
 *
 * 날짜는 타임존 없는 "yyyy-MM-dd"라 그대로 한국 날짜로 둔다. enum은 여기서만 안다.
 */

/** 없거나 미공개 대회(404) */
export const COMPETITION_NOT_FOUND_CODE = "C0010";

/** 서버 공통 봉투 { success, code, message, data } */
export type Envelope<T> = {
  success: boolean;
  code: string;
  message: string;
  data: T;
};

/** CompetitionListItem — 목록·고르기·게시글 카드 */
export type CompetitionListItemDto = {
  competitionId: number;
  name: string;
  openDate: string;
  /** 여러 날 대회의 마지막 날(backend#227). 하루짜리면 null, 이 값을 모르는 서버면 오지 않는다. */
  endDate?: string | null;
  region: string | null;
  place: string | null;
  uniforms: string[] | null;
  audience: string | null;
  status: string;
  earlyBirdOpen: boolean | null;
  registrationStartDate: string | null;
  earlyBirdDeadline: string | null;
  registrationDeadline: string | null;
  viewCount: number | null;
  interestCount: number | null;
  interested: boolean | null;
  /** 관심 많은 대회(backend#206). 이 값을 모르는 서버면 오지 않는다. */
  popular?: boolean | null;
};

type CompetitionFeeDto = {
  label: string;
  amount: number;
  until: string | null;
};

/** CompetitionDetailResponse */
export type CompetitionDetailDto = CompetitionListItemDto & {
  today: string;
  startTime: string | null;
  venue: string | null;
  host: string | null;
  noticeUrl: string | null;
  fees: CompetitionFeeDto[] | null;
  feeNote: string | null;
  /** 일정 안내 한 줄(backend#364). 예: "계체 09:00부터 · 키즈부 먼저". 없으면 null, 이 값을 모르는 서버면 오지 않는다. */
  scheduleNote?: string | null;
  lastVerifiedDate: string | null;
  noticeEnabled: boolean | null;
  // 상태 링크 · 접수 사이트 · 도장 신청(backend#227). 서버가 승인했고 보이는 기간 안인 링크만 온다.
  // 원소 모양은 믿지 않는다 — null이거나 값 타입이 달라도 버리고 넘어간다.
  links?: (CompetitionLinkDto | null)[] | null;
  /** FLOWCOMP · STREET_JIUJITSU · JIUDAEPL · KSOC · OTHER, 모르면 null */
  registrationSite?: string | null;
  /** 도장(감독 · 코치)을 통해 신청하는 대회 — 서버가 정한다(지금은 접수 사이트 = 대한체육회). */
  clubRegistrationOnly?: boolean | null;
};

/** CompetitionLinkResponse — 보이는 기간은 서버가 이미 걸러서 웹은 쓰지 않는다. */
type CompetitionLinkDto = {
  type: string;
  url: string;
  visibleFrom?: string | null;
  visibleUntil?: string | null;
};

/** CompetitionListResponse */
export type CompetitionListDto = {
  today: string;
  competitions: CompetitionListItemDto[] | null;
  previousCursor: string | null;
  nextCursor: string | null;
};

/** CompetitionRegionsResponse — 공개 대회가 있는 시·도 enum(목록 region과 같은 값) */
export type CompetitionRegionsDto = {
  regions: string[] | null;
};

/** 시·도 enum ↔ 화면 이름. 순서는 행정구역 표준 순서(COMPETITION_REGIONS와 같다). */
const REGION_CODES: Record<CompetitionRegion, string> = {
  서울: "SEOUL",
  부산: "BUSAN",
  대구: "DAEGU",
  인천: "INCHEON",
  광주: "GWANGJU",
  대전: "DAEJEON",
  울산: "ULSAN",
  세종: "SEJONG",
  경기: "GYEONGGI",
  강원: "GANGWON",
  충북: "CHUNGBUK",
  충남: "CHUNGNAM",
  전북: "JEONBUK",
  전남: "JEONNAM",
  경북: "GYEONGBUK",
  경남: "GYEONGNAM",
  제주: "JEJU",
};

const REGION_BY_CODE = new Map(
  Object.entries(REGION_CODES).map(([region, code]) => [
    code,
    region as CompetitionRegion,
  ]),
);

const STATUS_CODES: Record<CompetitionStatus, string> = {
  upcoming: "UPCOMING",
  open: "OPEN",
  closed: "CLOSED",
  ended: "ENDED",
};

const STATUS_BY_CODE = new Map(
  Object.entries(STATUS_CODES).map(([status, code]) => [
    code,
    status as CompetitionStatus,
  ]),
);

const DIVISION_BY_UNIFORM: Record<string, CompetitionDivision> = {
  GI: "gi",
  NO_GI: "nogi",
};

// Map으로 찾는다 — 객체 조회는 "constructor" · "toString" 같은 코드에도 값이 나온다.
const ENTRY_LINK_KIND_BY_CODE = new Map<string, CompetitionEntryLinkKind>([
  ["REGISTRATION", "register"],
  ["ENTRY_LIST", "participants"],
  ["BRACKET", "bracket"],
  ["LIVE_MAT", "liveMat"],
  ["RESULT", "result"],
]);

const ENTRY_SITE_KIND_BY_CODE = new Map<string, CompetitionEntrySiteKind>([
  ["FLOWCOMP", "flowcomp"],
  ["STREET_JIUJITSU", "street"],
  ["JIUDAEPL", "judaepl"],
  ["KSOC", "kjf"],
]);

/** 참가 대상 제한 — 제한 없음(null)은 표시하지 않는다. */
const AUDIENCE_LABELS: Record<string, string> = {
  ADULT: "성인",
  KIDS: "키즈",
};

export function toRegionCode(region: CompetitionRegion): string {
  return REGION_CODES[region];
}

export function toStatusCode(status: CompetitionStatus): string {
  return STATUS_CODES[status];
}

/** 시·도 enum 목록을 화면 이름으로 — 모르는 값은 버리고 표준 순서로 맞춘다. */
export function toRegions(codes: readonly string[] | null): CompetitionRegion[] {
  const regions = new Set(
    (codes ?? []).flatMap((code) => {
      const region = REGION_BY_CODE.get(code);
      return region ? [region] : [];
    }),
  );
  return COMPETITION_REGIONS.filter((region) => regions.has(region));
}

export function toCompetition(dto: CompetitionListItemDto): Competition {
  const registration: CompetitionRegistration = {
    ...(dto.registrationStartDate ? { opensOn: dto.registrationStartDate } : {}),
    ...(dto.registrationDeadline ? { closesOn: dto.registrationDeadline } : {}),
    ...(dto.earlyBirdDeadline
      ? { earlyBirdClosesOn: dto.earlyBirdDeadline }
      : {}),
  };
  const region = dto.region ? REGION_BY_CODE.get(dto.region) : undefined;
  const audience = dto.audience ? AUDIENCE_LABELS[dto.audience] : undefined;
  return {
    id: dto.competitionId,
    name: dto.name,
    date: dto.openDate,
    ...(dto.endDate && isDateKey(dto.endDate) && dto.endDate > dto.openDate
      ? { endDate: dto.endDate }
      : {}),
    place: dto.place ?? "",
    ...(region ? { region } : {}),
    divisions: (dto.uniforms ?? []).flatMap((uniform) => {
      const division = DIVISION_BY_UNIFORM[uniform];
      return division ? [division] : [];
    }),
    ...(audience ? { audience } : {}),
    // 모르는 상태 값은 날짜로 다시 정하지 않고 접수 중으로 둔다 — 서버도 일정이 비면 접수 중으로 본다.
    status: STATUS_BY_CODE.get(dto.status) ?? "open",
    earlyBirdOpen: dto.earlyBirdOpen ?? false,
    ...(Object.keys(registration).length > 0 ? { registration } : {}),
    viewCount: dto.viewCount ?? 0,
    interestCount: dto.interestCount ?? 0,
    interested: dto.interested ?? false,
    popular: dto.popular ?? false,
  };
}

export function toCompetitionDetail(dto: CompetitionDetailDto): Competition {
  const scheduleNote =
    typeof dto.scheduleNote === "string" ? dto.scheduleNote.trim() : "";
  const entrySite =
    typeof dto.registrationSite === "string"
      ? toEntrySite(dto.registrationSite)
      : undefined;
  return {
    ...toCompetition(dto),
    ...(dto.startTime ? { startTime: dto.startTime.slice(0, 5) } : {}),
    ...(dto.venue ? { venue: dto.venue } : {}),
    ...(dto.host ? { host: dto.host } : {}),
    ...(dto.noticeUrl ? { noticeUrl: dto.noticeUrl } : {}),
    // 모르는 상태 코드는 toCompetition이 접수 중으로 두지만, 그 추측으로 신청하기를 띄우지는 않는다.
    entryLinks: toEntryLinks(dto.links, entrySite).filter(
      (link) => link.kind !== "register" || STATUS_BY_CODE.has(dto.status),
    ),
    ...(entrySite ? { entrySite } : {}),
    clubEntryOnly: dto.clubRegistrationOnly ?? false,
    fees: (dto.fees ?? []).map(
      (fee): CompetitionFee => ({
        label: fee.label,
        amount: fee.amount,
        ...(fee.until ? { until: fee.until } : {}),
      }),
    ),
    ...(dto.feeNote ? { feeNote: dto.feeNote } : {}),
    ...(scheduleNote ? { scheduleNote } : {}),
    ...(dto.lastVerifiedDate ? { verifiedOn: dto.lastVerifiedDate } : {}),
    noticeEnabled: dto.noticeEnabled ?? false,
  };
}

/** 모르는 종류 · http(s)가 아닌 주소 · 모양이 틀린 원소는 버린다 — 엉뚱한 버튼이나 이상한 링크가 생기지 않게. */
function toEntryLinks(
  dtos: unknown,
  site: CompetitionEntrySite | undefined,
): CompetitionEntryLink[] {
  if (!Array.isArray(dtos)) return [];
  return dtos.flatMap((dto: unknown): CompetitionEntryLink[] => {
    if (!isObject(dto) || typeof dto.type !== "string") return [];
    const kind = ENTRY_LINK_KIND_BY_CODE.get(dto.type);
    const url = typeof dto.url === "string" ? dto.url : undefined;
    if (!kind || !isWebUrl(url)) return [];
    const siteName = site ? entrySiteName(site.kind, kind, url) : undefined;
    return [{ kind, url, ...(siteName ? { siteName } : {}) }];
  });
}

/** 모르는 사이트 종류는 기타로 둔다. */
function toEntrySite(code: string): CompetitionEntrySite {
  return { kind: ENTRY_SITE_KIND_BY_CODE.get(code) ?? "other" };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
