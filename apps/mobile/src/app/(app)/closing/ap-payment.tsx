import { ApSettlementCandidateScreen } from '@/components/ApSettlementCandidateScreen';

export default function ApPaymentScreen() {
  return (
    <ApSettlementCandidateScreen
      rail="ap"
      screenTitle="미지급금 지급 확인"
      settlementKind="AP_PAYMENT"
      showBalance
      hint="세금계산서로 잡힌 미지급금을 통장 출금과 맞춥니다. 비용이 아니라 상계만 합니다."
      emptyMessage="이번 달에 확인할 미지급금 지급 건이 없습니다."
      confirmAlertTitle="미지급금 지급 맞아요?"
      successMessage="통장 출금이 미지급금 상계로 반영되었습니다."
    />
  );
}
