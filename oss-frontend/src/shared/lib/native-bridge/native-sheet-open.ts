"use client";

import { useEffect, useRef } from "react";

import {
  InboundMessageType,
  OutboundMessageType,
  type SheetOpenPayload,
} from "./messages";
import { isLeaveGuardMounted } from "./native-leave-guard";
import {
  postToNative,
  registerWebBridge,
  supportsNativeMessage,
} from "./native-bridge";

/** 지금 화면에 떠 있는 웹 시트 수. 겹쳐 열린 시트가 하나라도 남아 있으면 앱 탭 바를 돌려놓지 않는다. */
let openSheetCount = 0;
/** 딤이 깔려 있는 시트 수. 내려가기 시작한 시트는 빠진다 — 겹쳐 열린 시트가 남아 있으면 앱 머리줄도 어두운 채다. */
let dimmedSheetCount = 0;
/** 앱에 마지막으로 알린 상태. 같은 상태를 두 번 보내지 않는다. */
let sent: SheetOpenPayload = { open: false, dimmed: false };

function sync(): void {
  const open = openSheetCount > 0;
  const next: SheetOpenPayload = { open, dimmed: open && dimmedSheetCount > 0 };
  if (next.open === sent.open && next.dimmed === sent.dimmed) return;
  if (!supportsNativeMessage(OutboundMessageType.SET_SHEET_OPEN)) return;
  sent = next;
  postToNative({ type: OutboundMessageType.SET_SHEET_OPEN, payload: next });
}

let syncQueued = false;

/**
 * 같은 순간의 변화를 모아 한 번만 알린다. 시트가 열린 채 화면이 사라지면 딤·열림 정리가 연달아 돌아
 * '딤만 걷힘'이 잠깐 끼어 나가던 것을, 마지막 상태 하나로 보낸다.
 */
function queueSync(): void {
  if (syncQueued) return;
  syncQueued = true;
  queueMicrotask(() => {
    syncQueued = false;
    sync();
  });
}

/**
 * 웹 시트가 떠 있는 동안 앱에 알린다(#465 · jiu-jitsu-ios#314).
 *
 * 앱은 떠 있는 탭 바가 가린 높이를 웹뷰에 알려 두므로(obscuredContentInsets) `fixed bottom-0` 시트가
 * 그 위에서 멈추고, 아래 띠를 WebKit이 시트 가장자리 색으로 채워 파란·회색 면이 생긴다.
 * 열려 있다고 알리면 앱은 탭 바를 숨기고 가린 높이를 0으로 돌려 시트가 화면 맨 아래까지 내려온다.
 *
 * `active`는 시트가 화면에 있는 동안(내려가는 중 포함) true여야 한다 — 내려가는 도중 탭 바가 돌아오면
 * 가린 높이가 다시 생겨 시트가 한 번 튀어 오른다. 이 신호를 모르는 앱·브라우저에서는 보내지 않는다.
 *
 * `dimmed`는 딤이 깔린 동안만 true다 — 닫기 시작할 때 바로 false로 알려야 앱 머리줄의 딤이 웹 딤과 함께 걷힌다.
 * 다 내려간 뒤(`active` false)에 걷으면 앱 쪽만 한 박자 늦게 밝아진다. `dimmed`를 모르는 앱은 `open`만 본다.
 */
export function useNativeSheetOpen(active: boolean, dimmed: boolean): void {
  // 열림·딤은 queueSync로 모아 한 메시지로 나간다.
  useEffect(() => {
    if (!dimmed) return;
    dimmedSheetCount += 1;
    queueSync();
    return () => {
      dimmedSheetCount -= 1;
      queueSync();
    };
  }, [dimmed]);

  useEffect(() => {
    if (!active) return;
    openSheetCount += 1;
    queueSync();
    return () => {
      openSheetCount -= 1;
      queueSync();
    };
  }, [active]);
}

/** 열려 있는(내려가는 중 제외) 시트의 닫기, 열린 순서대로. 맨 끝이 맨 위 시트다. */
const openSheetStack: Array<{ dismiss: () => void }> = [];
let unregisterBack: (() => void) | null = null;

function handleBackPressed(): void {
  // 글쓰기 · 수정 · 오류 화면은 이탈 가드가 같은 메시지로 한 단계 위(시트 닫기 포함)를 처리한다 — 한 번의 뒤로를 두 곳이 받지 않게.
  if (isLeaveGuardMounted()) return;
  // 닫기를 부른 시트는 바로 뺀다 — 다 그리기 전에 뒤로가 한 번 더 오면 같은 시트를 또 닫지 않고(관심 대회 알림은 '나중에'가
  // 서버에 두 번 남는다) 그 아래 시트를 닫는다. 시트의 onDismiss는 모두 바로 닫으므로 빼도 스택이 어긋나지 않는다.
  openSheetStack.pop()?.dismiss();
}

/**
 * 앱의 시스템 뒤로(`BACK_PRESSED`)로 맨 위 웹 시트 하나를 닫는다(#714 · jiu-jitsu-android#32).
 *
 * 안드로이드 앱은 첫 화면(홈 · 대회 탭)에서 `SET_SHEET_OPEN open:true`를 받은 동안 시스템 뒤로를 웹에 넘긴다 —
 * 시트는 브라우저 기록을 쌓지 않아 앱 혼자서는 닫을 수 없다. 받으면 X · 딤 탭과 같은 `onDismiss`를 부르고,
 * 다 내려가면 `useNativeSheetOpen`이 지금처럼 open:false를 알린다.
 *
 * - 맨 위 = 마지막에 열린 시트. `open`이 true인 동안만 쌓이므로 내려가는 중인 시트는 대상이 아니고, 남은 게 없으면 무시한다.
 * - 이탈 가드가 붙은 문서에서는 가드에 맡기고 아무것도 하지 않는다.
 * - iOS 앱 · 브라우저는 첫 화면에 이 메시지를 보내지 않아 변화가 없다.
 *
 * 리스너는 시트마다 걸지 않고, 열린 시트가 있는 동안 하나만 둔다 — 겹친 시트가 한 번에 같이 닫히지 않게.
 */
export function useNativeSheetBack(open: boolean, onDismiss: () => void): void {
  const onDismissRef = useRef(onDismiss);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  });

  useEffect(() => {
    if (!open) return;
    // X · 딤으로 닫히면 open false 렌더의 정리에서 빠진다. 뒤로로 닫혔으면 이미 빠져 있다.
    const entry = { dismiss: () => onDismissRef.current() };
    openSheetStack.push(entry);
    unregisterBack ??= registerWebBridge((message) => {
      if (message.type === InboundMessageType.BACK_PRESSED) handleBackPressed();
    });
    return () => {
      const index = openSheetStack.indexOf(entry);
      if (index >= 0) openSheetStack.splice(index, 1);
      if (openSheetStack.length === 0) {
        unregisterBack?.();
        unregisterBack = null;
      }
    };
  }, [open]);
}
