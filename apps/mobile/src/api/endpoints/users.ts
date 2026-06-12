import { apiRequest } from '../client';
import type { BootstrapResult } from '../types';

export function bootstrapUser(name?: string): Promise<BootstrapResult> {
  return apiRequest<BootstrapResult>('/users/bootstrap', {
    method: 'POST',
    skipCorpHeader: true,
    body: JSON.stringify(name ? { name } : {}),
  });
}
