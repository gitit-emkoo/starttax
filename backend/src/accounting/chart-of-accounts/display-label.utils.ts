import { ChartAccountEntry } from './chart-of-accounts.types';

export function resolveDisplayLabel(
  accountTitle: string,
  subAccountTitle?: string | null,
  registry?: Map<string, ChartAccountEntry>,
): string {
  if (registry && subAccountTitle) {
    const hit = registry.get(accountKey(accountTitle, subAccountTitle));
    if (hit) return hit.displayLabel;
  }
  if (subAccountTitle) {
    return subAccountTitle;
  }
  return accountTitle;
}

export function accountKey(accountTitle: string, subAccountTitle: string): string {
  return `${accountTitle}::${subAccountTitle}`;
}
