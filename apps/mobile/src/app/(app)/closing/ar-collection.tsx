import { ApSettlementCandidateScreen } from '@/components/ApSettlementCandidateScreen';

export default function ArCollectionScreen() {
  return (
    <ApSettlementCandidateScreen
      rail="ar"
      screenTitle="매출대금 수금 확인"
      settlementKind="AR_COLLECTION"
      showBalance
      balanceTitle="아직 받을 매출채권"
      hint="매출 세금계산서로 잡힌 매출채권을 통장 입금과 맞춥니다. 매출이 아니라 상계만 합니다."
      emptyMessage="이번 달에 확인할 매출대금 수금 건이 없습니다."
      confirmAlertTitle="매출대금 수금 맞아요?"
      successMessage="통장 입금이 매출채권 회수로 반영되었습니다."
    />
  );
}
