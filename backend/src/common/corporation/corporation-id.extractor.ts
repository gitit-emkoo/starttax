import { Request } from 'express';

/**
 * corporation_id 출처 우선순위: 헤더 → query → route param → body
 */
export function extractCorporationId(request: Request): string | undefined {
  const header = request.headers['x-corporation-id'];
  if (typeof header === 'string' && header.trim()) {
    return header.trim();
  }

  const query = request.query['corporationId'] ?? request.query['corporation_id'];
  if (typeof query === 'string' && query.trim()) {
    return query.trim();
  }

  const params = request.params as Record<string, string | undefined>;
  const paramId = params.corporationId ?? params.companyId;
  if (paramId?.trim()) {
    return paramId.trim();
  }

  const body = request.body as Record<string, unknown> | undefined;
  if (body && typeof body.corporationId === 'string' && body.corporationId.trim()) {
    return body.corporationId.trim();
  }

  return undefined;
}
