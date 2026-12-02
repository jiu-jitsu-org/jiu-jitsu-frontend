"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";

import { refreshRouteAction } from "@/features/community/presentation/actions/refresh-route-action";

/** 연결 확인 요청을 기다리는 상한 — 이보다 늦으면 닿지 않는 것으로 본다. */
const REACH_TIMEOUT_MS = 5_000;

/**
 * 서버에 닿는지 먼저 확인하고 라우트의 서버 렌더를 다시 돌린다 — 오류 화면의 다시 시도용.
 *
 * 브라우저는 연결돼 있다고 알리는데(navigator.onLine) 실제로는 닿지 않을 때 router.refresh를 부르면, Next가
 * 화면 조회 실패를 문서 이동으로 넘겨 브라우저 오류 화면이 뜬다. 그래서
 * - 같은 출처의 가벼운 요청(/api/health)이 시간 안에 오지 않으면 다시 렌더하지 않는다.
 * - 닿으면 useRouteRefresh로 다시 렌더한다(Server Action이 서버에서 막히면 router.refresh로 넘긴다).
 * 닿지 않았거나 다시 렌더 요청이 망에서 끊기면 `unreachable`로 알려, 오류 화면을 그대로 두고 연결 문구를 보이게 한다.
 */
export function useCheckedRefresh(): {
  refresh: () => void;
  /** 확인 중이거나 다시 렌더하는 중 — 연타를 막는다. */
  pending: boolean;
  /** 마지막 다시 시도에서 서버에 닿지 못했다. */
  unreachable: boolean;
} {
  const [pending, startTransition] = useTransition();
  const [unreachable, setUnreachable] = useState(false);
  const refreshRoute = useRouteRefresh();

  const refresh = () => {
    startTransition(async () => {
      const reached = (await canReachServer()) && (await refreshRoute());
      startTransition(() => setUnreachable(!reached));
    });
  };

  return { refresh, pending, unreachable };
}

/**
 * 지금 화면의 서버 렌더를 다시 돌린다 — router.refresh 대신 Server Action(refreshRouteAction)으로 돌려,
 * 그 사이 끊겨도 문서 이동 없이 요청만 실패한다. 다시 렌더를 맡겼으면 true, 망에서 끊겼으면 false.
 *
 * 서버가 응답했는데 액션이 실패하면(배포 뒤 옛 화면의 액션 id를 서버가 모를 때 — UnrecognizedActionError —
 * 나 액션 요청만 막힐 때) 몇 번을 다시 해도 같아서 router.refresh로 넘긴다. 서버에 닿는 것은 확인됐으니
 * 새 화면을 받아 오고, 배포가 바뀌었으면 Next가 문서를 새로 불러와 스스로 복구된다.
 * 망 단계에서 끊긴 것(fetch의 TypeError)만 닿지 않은 것으로 본다.
 *
 * 화면에서 빠진 뒤(언마운트)에는 부르지 않는다 — 액션은 끝날 때 그때 보이는 다른 화면을 다시 렌더한다.
 */
export function useRouteRefresh(): () => Promise<boolean> {
  const router = useRouter();
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  return useCallback(async () => {
    if (!mountedRef.current) return false;
    try {
      await refreshRouteAction();
      return true;
    } catch (error) {
      if (error instanceof TypeError) return false;
      if (mountedRef.current) router.refresh();
      return true;
    }
  }, [router]);
}

async function canReachServer(): Promise<boolean> {
  try {
    const response = await fetch("/api/health", {
      cache: "no-store",
      signal: AbortSignal.timeout(REACH_TIMEOUT_MS),
    });
    return response.ok;
  } catch {
    return false;
  }
}
