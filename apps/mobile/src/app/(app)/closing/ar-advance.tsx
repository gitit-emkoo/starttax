import { ApSettlementCandidateScreen } from '@/components/ApSettlementCandidateScreen';

export default function ArAdvanceScreen() {
  return (
    <ApSettlementCandidateScreen
      rail="ar"
      screenTitle="선수금 확인"
      settlementKind="ADVANCE_RECEIVED"
      showBalance
      arBalanceKind="advance"
      balanceTitle="미리 받은 선수금"
      hint="매출채권보다 먼저 들어온 금액이에요. 선수금으로 잡고, 나중에 세금계산서와 맞출 수 있습니다."
      emptyMessage="이번 달에 확인할 선수금 건이 없습니다."
      confirmAlertTitle="선수금 맞아요?"
      successMessage="통장 입금이 선수금으로 반영되었습니다."
    />
  );
}
