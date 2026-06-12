import { TransactionSourceType } from '@prisma/client';

export interface ParserOutputRow {
  transactionDate: string;
  merchantName: string;
  amount: number;
  vatAmount?: number;
  businessNumber?: string;
  sourceType: TransactionSourceType;
  sourceFileId: string;
  rawPayload: Record<string, unknown>;
}

export interface ParserFailedRow {
  rowNumber: number;
  rawPayload: Record<string, unknown>;
  errorCode: string;
  errorMessage: string;
}

export interface ParserResult {
  parserId: string;
  parserVersion: string;
  rows: ParserOutputRow[];
  failedRows: ParserFailedRow[];
  periodKey: string | null;
  totalAmount: number;
  rowCount: number;
  summaryPayload?: Record<string, unknown>;
}
