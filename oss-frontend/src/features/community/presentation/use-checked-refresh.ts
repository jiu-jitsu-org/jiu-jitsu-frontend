"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";

import { refreshRouteAction } from "@/features/community/presentation/actions/refresh-route-action";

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
