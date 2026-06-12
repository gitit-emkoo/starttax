import { ApSettlementCandidateScreen } from '@/components/ApSettlementCandidateScreen';

export default function ApPrepaidScreen() {
  return (
    <ApSettlementCandidateScreen
      rail="ap"
      screenTitle="선지급 확인"
      settlementKind="PREPAID"
      hint="미지급금보다 먼저 나간 금액이에요. 선지급으로 잡고, 나중에 세금계산서와 맞출 수 있습니다."
      emptyMessage="이번 달에 확인할 선지급 건이 없습니다."
      confirmAlertTitle="선지급 맞아요?"
      successMessage="통장 출금이 선급금으로 반영되었습니다."
    />
  );
}
