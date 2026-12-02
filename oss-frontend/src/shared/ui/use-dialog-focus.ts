"use client";

import {
  useEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";

/**
 * 창(바텀시트 · 확인창 · 앱에서 계속 창)의 초점과 Esc — 열리면 안으로, 닫히면 누른 버튼으로 돌려준다.
 *
 * - 열릴 때(open)의 초점 자리를 기억한다. 창 안쪽은 한 프레임 뒤에 붙으므로(mounted) 그때 기억한 자리가 누른 버튼이다.
 * - 붙은 뒤 초점이 아직 창 밖이면 `initialFocus`가 고른 곳(제목 · 첫 버튼)으로 옮긴다. 안쪽 부품이 먼저 초점을 잡았으면(검색 칸 등) 그대로 둔다.
 * - 닫힐 때 초점이 창 안이나 빈 곳(body)에 있으면 기억한 자리로 돌려준다. 다른 창이 초점을 가져갔으면 건드리지 않는다.
 *   기억한 자리가 입력칸(isTextEntry)이면 돌려주지 않는다 — iOS에서 키보드가 다시 올라온다.
 * - 돌려주는 `onKeyDown`을 창 바깥 상자에 걸면 Esc로 닫힌다. 겹친 창은 안쪽이 먼저 처리하고 바깥은 넘긴다(preventDefault).
 */
export function useDialogFocus({
  open,
  mounted,
  containerRef,
  initialFocus,
  onEscape,
}: {
  open: boolean;
  mounted: boolean;
  containerRef: RefObject<HTMLElement | null>;
  initialFocus: () => HTMLElement | null | undefined;
  onEscape: () => void;
}): (event: ReactKeyboardEvent) => void {
  const returnFocusRef = useRef<HTMLElement | null>(null);
  // 고르는 함수는 렌더마다 새로 만들어지니 최신 것을 ref로 들고, 초점 효과는 열림 · 붙음에만 돈다.
  const initialFocusRef = useRef(initialFocus);
  useEffect(() => {
    initialFocusRef.current = initialFocus;
  });

  useEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active !== document.body &&
      !containerRef.current?.contains(active)
    ) {
      returnFocusRef.current = isTextEntry(active) ? null : active;
    }
    // 닫힐 때(open → false)는 창이 아직 붙어 있어(나가는 전환) 그때의 상자를 본다. 열릴 때는 아직 없을 수 있어 미리 잡지 않는다.
    const container = containerRef;
    // 기억한 자리는 비우지 않는다 — 개발 모드의 효과 두 번 돌리기에서 두 번째는 초점이 이미 창 안이라 다시 못 잡는다.
    // 다음에 열릴 때 창 밖 초점으로 덮어쓴다.
    return () => {
      const target = returnFocusRef.current;
      const now = document.activeElement;
      const lost =
        now === null ||
        now === document.body ||
        container.current?.contains(now);
      if (target?.isConnected && lost) target.focus({ preventScroll: true });
    };
  }, [open, containerRef]);

  useEffect(() => {
    if (!open || !mounted) return;
    if (containerRef.current?.contains(document.activeElement)) return;
    initialFocusRef.current()?.focus({ preventScroll: true });
  }, [open, mounted, containerRef]);

  return (event) => {
    if (event.key !== "Escape" || event.defaultPrevented || !open) return;
    // 한글 조합 중의 Esc는 조합을 끝내는 데 쓰인다(SearchField와 같은 규칙).
    if (event.nativeEvent.isComposing) return;
    event.preventDefault();
    onEscape();
  };
}

/** 글을 적는 자리(input · textarea · contenteditable)인지 — 초점을 돌려주면 iOS가 키보드를 다시 띄운다. */
export function isTextEntry(element: HTMLElement): boolean {
  return (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element.isContentEditable
  );
}
