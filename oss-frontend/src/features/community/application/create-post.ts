import type {
  CreatePostInput,
  CreatedPost,
} from "@/features/community/domain/post";
import type { CommunityWriteRepository } from "@/features/community/domain/post-repository";

/**
 * 게시글을 생성한다(④).
 *
 * 빈 제목 방어는 진입부(BFF route)에서 1차로 하되, use case 단독 재사용에 대비해
 * 여기서도 trim 후 빈 제목과 잘못된 categoryId를 막는다. imageFileIdList는 비어 있어도 된다(이미지 없는 글).
 * idempotencyKey는 같은 글을 다시 보내도 한 번만 만들게 하는 키다(#321) — 만드는 쪽은 사용자가 올리기를 누른 화면이다.
 * 본문은 선택이다(#589) — 비면 ""를 보내고 서버가 ""로 저장한다(backend#264).
 */
export class CreatePostUseCase {
  constructor(private readonly writeRepository: CommunityWriteRepository) {}

  async execute(
    input: CreatePostInput,
    idempotencyKey?: string,
  ): Promise<CreatedPost> {
    const title = input.title.trim();
    const body = input.body.trim();
    if (!title) {
      throw new Error("제목을 입력해 주세요.");
    }
    if (!Number.isInteger(input.categoryId) || input.categoryId <= 0) {
      throw new Error("유효한 카테고리가 필요합니다.");
    }

    return this.writeRepository.createPost(
      {
        categoryId: input.categoryId,
        title,
        body,
        imageFileIdList: input.imageFileIdList,
        tags: input.tags,
        // 생략된 값(대회 화면이 꺼진 배포)은 요청에 싣지 않는다.
        ...(input.competitionId !== undefined
          ? { competitionId: input.competitionId }
          : {}),
      },
      idempotencyKey,
    );
  }
}
