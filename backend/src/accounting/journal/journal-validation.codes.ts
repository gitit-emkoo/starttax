export const JournalValidationCode = {
  ACCOUNT_TITLE_MISSING: 'ACCOUNT_TITLE_MISSING',
  SUB_ACCOUNT_MISSING: 'SUB_ACCOUNT_MISSING',
  VAT_STATUS_MISSING: 'VAT_STATUS_MISSING',
  COUNTER_ACCOUNT_MISSING: 'COUNTER_ACCOUNT_MISSING',
  VAT_SUM_MISMATCH: 'VAT_SUM_MISMATCH',
  DEBIT_CREDIT_MISMATCH: 'DEBIT_CREDIT_MISMATCH',
} as const;

export type JournalValidationCodeType =
  (typeof JournalValidationCode)[keyof typeof JournalValidationCode];

export class JournalValidationError extends Error {
  constructor(
    readonly code: JournalValidationCodeType,
    message: string,
  ) {
    super(message);
    this.name = 'JournalValidationError';
  }
}
