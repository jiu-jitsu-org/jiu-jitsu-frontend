import type { BalanceGameRepository } from "@/features/community/domain/balance-game-repository";

/**
 * 끝난 판 결과를 본 것으로 남긴다(#685). 서버는 결과를 안 본 투표자에게만 결과 알림을 보내고(jiu-jitsu-backend#291),
 * 남기면 그 판의 결과 알림도 읽음 처리한다.
 */
export class RecordBalanceGameResultViewUseCase {
  constructor(private readonly balanceGameRepository: BalanceGameRepository) {}

  execute(contentId: number): Promise<void> {
    return this.balanceGameRepository.recordResultView(contentId);
  }
}
