import { apiRequest } from '../client';

export interface CardSettlementCandidateItem {
  id: string;
  status: string;
  paymentDate: string;
  amount: number;
  merchantName: string;
  bankTransactionId: string;
}

export interface CardSettlementCandidatesData {
  monthKey: string;
  items: CardSettlementCandidateItem[];
}

export interface ConfirmCardSettlementData {
  paymentEvent: { id: string; status: string };
  journalEntryId: string | null;
  idempotent: boolean;
}

export interface PutAllocationsBody {
  lines: { year: number; month: number; amount: number }[];
}

export function getCardSettlementCandidates(
  year: number,
  month: number,
): Promise<CardSettlementCandidatesData> {
  return apiRequest<CardSettlementCandidatesData>(
    `/reconciliation/card-settlements/candidates?year=${year}&month=${month}`,
  );
}

export interface CardSettlementSuggestion {
  paymentEventId: string;
  totalAmount: number;
  confidence: 'HIGH' | 'LOW';
  userMessage: string;
  cardLines: Array<{
    paymentCardId: string;
    issuerName: string;
    amount: number;
    calendarMonths: Array<{ year: number; month: number; amount: number }>;
  }>;
  billingPeriodKey: string | null;
}

export function getCardSettlementSuggestion(
  paymentEventId: string,
): Promise<CardSettlementSuggestion> {
  return apiRequest<CardSettlementSuggestion>(
    `/reconciliation/card-settlements/${paymentEventId}/suggestion`,
  );
}

export function postConfirmCardSettlement(
  paymentEventId: string,
  options?: { acceptSuggestion?: boolean },
): Promise<ConfirmCardSettlementData> {
  return apiRequest<ConfirmCardSettlementData>(
    `/reconciliation/card-settlements/${paymentEventId}/confirm`,
    {
      method: 'POST',
      body: JSON.stringify({
        acceptSuggestion: options?.acceptSuggestion ?? false,
      }),
    },
  );
}

export function putCardSettlementAllocations(
  paymentEventId: string,
  body: PutAllocationsBody,
): Promise<{ paymentEventId: string; lines: PutAllocationsBody['lines'] }> {
  return apiRequest(`/reconciliation/card-settlements/${paymentEventId}/allocations`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

export interface CardPayableByCardRow {
  paymentCardId: string;
  issuerName: string;
  subAccountTitle: string;
  balance: number;
}

export interface CardPayableBalanceData {
  cardPayableBalance: number;
  byCard: CardPayableByCardRow[];
}

export function getCardPayableBalance(): Promise<CardPayableBalanceData> {
  return apiRequest<CardPayableBalanceData>('/reconciliation/card-payable/balance');
}

export interface ApPaymentCandidateItem {
  id: string;
  status: string;
  paymentDate: string;
  amount: number;
  merchantName: string;
  bankTransactionId: string;
  vendorId: string;
  vendorTradeName: string;
  settlementKind: 'AP_PAYMENT' | 'PREPAID';
  userMessage: string;
}

export interface ApPaymentCandidatesData {
  monthKey: string;
  items: ApPaymentCandidateItem[];
}

export interface ApPayableByVendorRow {
  vendorId: string;
  tradeName: string;
  businessNumber: string;
  subAccountTitle: string;
  balance: number;
}

export interface ApPayableBalanceData {
  apPayableBalance: number;
  byVendor: ApPayableByVendorRow[];
}

export function getApPaymentCandidates(
  year: number,
  month: number,
): Promise<ApPaymentCandidatesData> {
  return apiRequest<ApPaymentCandidatesData>(
    `/reconciliation/ap-payments/candidates?year=${year}&month=${month}`,
  );
}

export function postConfirmApPayment(
  apPaymentEventId: string,
): Promise<{ apPaymentEvent: { id: string; status: string }; journalEntryId: string | null; idempotent: boolean }> {
  return apiRequest(`/reconciliation/ap-payments/${apPaymentEventId}/confirm`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function getApPayableBalance(): Promise<ApPayableBalanceData> {
  return apiRequest<ApPayableBalanceData>('/reconciliation/ap-payable/balance');
}

export interface ArCollectionCandidateItem {
  id: string;
  status: string;
  paymentDate: string;
  amount: number;
  merchantName: string;
  bankTransactionId: string;
  vendorId: string;
  vendorTradeName: string;
  settlementKind: 'AR_COLLECTION' | 'ADVANCE_RECEIVED';
  userMessage: string;
}

export interface ArCollectionCandidatesData {
  monthKey: string;
  items: ArCollectionCandidateItem[];
}

export interface ArReceivableByVendorRow {
  vendorId: string;
  tradeName: string;
  businessNumber: string;
  subAccountTitle: string;
  balance: number;
}

export interface ArReceivableBalanceData {
  arReceivableBalance: number;
  byVendor: ArReceivableByVendorRow[];
}

export function getArCollectionCandidates(
  year: number,
  month: number,
): Promise<ArCollectionCandidatesData> {
  return apiRequest<ArCollectionCandidatesData>(
    `/reconciliation/ar-collections/candidates?year=${year}&month=${month}`,
  );
}

export function postConfirmArCollection(
  arCollectionEventId: string,
): Promise<{
  arCollectionEvent: { id: string; status: string };
  journalEntryId: string | null;
  idempotent: boolean;
}> {
  return apiRequest(`/reconciliation/ar-collections/${arCollectionEventId}/confirm`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function getArReceivableBalance(): Promise<ArReceivableBalanceData> {
  return apiRequest<ArReceivableBalanceData>('/reconciliation/ar-receivable/balance');
}

export interface ArAdvanceReceivedBalanceData {
  arAdvanceReceivedBalance: number;
  byVendor: ArReceivableByVendorRow[];
}

export function getArAdvanceReceivedBalance(): Promise<ArAdvanceReceivedBalanceData> {
  return apiRequest<ArAdvanceReceivedBalanceData>(
    '/reconciliation/ar-advance-received/balance',
  );
}

export interface MisclassifiedBankExpenseItem {
  transactionId: string;
  transactionDate: string;
  merchantName: string;
  amount: number;
  expenseAccountTitle: string | null;
  repairGuide: string;
}

export interface MisclassifiedBankExpensesData {
  items: MisclassifiedBankExpenseItem[];
  count: number;
}

export interface BatchRepairProposalData {
  count: number;
  items: Array<{
    transactionId: string;
    merchantName: string;
    amount: number;
    transactionDate: string;
    repairGuide: string;
  }>;
  confirmMessage: string;
}

export function getMisclassifiedBankExpenses(
  year?: number,
  month?: number,
): Promise<MisclassifiedBankExpensesData> {
  const params = new URLSearchParams();
  if (year != null) params.set('year', String(year));
  if (month != null) params.set('month', String(month));
  const qs = params.toString();
  return apiRequest<MisclassifiedBankExpensesData>(
    `/reconciliation/misclassified-bank-expenses${qs ? `?${qs}` : ''}`,
  );
}

export function postRepairMisclassifiedBankExpense(
  transactionId: string,
): Promise<{ transactionId: string; repaired: boolean }> {
  return apiRequest(`/reconciliation/misclassified-bank-expenses/${transactionId}/repair`, {
    method: 'POST',
  });
}

export function postBatchRepairProposal(
  year?: number,
  month?: number,
): Promise<BatchRepairProposalData> {
  const params = new URLSearchParams();
  if (year != null) params.set('year', String(year));
  if (month != null) params.set('month', String(month));
  const qs = params.toString();
  return apiRequest<BatchRepairProposalData>(
    `/reconciliation/misclassified-bank-expenses/batch-repair-proposal${qs ? `?${qs}` : ''}`,
    { method: 'POST' },
  );
}

export function postBatchRepairConfirm(
  year?: number,
  month?: number,
): Promise<{ repairedCount: number; repaired: string[]; failed: Array<{ transactionId: string; message: string }> }> {
  const params = new URLSearchParams();
  if (year != null) params.set('year', String(year));
  if (month != null) params.set('month', String(month));
  const qs = params.toString();
  return apiRequest(
    `/reconciliation/misclassified-bank-expenses/batch-repair/confirm${qs ? `?${qs}` : ''}`,
    { method: 'POST' },
  );
}
