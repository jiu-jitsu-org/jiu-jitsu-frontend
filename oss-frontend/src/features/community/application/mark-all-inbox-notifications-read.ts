import type { InboxNotificationRepository } from "@/features/community/domain/inbox-notification-repository";

/** 내 알림을 모두 읽음 처리한다 (#187). upToId를 주면 그 번호 이하만(backend#325). */
export class MarkAllInboxNotificationsReadUseCase {
  constructor(private readonly repository: InboxNotificationRepository) {}

  async execute(upToId?: number): Promise<void> {
    return this.repository.markAllRead(upToId);
  }
}
