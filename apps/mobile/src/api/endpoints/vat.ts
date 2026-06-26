import { apiRequest } from '../client';

export type VatProvisionalAssessmentMode = 'PAY' | 'WAIVED' | 'UNKNOWN';

export type VatProvisionalAssessmentGuide = {
  mode: VatProvisionalAssessmentMode;
  priorFinalPayableTax: number | null;
  suggestedNoticeTax: number | null;
};

export type VatEligibilityStatus =
  | 'SELF_SERVE_AVAILABLE'
  | 'NEED_DATA_COMPLETION'
  | 'NEED_EXPERT_REVIEW'
  | 'PROVISIONAL_ASSESSMENT_ONLY';

export type VatFilingStatus =
  | 'NOT_STARTED'
  | 'REVIEWING'
  | 'READY_TO_FILE'
  | 'FILED';

export type VatFilingCurrentData = {
  filing: {
    id: string;
    kind: string;
    taxYear: number;
    filingKey: string;
    displayLabel: string;
    periodRangeLabel: string;
    filingDueGuide: string;
    periodStart: string;
    periodEnd: string;
    dueDate: string;
    status: VatFilingStatus;
    amounts: Record<string, string>;
    preparedAt: string | null;
    omissionCheckCompletedAt?: string | null;
    confirmedAt: string | null;
    filedAt: string | null;
    receiptNumber: string | null;
  };
  eligibility: {
    status: VatEligibilityStatus;
    reasons: string[];
    provisionalAssessment?: VatProvisionalAssessmentGuide;
  };
};

export type VatSummaryTransaction = {
  id: string;
  transactionDate: string;
  merchantName: string;
  totalAmount: string;
  supplyAmount: string;
  vatAmount: string;
  sourceType: string;
  processingKind: string;
  vatStatus: string | null;
};

export type VatSummaryBucket = {
  code: '1' | '10' | '11' | '15' | '17';
  label: string;
  supplyAmount: string;
  vatAmount: string;
  transactionCount: number;
  periodStart: string;
  periodEnd: string;
  basisLabel: string;
  transactionIds: string[];
  transactions: VatSummaryTransaction[];
};

export type VatHometaxPayload = {
  form: 'VAT_GENERAL_21';
  kind: string;
  taxYear: number;
  displayLabel: string;
  periodStart: string;
  periodEnd: string;
  lines: Array<{
    code: string;
    label: string;
    supplyAmount: string;
    vatAmount: string;
    transactionCount: number;
    transactionIds: string[];
    periodStart: string;
    periodEnd: string;
  }>;
  summary: {
    outputVatTotal: string;
    inputVatDeductible: string;
    primaryNetVat: string;
    provisionalFilingPaidTax: string;
    provisionalAssessmentTax: string;
    finalPayableVat: string;
  };
  footnotes: string[];
};

export type VatDuplicateCandidate = {
  pairKey: string;
  apTransactionId: string;
  cardTransactionId: string;
  severity: 'BLOCKING' | 'WARNING';
  apMerchantName: string;
  cardMerchantName: string;
  apSupplyAmount: number;
  cardSupplyAmount: number;
  recommendedAction: 'KEEP_AP_EXCLUDE_CARD' | 'KEEP_BOTH';
  resolution: { action: string } | null;
};

export type VatFilingSummaryData = {
  filing: VatFilingCurrentData['filing'];
  eligibility: VatFilingCurrentData['eligibility'];
  provisionalAssessmentOnly: boolean;
  hometaxPayload: VatHometaxPayload | null;
  hometaxGuideMessage: string | null;
  buckets: VatSummaryBucket[];
  amounts: Record<string, string>;
  crossCheck: {
    isWithinTolerance: boolean;
    outputDelta: number;
    inputDelta: number;
  } | null;
  warnings: string[];
  duplicates: {
    pendingBlockingCount: number;
    pendingWarningCount: number;
    autoExcludedBlockingCount: number;
    excludedCardTransactionIds: string[];
    candidates: VatDuplicateCandidate[];
  };
  needsReprepare: boolean;
  omissionCheckCompletedAt?: string | null;
  confirmedAt?: string | null;
  addedTransactionId?: string;
};

export function getVatFilingCurrent(): Promise<VatFilingCurrentData> {
  return apiRequest<VatFilingCurrentData>('/vat/filings/current');
}

export function getVatFilingSummary(filingId: string): Promise<VatFilingSummaryData> {
  return apiRequest<VatFilingSummaryData>(`/vat/filings/${filingId}/summary`);
}

export function postVatFilingPrepare(
  filingId: string,
): Promise<VatFilingSummaryData> {
  return apiRequest<VatFilingSummaryData>(`/vat/filings/${filingId}/prepare`, {
    method: 'POST',
  });
}

export function postVatFilingConfirm(
  filingId: string,
): Promise<VatFilingSummaryData> {
  return apiRequest<VatFilingSummaryData>(`/vat/filings/${filingId}/confirm`, {
    method: 'POST',
  });
}

export type VatFilingFiledData = VatFilingCurrentData & {
  message: string;
};

export function postVatProvisionalAssessment(
  filingId: string,
  amount: number,
): Promise<VatFilingSummaryData> {
  return apiRequest<VatFilingSummaryData>(
    `/vat/filings/${filingId}/provisional-assessment`,
    {
      method: 'POST',
      body: JSON.stringify({ amount }),
    },
  );
}

export function postVatOtherSales(
  filingId: string,
  body: { supplyAmount: number; vatAmount: number },
): Promise<VatFilingSummaryData> {
  return apiRequest<VatFilingSummaryData>(`/vat/filings/${filingId}/other-sales`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function postVatFilingSmokeReset(
  filingId: string,
): Promise<VatFilingCurrentData & { message?: string }> {
  return apiRequest(`/vat/filings/${filingId}/smoke-reset`, {
    method: 'POST',
  });
}

export function postVatFilingFiled(
  filingId: string,
  body?: { receiptNumber?: string | null },
): Promise<VatFilingFiledData> {
  return apiRequest<VatFilingFiledData>(`/vat/filings/${filingId}/filed`, {
    method: 'POST',
    body: JSON.stringify(body ?? {}),
  });
}

export function postVatDuplicateResolve(
  filingId: string,
  body: {
    apTransactionId: string;
    cardTransactionId: string;
    action: 'KEEP_AP_EXCLUDE_CARD' | 'KEEP_BOTH';
  },
): Promise<VatFilingSummaryData['duplicates'] & { candidates: VatDuplicateCandidate[] }> {
  return apiRequest(`/vat/filings/${filingId}/duplicates/resolve`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function postVatOmissionCheck(
  filingId: string,
): Promise<VatFilingSummaryData> {
  return apiRequest<VatFilingSummaryData>(
    `/vat/filings/${filingId}/omission-check`,
    { method: 'POST' },
  );
}

export function postVatPaperInvoice(
  filingId: string,
  body: {
    direction: 'PURCHASE' | 'SALES';
    transactionDate: string;
    merchantName: string;
    businessNumber: string;
    supplyAmount: number;
    vatAmount: number;
  },
): Promise<VatFilingSummaryData> {
  return apiRequest<VatFilingSummaryData>(
    `/vat/filings/${filingId}/paper-invoices`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  );
}
