import type { VatHometaxPayload } from './vat-hometax-payload.util';

export type VatHometaxReconciliationExpected = {
  salesTaxInvoiceVat: number;
  purchaseInvoiceVat: number;
  purchaseFixedAssetVat?: number;
  purchaseCardVat: number;
  nonDeductibleVat: number;
  outputVatTotal: number;
  inputVatDeductible: number;
  primaryNetVat: number;
  finalPayableVat: number;
};

export type VatReconciliationMismatch = {
  field: keyof VatHometaxReconciliationExpected;
  expected: number;
  actual: number;
};

function parseMoney(value: string): number {
  return Math.round(Number(value));
}

export function compareHometaxPayloadToExpected(
  payload: VatHometaxPayload,
  expected: VatHometaxReconciliationExpected,
): VatReconciliationMismatch[] {
  const summary = payload.summary;
  const actual: VatHometaxReconciliationExpected = {
    salesTaxInvoiceVat: parseMoney(
      payload.lines.find((line) => line.code === '1')?.vatAmount ?? '0',
    ),
    purchaseInvoiceVat: parseMoney(
      payload.lines.find((line) => line.code === '10')?.vatAmount ?? '0',
    ),
    purchaseFixedAssetVat: parseMoney(
      payload.lines.find((line) => line.code === '11')?.vatAmount ?? '0',
    ),
    purchaseCardVat: parseMoney(
      payload.lines.find((line) => line.code === '15')?.vatAmount ?? '0',
    ),
    nonDeductibleVat: parseMoney(
      payload.lines.find((line) => line.code === '17')?.vatAmount ?? '0',
    ),
    outputVatTotal: parseMoney(summary.outputVatTotal),
    inputVatDeductible: parseMoney(summary.inputVatDeductible),
    primaryNetVat: parseMoney(summary.primaryNetVat),
    finalPayableVat: parseMoney(summary.finalPayableVat),
  };

  const mismatches: VatReconciliationMismatch[] = [];
  const fields = Object.keys(expected).filter(
    (key) => expected[key as keyof VatHometaxReconciliationExpected] !== undefined,
  ) as Array<keyof VatHometaxReconciliationExpected>;

  for (const field of fields) {
    const expectedValue = expected[field];
    if (expectedValue === undefined) {
      continue;
    }
    const actualValue = actual[field];
    if (actualValue !== expectedValue) {
      mismatches.push({
        field,
        expected: expectedValue,
        actual: actualValue as number,
      });
    }
  }
  return mismatches;
}

export function assertHometaxPayloadMatchesExpected(
  payload: VatHometaxPayload,
  expected: VatHometaxReconciliationExpected,
): void {
  const mismatches = compareHometaxPayloadToExpected(payload, expected);
  if (mismatches.length === 0) {
    return;
  }

  const detail = mismatches
    .map((m) => `${m.field}: expected ${m.expected}, actual ${m.actual}`)
    .join('; ');
  throw new Error(`VAT_RECONCILIATION_FAILED — ${detail}`);
}
