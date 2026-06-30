import { apiRequest } from '../client';
import type {
  ClosingAccountTotalsData,
  ClosingExpenseByAccountData,
  ClosingExpenseAccountDetailData,
  ClosingMonthlySummaryData,
  ClosingMonthCloseData,
  ClosingMonthReopenData,
  ClosingReadinessData,
  ClosingSalesByAccountData,
  ClosingSalesAccountDetailData,
} from '../types';

function monthQuery(year: number, month: number): string {
  return `year=${year}&month=${month}`;
}

export function getClosingMonthlySummary(
  year: number,
  month: number,
): Promise<ClosingMonthlySummaryData> {
  return apiRequest<ClosingMonthlySummaryData>(
    `/closing/monthly-summary?${monthQuery(year, month)}`,
  );
}

export function getClosingExpenseByAccount(
  year: number,
  month: number,
): Promise<ClosingExpenseByAccountData> {
  return apiRequest<ClosingExpenseByAccountData>(
    `/closing/expense-by-account?${monthQuery(year, month)}`,
  );
}

export function getClosingExpenseAccountDetail(
  year: number,
  month: number,
  accountTitle: string,
): Promise<ClosingExpenseAccountDetailData> {
  const q = `${monthQuery(year, month)}&accountTitle=${encodeURIComponent(accountTitle)}`;
  return apiRequest<ClosingExpenseAccountDetailData>(
    `/closing/expense-by-account?${q}`,
  );
}

export function getClosingSalesByAccount(
  year: number,
  month: number,
): Promise<ClosingSalesByAccountData> {
  return apiRequest<ClosingSalesByAccountData>(
    `/closing/sales-by-account?${monthQuery(year, month)}`,
  );
}

export function getClosingSalesAccountDetail(
  year: number,
  month: number,
  accountTitle: string,
): Promise<ClosingSalesAccountDetailData> {
  const q = `${monthQuery(year, month)}&accountTitle=${encodeURIComponent(accountTitle)}`;
  return apiRequest<ClosingSalesAccountDetailData>(
    `/closing/sales-by-account?${q}`,
  );
}

export function getClosingAccountTotals(
  year: number,
  month: number,
): Promise<ClosingAccountTotalsData> {
  return apiRequest<ClosingAccountTotalsData>(
    `/closing/account-totals?${monthQuery(year, month)}`,
  );
}

export function getClosingReadiness(
  year: number,
  month: number,
): Promise<ClosingReadinessData> {
  return apiRequest<ClosingReadinessData>(
    `/closing/readiness?${monthQuery(year, month)}`,
  );
}

export function postClosingEvaluate(
  year: number,
  month: number,
): Promise<ClosingReadinessData> {
  return apiRequest<ClosingReadinessData>(
    `/closing/readiness/evaluate?${monthQuery(year, month)}`,
    { method: 'POST' },
  );
}

export function postClosingMonthClose(
  year: number,
  month: number,
): Promise<ClosingMonthCloseData> {
  return apiRequest<ClosingMonthCloseData>(
    `/closing/month-close?${monthQuery(year, month)}`,
    { method: 'POST' },
  );
}

export function postClosingMonthReopen(
  year: number,
  month: number,
): Promise<ClosingMonthReopenData> {
  return apiRequest<ClosingMonthReopenData>(
    `/closing/month-reopen?${monthQuery(year, month)}`,
    { method: 'POST' },
  );
}

export function postCardSalesWaive(
  year: number,
  month: number,
): Promise<{ waivedAt: string }> {
  return apiRequest<{ waivedAt: string }>(
    `/closing/card-sales-waive?${monthQuery(year, month)}`,
    { method: 'POST' },
  );
}

export function postTaxInvoicePurchaseWaive(
  year: number,
  month: number,
): Promise<{ waivedAt: string }> {
  return apiRequest<{ waivedAt: string }>(
    `/closing/tax-invoice-purchase-waive?${monthQuery(year, month)}`,
    { method: 'POST' },
  );
}

export function postTaxInvoiceSalesWaive(
  year: number,
  month: number,
): Promise<{ waivedAt: string }> {
  return apiRequest<{ waivedAt: string }>(
    `/closing/tax-invoice-sales-waive?${monthQuery(year, month)}`,
    { method: 'POST' },
  );
}

export function postCashReceiptPurchaseWaive(
  year: number,
  month: number,
): Promise<{ waivedAt: string }> {
  return apiRequest<{ waivedAt: string }>(
    `/closing/cash-receipt-purchase-waive?${monthQuery(year, month)}`,
    { method: 'POST' },
  );
}
