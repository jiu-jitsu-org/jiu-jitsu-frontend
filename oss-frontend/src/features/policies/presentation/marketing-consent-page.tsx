import {
  Lead,
  PolicyDocument,
  PolicyTable,
  Section,
  UnorderedList,
} from "./policy-document";
import { CURRENT_POLICY_VERSION } from "../domain/policy-versions";

/**
 * OSS 마케팅 정보 알림 수신 동의(법률상 광고성 정보 수신 동의) v1.0.0.
 *
 * 본문은 확정 문서를 글자 그대로 옮긴 정적 텍스트다. 문서를 고치면 본문과
 * `CURRENT_POLICY_VERSION`을 함께 바꾼다. 부품은 `./policy-document`를 같이 쓴다.
 */
export function MarketingConsentPage() {
  return (
    <PolicyDocument title="마케팅 정보 알림 수신 동의" version={CURRENT_POLICY_VERSION}>
      <Lead>법률상 이름: 광고성 정보 수신 동의 (정보통신망법 제50조)</Lead>
      <Lead>OSS(운영자: 박현선)가 앱 푸시로 보내는 소식을 받을지 정하는 동의예요. 동의하지 않아도 OSS의 모든 기능을 똑같이 쓸 수 있어요.</Lead>

      <Section title="1. 어떤 소식을 보내나요?">
        <UnorderedList>
          <li>이번 주 인기 글 등 커뮤니티 소식</li>
          <li>관심 대회로 등록하지 않은 대회의 일정 추천 (접수 마감이 가까운 대회처럼 모든 회원에게 같은 기준으로 골라요)</li>
          <li>새 기능, 이벤트 안내</li>
        </UnorderedList>
        <p>동의와 상관없이 보내는 알림도 있어요. 내 글에 달린 댓글과 좋아요, 관심 등록한 대회의 마감 알림, 내가 투표한 밸런스 게임 결과, 점검과 약관 변경 같은 공지는 동의하지 않아도 보내요. 이 알림들도 앱 설정에서 종류별로 끌 수 있어요(계정·보안 안내는 제외).</p>
      </Section>

      <Section title="2. 어떻게 보내나요?">
        <UnorderedList>
          <li>받는 방법: 앱 푸시와 앱 안 알림함</li>
          <li>알림 제목 앞에 &quot;(광고)&quot;를 붙여요.</li>
          <li>밤 9시부터 다음 날 아침 8시까지는 보내지 않아요.</li>
          <li>알림마다 수신 거부 방법(앱 설정에서 끄기)을 함께 알려 드려요.</li>
        </UnorderedList>
        <p>이메일, 문자 등 다른 방법으로 보내게 되면 미리 다시 동의를 받아요.</p>
      </Section>

      <Section title="3. 어떤 정보를 쓰나요?">
        <PolicyTable
          headers={["항목", "목적", "보유 기간"]}
          rows={[
            [
              "동의 여부, 동의·철회 일시",
              "동의한 회원에게만 보내기, 동의 기록",
              "탈퇴 신청 후 30일",
            ],
            [
              "푸시 알림 토큰, 회원 번호",
              "알림 보내기",
              "푸시 알림 토큰: 로그아웃하거나 탈퇴를 신청하면 바로 삭제. 회원 번호: 회원 정보와 같음 (개인정보 처리방침 제2조)",
            ],
          ]}
        />
        <p>회원의 프로필(띠, 소속 도장 등), 글, 활동 기록을 분석해 맞춤 광고를 보내지 않아요. 동의한 회원 모두에게 같은 내용을 보내요. 나중에 맞춤 추천을 하게 되면 미리 별도 동의를 받아요.</p>
      </Section>

      <Section title="4. 동의를 바꾸려면">
        <UnorderedList>
          <li>철회: 앱 설정에서 마케팅 정보 알림을 끄면 돼요.</li>
          <li>다시 동의: 같은 화면에서 다시 켜면 돼요.</li>
          <li>동의하거나 철회하면 바로 &quot;○년 ○월 ○일에 수신 동의(철회)했어요&quot;라고 알려 드려요.</li>
          <li>기기 설정에서 OSS 알림을 끄면 알림이 오지 않지만, 동의가 철회되는 것은 아니에요. 동의를 철회하려면 위 방법으로 해 주세요.</li>
          <li>탈퇴를 신청하면 광고성 알림도 더 이상 보내지 않아요.</li>
        </UnorderedList>
      </Section>

      <Section title="5. 2년마다 다시 확인해요">
        <p>동의한 날부터 2년마다 계속 받을지 알림으로 확인해요. 별다른 의사 표시가 없으면 동의가 유지돼요.</p>
      </Section>

      <Section title="부칙">
        <p>이 동의는 2026년 12월 20일부터 시행합니다.</p>
      </Section>
    </PolicyDocument>
  );
}
