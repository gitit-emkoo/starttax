import { apiRequest } from '../client';
import type { CompanyMe } from '../types';

export function getCompanyMe(): Promise<CompanyMe> {
  return apiRequest<CompanyMe>('/companies/me');
}

export interface CreateCompanyResult {
  id: string;
  name: string;
  businessNumber: string | null;
}

export function createCompany(input: {
  name: string;
  localTaxSigungu: string;
  businessNumber?: string;
  representativeName?: string;
}): Promise<CreateCompanyResult> {
  return apiRequest<CreateCompanyResult>('/companies', {
    method: 'POST',
    skipCorpHeader: true,
    body: JSON.stringify(input),
  });
}
