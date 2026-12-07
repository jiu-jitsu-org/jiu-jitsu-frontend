import {
  InboundMessageType,
  OutboundMessageType,
  type CompetitionAlertsEnabledPayload,
  type ConfirmDialogPayload,
  type ContentAlertsEnabledPayload,
  type ConfirmDialogResult,
  type ConfirmDialogResultPayload,
  type InboundMessage,
  type PickedPhoto,
  type PickPhotosPayload,
  type SelectSheetPayload,
  type SelectSheetResultPayload,
} from "./messages";
import {
  isNativeBridgeAvailable,
  notifyCompetitionAlertsEnabled,
  postToNative,
  registerWebBridge,
  supportsNativeMessage,
} from "./native-bridge";

/**
 * 네이티브 알럿·선택 시트·사진 선택 코디네이터.
 *
 * WHY: 웹뷰는 자기 프레임 밖(GNB·하단 탭바)을 그릴 수 없어 풀스크린 딤이 필요한 표면은
 * 네이티브가 소유해야 한다. 웹은 "이 문구로 물어봐 달라"고 요청하고 결과만 받아 정책(API 호출)을 잇는다.
 * 사진 선택 화면(#264)도 같은 요청↔응답 모양이라 여기서 함께 짝짓는다. 관심 대회 알림의 기기 알림 확인(#541)도 같다.
 *
 * 기존 브릿지 메시지는 전부 단방향이라 요청↔응답을 짝지을 수단이 없었다. 알럿은 "확인이 눌렸는지"를
 * 받아야 하므로 요청마다 requestId를 발급하고, 응답이 오면 해당 대기자만 깨운다.
 * (세션 갱신 코디네이터 refreshSessionViaBridge와 같은 구조 + 다중 요청 대응)
 */

/**
 * 무응답 대기 상한.
 *
 * 사용자가 알럿을 띄워두고 고민하는 시간을 잘라내면 안 되므로 UX 타임아웃이 아니라
 * "새 메시지를 모르는 구버전 앱에서 대기자가 영원히 남는" 누수를 막는 안전망이다.
 * 그래서 사람이 판단하기에 충분히 긴 값으로 둔다.
 */
const DIALOG_RESULT_TIMEOUT_MS = 5 * 60_000;

/**
 * 사진 고르기 대기 상한 — 앨범에서 고르는 데 5분을 넘기는 일이 있어(끝나면 고른 사진이 조용히 버려졌다) 크게 둔다.
 * 앱은 취소도 결과로 보내고, 모르는 앱은 호출부가 먼저 가르므로 대기자가 남을 걱정은 적다.
 */
const PHOTO_PICK_TIMEOUT_MS = 60 * 60_000;

type PendingRequest = {
  resolve: (message: InboundMessage) => void;
  timeoutId: ReturnType<typeof setTimeout>;
};

const pending = new Map<string, PendingRequest>();

let requestSeq = 0;
let unregister: (() => void) | null = null;

/** 요청 식별자. 웹뷰 인스턴스 안에서만 유일하면 되므로 단순 증가값으로 충분하다. */
function nextRequestId(prefix: string): string {
  requestSeq += 1;
  return `${prefix}-${requestSeq}`;
}

/** 인바운드 수신 등록은 첫 요청 때 한 번만(대기자가 없을 땐 굳이 붙잡지 않는다). */
function ensureListener(): void {
  if (unregister) return;

  unregister = registerWebBridge((message) => {
    if (
      message.type !== InboundMessageType.CONFIRM_DIALOG_RESULT &&
      message.type !== InboundMessageType.SELECT_SHEET_RESULT &&
      message.type !== InboundMessageType.PHOTOS_PICKED &&
      message.type !== InboundMessageType.COMPETITION_ALERTS_RESULT &&
      message.type !== InboundMessageType.CONTENT_ALERTS_RESULT
    ) {
      return;
    }

    const requestId = message.payload?.requestId;
    if (!requestId) return;

    const waiter = pending.get(requestId);
    // 모르는 requestId는 조용히 무시한다 — 중복 회신·타임아웃 이후 뒤늦은 응답 방어.
    if (!waiter) return;

    pending.delete(requestId);
    clearTimeout(waiter.timeoutId);
    waiter.resolve(message);
  });
}

/** 대기자가 모두 정리되면 수신구도 놓아준다(전역 리스너 누수 방지). */
function releaseListenerIfIdle(): void {
  if (pending.size > 0 || !unregister) return;
  unregister();
  unregister = null;
}

/**
 * 요청 1건을 보내고 결과 메시지를 기다린다.
 *
 * 네이티브가 없으면(웹 단독/SSR) 위임 대상이 없으므로 즉시 거절해 호출부가 웹 폴백으로 넘어가게 한다.
 */
function requestFromNative<R>(
  outboundType: string,
  payload: { requestId: string },
  parse: (message: InboundMessage) => R,
  timeoutValue: R,
  timeoutMs = DIALOG_RESULT_TIMEOUT_MS,
): Promise<R> {
  if (!isNativeBridgeAvailable()) {
    return Promise.reject(new Error("native bridge unavailable"));
  }

  ensureListener();

  return new Promise<R>((resolve) => {
    const settle = (value: R) => {
      pending.delete(payload.requestId);
      releaseListenerIfIdle();
      resolve(value);
    };

    const timeoutId = setTimeout(
      () => settle(timeoutValue),
      timeoutMs,
    );

    pending.set(payload.requestId, {
      resolve: (message) => settle(parse(message)),
      timeoutId,
    });

    postToNative({ type: outboundType, payload });
  });
}

/**
 * 네이티브 확인 알럿을 띄우고 결과를 기다린다.
 *
 * @throws 네이티브 브릿지가 없으면 거절 — 호출부가 웹 알럿으로 폴백한다.
 */
export function requestNativeConfirm(
  options: Omit<ConfirmDialogPayload, "requestId">,
): Promise<ConfirmDialogResult> {
  const payload: ConfirmDialogPayload = {
    ...options,
    requestId: nextRequestId("confirm"),
  };

  return requestFromNative<ConfirmDialogResult>(
    OutboundMessageType.SHOW_CONFIRM_DIALOG,
    payload,
    (message) =>
      message.type === InboundMessageType.CONFIRM_DIALOG_RESULT
        ? message.payload.result
        : "dismiss",
    // 무응답은 "확인하지 않음"으로 본다 — 파괴적 동작이 사용자 확인 없이 진행되면 안 된다.
    "cancel",
  );
}

/** 선택 시트 결과. 제출이면 사유 코드(+직접 입력)가 함께 온다. */
export type NativeSelectSheetOutcome =
  | { submitted: false }
  | { submitted: true; value?: string; customText?: string };

/**
 * 네이티브 선택 바텀시트를 띄우고 결과를 기다린다.
 *
 * @throws 네이티브 브릿지가 없으면 거절 — 호출부가 웹 시트로 폴백한다.
 */
export function requestNativeSelectSheet(
  options: Omit<SelectSheetPayload, "requestId">,
): Promise<NativeSelectSheetOutcome> {
  const payload: SelectSheetPayload = {
    ...options,
    requestId: nextRequestId("sheet"),
  };

  return requestFromNative<NativeSelectSheetOutcome>(
    OutboundMessageType.SHOW_SELECT_SHEET,
    payload,
    (message) => {
      if (message.type !== InboundMessageType.SELECT_SHEET_RESULT) {
        return { submitted: false };
      }
      const result = message.payload as SelectSheetResultPayload;
      return result.result === "submit"
        ? {
            submitted: true,
            value: result.value,
            customText: result.customText,
          }
        : { submitted: false };
    },
    { submitted: false },
  );
}

/** base64 사진 1장을 File로 되살린다. 이미지가 아니거나 디코딩에 실패한 장은 null(나머지 장은 살린다). */
function toFile(photo: PickedPhoto): File | null {
  if (
    typeof photo?.data !== "string" ||
    typeof photo.mimeType !== "string" ||
    !photo.mimeType.startsWith("image/")
  ) {
    console.error("[native-bridge] ignored invalid picked photo", photo?.name);
    return null;
  }
  try {
    const binary = atob(photo.data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new File([bytes], photo.name || "photo.jpg", {
      type: photo.mimeType,
    });
  } catch (error) {
    console.error("[native-bridge] failed to decode picked photo", photo.name, error);
    return null;
  }
}

/** 네이티브 사진 선택 결과. failedCount는 골랐지만 받지 못한 장수(앱 변환 실패 + 웹 디코딩 실패). */
export type NativePhotosResult = {
  files: File[];
  failedCount: number;
};

/**
 * 네이티브 사진 선택 화면을 열고 고른 사진을 File로 받는다(#264). 취소·무응답이면 files가 빈 배열.
 *
 * 앱이 이 메시지를 아는지는 호출부가 `supportsNativeMessage(PICK_PHOTOS)`로 먼저 가른다 —
 * 모르는 앱이면 응답이 오지 않아 무응답 상한까지 기다리게 된다.
 *
 * @throws 네이티브 브릿지가 없으면 거절.
 */
export function requestNativePhotos(
  limit: number,
): Promise<NativePhotosResult> {
  const payload: PickPhotosPayload = {
    requestId: nextRequestId("photos"),
    limit,
  };

  return requestFromNative<NativePhotosResult>(
    OutboundMessageType.PICK_PHOTOS,
    payload,
    // files가 배열이 아니어도 던지지 않는다 — 여기서 던지면 대기자가 settle되지 않아 요청이 영영 끝나지 않는다.
    (message) => {
      const picked =
        message.type === InboundMessageType.PHOTOS_PICKED
          ? message.payload
          : undefined;
      const photos = Array.isArray(picked?.files) ? picked.files : [];
      const files = photos.flatMap((photo) => toFile(photo) ?? []);
      // 앱이 못 보낸 장 + 웹이 되살리지 못한 장. 구버전 앱은 failedCount가 없어 0.
      // 고를 수 있던 장수(limit)를 넘을 수 없으니 그 안으로 자른다 — 잘못된 큰 값이 문구에 그대로 찍히지 않게.
      const nativeFailed = picked?.failedCount;
      const failedCount = Math.min(
        (typeof nativeFailed === "number" &&
        Number.isSafeInteger(nativeFailed) &&
        nativeFailed > 0
          ? nativeFailed
          : 0) +
          (photos.length - files.length),
        limit,
      );
      return { files, failedCount };
    },
    { files: [], failedCount: 0 },
    PHOTO_PICK_TIMEOUT_MS,
  );
}

/** 결과 payload 타입을 좁혀 쓰기 위한 재노출(호출부 편의). */
export type { ConfirmDialogResultPayload };

/**
 * 알림을 켠 뒤 앱이 본 기기 알림 상태(#541 · #633).
 * - `on` · `off`: 앱이 답했다(권한 미정이었으면 권한 창의 답까지 본 뒤)
 * - `unsupported`: 답을 줄 앱이 아니다(브라우저 · capability가 없는 옛 앱) — 지금처럼 바로 성공을 알린다
 * - `no-answer`: 답을 줄 앱인데 안전망 시간 안에 답이 없었다 — 기기 상태를 모르니 약속하지 않는다
 */
export type DeviceAlertsCheck = "on" | "off" | "unsupported" | "no-answer";

/**
 * 알림 켬 메시지를 보내고 기기 알림 확인 답을 기다린다(대회 · 글 공통). 권한 창이 떠 있는 동안 기다려야 해서
 * 짧게 자르지 않는다(5분 안전망은 알럿과 같다). 형식이 어긋난 답은 답이 없던 것과 같이 본다.
 */
async function requestDeviceAlertsCheck(
  outboundType: string,
  resultType: InboundMessageType,
  payload: { requestId: string },
): Promise<DeviceAlertsCheck> {
  try {
    return await requestFromNative<DeviceAlertsCheck>(
      outboundType,
      payload,
      (message) => {
        if (message.type !== resultType || !("payload" in message)) {
          return "no-answer";
        }
        const deviceEnabled = (message.payload as { deviceEnabled?: unknown })
          ?.deviceEnabled;
        if (typeof deviceEnabled !== "boolean") return "no-answer";
        return deviceEnabled ? "on" : "off";
      },
      "no-answer",
    );
  } catch {
    // 브릿지가 없어졌다(supportsNativeMessage가 이미 걸렀으니 거의 없다) — 알릴 앱이 없다.
    return "unsupported";
  }
}

/**
 * 관심 대회 알림을 켰다고 앱에 알리고, 앱이 지원하면 기기 알림 확인 결과를 기다린다(#541).
 *
 * 앱이 capability로 `COMPETITION_ALERTS_ENABLED`를 알리면 requestId를 실어 `COMPETITION_ALERTS_RESULT`를 기다린다.
 * capability가 없으면 지금처럼 requestId 없이 알리기만 한다(브라우저면 보내지도 않는다).
 * notifyLegacy가 false면 그때 보내지 않는다 — 옛 앱은 받을 때마다 꺼짐 알럿을 띄워서, 자주 누르는 동작(관심 등록)에는
 * 답을 주는 앱에만 보낸다.
 */
export async function checkCompetitionAlertsEnabled(
  payload: Omit<CompetitionAlertsEnabledPayload, "requestId">,
  { notifyLegacy = true }: { notifyLegacy?: boolean } = {},
): Promise<DeviceAlertsCheck> {
  if (!supportsNativeMessage(OutboundMessageType.COMPETITION_ALERTS_ENABLED)) {
    if (notifyLegacy) notifyCompetitionAlertsEnabled(payload);
    return "unsupported";
  }
  return requestDeviceAlertsCheck(
    OutboundMessageType.COMPETITION_ALERTS_ENABLED,
    InboundMessageType.COMPETITION_ALERTS_RESULT,
    { ...payload, requestId: nextRequestId("competition-alerts") },
  );
}

/**
 * 글 · 밸런스 게임 알림 종을 켰다고 앱에 알리고 기기 알림 확인 결과를 기다린다(#633 · jiu-jitsu-ios#466).
 * 앱이 capability로 `CONTENT_ALERTS_ENABLED`를 알릴 때만 보낸다 — 없으면 보내지 않고 `unsupported`(지금처럼 바로 토스트).
 */
export async function checkContentAlertsEnabled(
  payload: Omit<ContentAlertsEnabledPayload, "requestId">,
): Promise<DeviceAlertsCheck> {
  if (!supportsNativeMessage(OutboundMessageType.CONTENT_ALERTS_ENABLED)) {
    return "unsupported";
  }
  return requestDeviceAlertsCheck(
    OutboundMessageType.CONTENT_ALERTS_ENABLED,
    InboundMessageType.CONTENT_ALERTS_RESULT,
    { ...payload, requestId: nextRequestId("content-alerts") },
  );
}
