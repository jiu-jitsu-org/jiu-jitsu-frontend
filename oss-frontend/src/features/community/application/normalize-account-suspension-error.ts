/**
 * BFF가 업스트림 오류 본문을 화면에 넘기기 전에 정지 거절(403 U0017)의 끝나는 때를 한국 시각 ISO로 고친다.
 *
 * `app/`은 application을 통해서만 feature를 쓴다(AGENTS.md) — 업스트림 응답 모양을 아는 정규화는
 * infrastructure에 두고, route는 이 진입점으로 부른다.
 */
export { normalizeAccountSuspensionBody } from "@/features/community/infrastructure/account-suspension-dto";
