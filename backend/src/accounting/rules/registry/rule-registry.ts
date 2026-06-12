import { classifyWithFallbackChain, normalizeMerchant } from '../fallback/fallback-chain';

/** @deprecated use classifyWithFallbackChain */
export function classifyWithRegistry(
  input: Parameters<typeof classifyWithFallbackChain>[0],
) {
  return classifyWithFallbackChain(input);
}

export { classifyWithFallbackChain, normalizeMerchant };
