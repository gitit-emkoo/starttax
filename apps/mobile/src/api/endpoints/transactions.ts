import { apiRequest } from '../client';
import type {
  ConfirmAccountingPatchResult,
  ConfirmAccountingResult,
  ReviewListData,
  ReviewPatchBody,
  TransactionDetailData,
  TransactionStatus,
} from '../types';

export function getSalesReviewList(params: {
  year?: number;
  month?: number;
  accountTitle?: string;
  subAccountTitle?: string;
  page?: number;
  pageSize?: number;
}): Promise<ReviewListData> {
  const q = new URLSearchParams();
  if (params.year != null) q.set('year', String(params.year));
  if (params.month != null) q.set('month', String(params.month));
  if (params.accountTitle) q.set('accountTitle', params.accountTitle);
  if (params.subAccountTitle) q.set('subAccountTitle', params.subAccountTitle);
  if (params.page) q.set('page', String(params.page));
  if (params.pageSize) q.set('pageSize', String(params.pageSize));
  const qs = q.toString();
  return apiRequest<ReviewListData>(
    `/transactions/sales-review${qs ? `?${qs}` : ''}`,
  );
}

export function getReviewList(params: {
  status?: TransactionStatus;
  year?: number;
  month?: number;
  accountTitle?: string;
  subAccountTitle?: string;
  page?: number;
  pageSize?: number;
}): Promise<ReviewListData> {
  const q = new URLSearchParams();
  if (params.status) q.set('status', params.status);
  if (params.year != null) q.set('year', String(params.year));
  if (params.month != null) q.set('month', String(params.month));
  if (params.accountTitle) q.set('accountTitle', params.accountTitle);
  if (params.subAccountTitle) q.set('subAccountTitle', params.subAccountTitle);
  if (params.page) q.set('page', String(params.page));
  if (params.pageSize) q.set('pageSize', String(params.pageSize));
  const qs = q.toString();
  return apiRequest<ReviewListData>(
    `/transactions/review${qs ? `?${qs}` : ''}`,
  );
}

export function getTransactionDetail(
  transactionId: string,
): Promise<TransactionDetailData> {
  return apiRequest<TransactionDetailData>(
    `/transactions/${transactionId}/detail`,
  );
}

export function patchTransactionReview(
  transactionId: string,
  body: ReviewPatchBody,
): Promise<
  | { transaction: { status: TransactionStatus }; confirmClassification?: boolean }
  | ConfirmAccountingPatchResult
> {
  return apiRequest(`/transactions/${transactionId}/review`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export function confirmAccounting(
  transactionId: string,
): Promise<ConfirmAccountingResult> {
  return apiRequest<ConfirmAccountingResult>(
    `/transactions/${transactionId}/confirm`,
    {
      method: 'POST',
      body: JSON.stringify({}),
    },
  );
}
