import { apiRequest } from '../client';

export interface CorporationBankAccount {
  id: string;
  bankName: string;
  accountLast4: string;
  displayName: string | null;
  isActive: boolean;
}

export interface PaymentSetup {
  bankAccounts: CorporationBankAccount[];
  cards: CorporationPaymentCard[];
}

export function getPaymentSetup(): Promise<PaymentSetup> {
  return apiRequest<PaymentSetup>('/companies/payment-setup');
}

export type CorporationCardType = 'CREDIT' | 'CHECK';

export interface CorporationPaymentCard {
  id: string;
  cardType: CorporationCardType;
  issuerName: string;
  issuerKey: string;
  cardNumberLast4: string;
  linkedBankAccountId: string | null;
  isActive: boolean;
}

export interface UpsertPaymentSetupInput {
  bankAccounts: Array<{
    id?: string;
    bankName: string;
    accountLast4: string;
    displayName?: string;
    isActive?: boolean;
  }>;
  cards: Array<{
    id?: string;
    cardType: CorporationCardType;
    issuerName: string;
    issuerKey: string;
    cardNumberLast4: string;
    linkedBankAccountId?: string;
    isActive?: boolean;
  }>;
}

export function upsertPaymentSetup(
  input: UpsertPaymentSetupInput,
): Promise<PaymentSetup> {
  return apiRequest<PaymentSetup>('/companies/payment-setup', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
