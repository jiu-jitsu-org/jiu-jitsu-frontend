"use client";

import { useCallback } from "react";

import {
  REPORT_DETAIL_MAX_LENGTH,
  REPORT_REASONS,
  type ReportTargetType,
} from "@/features/community/domain/report";
import { readAccountSuspension } from "@/features/community/domain/account-suspension";
import { showAccountSuspended } from "@/features/community/presentation/account-suspension-notice";
import { useIsDemoMode } from "@/features/community/presentation/community-demo-context";
import {
  type BlockTarget,
  useBlockMember,
} from "@/features/community/presentation/use-block-member";
import { useNativeDialog } from "@/features/community/presentation/use-native-dialog";
import {
  trackReportSubmit,
  type ContentMenuFrom,
} from "@/features/community/presentation/reaction-analytics";
import { ApiErrorCode } from "@/shared/lib/http/api-error";
import { bffFetch, isLoginRequiredResponse } from "@/shared/lib/http/bff-fetch";
import { requestNativeLogin } from "@/shared/lib/native-bridge";
import { useToast } from "@/shared/ui";

/** 신고 완료 토스트의 차단 버튼 문구(#550). 상세 → 목록 토스트도 같은 문구를 쓴다. */
export const BLOCK_ACTION_LABEL = "차단";

export type ReportOptions = {
  /**
   * 신고가 처리로 확정됐을 때(신규 접수·중복 신고 공통) 호출된다. 인자는 노출할 문구와, 차단할 작성자(알 때).
   * 넘기지 않으면 훅이 현재 화면에 그대로 토스트를 띄운다.
   */
  onReported?: (message: string, blockTarget?: BlockTarget) => void;
  /** 신고한 글 · 댓글의 작성자 — 있으면 완료 토스트에 [차단]을 붙인다(#550). id가 0(모름)이면 붙이지 않는다. */
  blockTarget?: BlockTarget;
  /** 완료 토스트의 [차단]으로 차단됐을 때 — 이 화면의 목록을 다시 읽는다. */
  onBlocked?: () => void;
};

/**
 * 신고 플로우 — 사유 시트 → POST /reports → 완료 토스트에 [차단](#550).
 *
 * 확인 알럿은 두지 않는다 — 시트의 [신고하기]가 이미 확인이다(확인을 자주 띄우면 읽지 않고 누르게 된다, #550).
 * 남의 글 · 댓글이면 완료 토스트에 [차단]을 붙여, 불쾌한 글을 본 그 자리에서 작성자를 막을 수 있게 한다
 * (useBlockMember — 댓글 ⋮ 차단과 같은 확인 · 결과 확인).
 *
 * 피드 카드 ⋮와 상세 앱바 ⋮가 같은 흐름을 쓰므로 훅으로 모은다(문구가 갈리면 같은 글인데
 * 진입 지점에 따라 다른 경험이 된다).
 *
 * 알럿·시트 표면은 useNativeDialog가 "네이티브 우선, 없으면 웹"으로 처리한다 — 앱에서는 GNB·하단
 * 탭바까지 덮는 딤이 필요해 네이티브가 그려야 한다. 계약: docs/native-dialog-bridge.md
 *
 * 성공 토스트를 훅이 직접 띄우지 않고 `onReported`로 넘길 수 있게 둔 이유: 상세처럼 신고 직후
 * 화면이 닫히는 진입점에서는 이 화면에 띄운 토스트가 웹뷰와 함께 사라져 사용자가 못 본다.
 * 문구는 훅이 계속 소유하고(진입점마다 갈리면 안 됨), "어디에 띄울지"만 호출부가 정한다.
 *
 * @returns report(신고 처리 여부를 반환) + 웹 폴백 UI(`dialog`, 트리에 렌더 필요)
 */
export function useReportFlow() {
  const toast = useToast();
  const demo = useIsDemoMode();
  const { selectSheet, dialog: sheetDialog } = useNativeDialog();
  const { block, dialog: blockDialog } = useBlockMember();

  /**
   * 성공 문구를 호출부에 넘기거나(화면이 닫히는 진입점), 없으면 여기서 띄운다.
   * 차단할 작성자를 알면(blockTarget, id가 0이 아님) 이 화면 토스트에 [차단]을 붙인다 — 넘기는 경우엔 호출부가
   * 다음 화면 토스트에 붙인다(onReported의 둘째 인자).
   */
  const notifyReported = useCallback(
    (message: string, from: ContentMenuFrom, options?: ReportOptions) => {
      const target =
        options?.blockTarget && options.blockTarget.userId > 0
          ? options.blockTarget
          : undefined;
      if (options?.onReported) {
        options.onReported(message, target);
        return;
      }
      if (!target) {
        toast.show(message, { tone: "success" });
        return;
      }
      toast.show(message, {
        tone: "success",
        action: {
          label: BLOCK_ACTION_LABEL,
          onAction: () => {
            void block(target, from).then((blocked) => {
              if (blocked) options?.onBlocked?.();
            });
          },
        },
      });
    },
    [block, toast],
  );

  const report = useCallback(
    async (
      target: {
        reportType: ReportTargetType;
        targetId: number;
        /** 신고를 누른 메뉴(GA `report_submit`, #580). 완료 토스트 [차단]의 from도 같다. */
        from: ContentMenuFrom;
      },
      options?: ReportOptions,
    ): Promise<boolean> => {
      const isPost = target.reportType === "BOARD";
      const noun = isPost ? "게시글" : "댓글";

      const outcome = await selectSheet({
        title: "어떤 문제인가요?",
        message: "신고는 익명으로 처리되며, 검토 후 조치돼요.",
        options: REPORT_REASONS,
        customTextPlaceholder: "신고할 내용을 입력해 주세요.",
        customTextMaxLength: REPORT_DETAIL_MAX_LENGTH,
        submitText: "신고하기",
      });
      if (!outcome.submitted || !outcome.value) return false;

      // 예시(데모)에선 네트워크 없이 안내만(실제 신고 없음).
      if (demo) {
        notifyReported(`${noun}을 신고했어요`, target.from, options);
        return true;
      }

      // customText는 "기타"를 골라 입력했을 때만 채워진다 — 비어 있으면 detail을 싣지 않는다.
      const detail = outcome.customText?.trim();
      const response = await bffFetch("/api/community/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportType: target.reportType,
          targetId: target.targetId,
          reason: outcome.value,
          ...(detail ? { detail } : {}),
        }),
        // 망이 끊겨 요청이 던지면 실패 안내로 보낸다(차단과 같이).
      }).catch(() => null);

      if (!response) {
        toast.show(`${noun}을 신고하지 못했어요`, { tone: "error" });
        return false;
      }

      if (!response.ok) {
        if (await isLoginRequiredResponse(response)) {
          requestNativeLogin("report");
        }
        // 동일 대상 중복 신고는 서버가 막는다(400 + U0008, BFF가 업스트림 봉투를 details로 전달).
        // 이미 신고한 상태이므로 호출부는 성공과 동일하게 후처리(목록에서 감추기)한다 — 계속 보이는
        // 편이 더 어색하다. 응답 본문은 한 번만 읽을 수 있어 거절 본문을 한 번 꺼내 두고 갈래를 나눈다.
        const reject = await readRejectDetails(response);
        if (response.status === 400 && reject?.code === ApiErrorCode.ALREADY_REPORTED) {
          trackReportSubmit(target.reportType, outcome.value, target.from);
          notifyReported(`이미 신고한 ${noun}이에요`, target.from, options);
          return true;
        }
        // 정지된 계정(403 U0017)은 다시 해도 막힌다 — 일반 실패 대신 언제까지 막혔는지 알린다.
        const suspension = readAccountSuspension(reject);
        if (suspension) {
          showAccountSuspended(toast, suspension, "report");
          return false;
        }
        // 짧은 시간에 너무 많이 신고함(429 R0020) — 잠시 뒤 다시 하면 된다고 알린다.
        if (reject?.code === ApiErrorCode.RATE_LIMIT_EXCEEDED) {
          toast.show(`${noun}을 신고하지 못했어요. 잠시 후 다시 시도해 주세요`, {
            tone: "error",
            error: {
              status: response.status,
              code: ApiErrorCode.RATE_LIMIT_EXCEEDED,
            },
          });
          return false;
        }
        toast.show(`${noun}을 신고하지 못했어요`, {
          tone: "error",
          error: { status: response.status },
        });
        return false;
      }

      trackReportSubmit(target.reportType, outcome.value, target.from);
      notifyReported(`${noun}을 신고했어요`, target.from, options);
      return true;
    },
    [demo, notifyReported, selectSheet, toast],
  );

  return {
    report,
    dialog: (
      <>
        {sheetDialog}
        {blockDialog}
      </>
    ),
  };
}

/**
 * 400 · 403 · 429 거절의 업스트림 본문(BFF의 details) — 상태코드만으론 일반 400 · 403과 구분되지 않는다. 본문은 한 번만 읽힌다.
 * 400: 중복 신고 `U0008`. 403: 정지된 계정 `U0017`(backend#342). 429: 요청 횟수 초과 `R0020`.
 */
async function readRejectDetails(
  response: Response,
): Promise<{ code?: unknown } | undefined> {
  if (![400, 403, 429].includes(response.status)) return undefined;
  const json = (await response.json().catch(() => null)) as {
    details?: { code?: unknown };
  } | null;
  return json?.details ?? undefined;
}
