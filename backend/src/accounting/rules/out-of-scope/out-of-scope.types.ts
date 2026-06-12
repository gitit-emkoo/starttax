export type OutOfScopeEventType =
  | 'INVESTMENT'
  | 'SAFE'
  | 'RCPS'
  | 'CONVERTIBLE_BOND'
  | 'EQUITY_DERIVATIVE'
  | 'FOREIGN_TRANSACTION'
  | 'FOREIGN_SALES'
  | 'COMPLEX_INVENTORY'
  | 'MANUFACTURING_COST'
  | 'PROJECT_COST'
  | 'RELATED_PARTY'
  | 'ADVANCE_TO_REPRESENTATIVE'
  | 'FINANCIAL_INVESTMENT'
  | 'VEHICLE_COMPLEX'
  | 'TAX_CREDIT_COMPLEX'
  | 'EQUITY_COMPENSATION_OR_EXECUTIVE_RETIREMENT'
  | 'UNKNOWN_OUT_OF_SCOPE';

export interface OutOfScopeDetectionResult {
  eventType: OutOfScopeEventType;
  reason: string;
}

export interface OutOfScopeDetector {
  detect(merchantName: string, amount: number): OutOfScopeDetectionResult | null;
}

/** Phase A: OOS DB/엔진 미구현 — no-op */
export const noopOutOfScopeDetector: OutOfScopeDetector = {
  detect: () => null,
};
