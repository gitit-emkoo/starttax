import { Prisma, VatFilingStatus } from '@prisma/client';
import type { PrismaClient } from '@prisma/client';

/** 스모크·로컬 검증용 — FILED/READY → 집계 전 상태로 되돌림 */
export const VAT_FILING_SMOKE_RESET_DATA: Prisma.VatFilingUpdateInput = {
  status: VatFilingStatus.REVIEWING,
  confirmedAt: null,
  filedAt: null,
  filedByUserId: null,
  receiptNumber: null,
  omissionCheckCompletedAt: null,
  preparedAt: null,
  hometaxPayload: Prisma.JsonNull,
  duplicateResolutions: Prisma.JsonNull,
  salesTaxInvoiceSupply: 0,
  salesTaxInvoiceVat: 0,
  outputVatTotal: 0,
  purchaseInvoiceVat: 0,
  purchaseCardVat: 0,
  nonDeductibleVat: 0,
  inputVatDeductible: 0,
  primaryNetVat: 0,
  provisionalFilingPaidTax: 0,
  provisionalAssessmentTax: 0,
  otherSalesSupply: 0,
  otherSalesVat: 0,
  finalPayableVat: 0,
};

export async function cleanupPaperInvoicesForFiling(
  prisma: PrismaClient,
  corporationId: string,
  periodStart: Date,
  periodEnd: Date,
): Promise<{ deletedTransactions: number; removedVendors: number }> {
  const paperTxs = await prisma.transactionRaw.findMany({
    where: {
      corporationId,
      sourceType: 'PAPER_TAX_INVOICE',
      transactionDate: { gte: periodStart, lte: periodEnd },
    },
    select: { id: true, vendorId: true },
  });

  const vendorIds = [
    ...new Set(paperTxs.map((t) => t.vendorId).filter(Boolean)),
  ] as string[];

  let deletedTransactions = 0;
  if (paperTxs.length > 0) {
    const txIds = paperTxs.map((t) => t.id);
    await prisma.stateTransitionLog.deleteMany({
      where: { entityType: 'TRANSACTION_RAW', entityId: { in: txIds } },
    });
    const deleted = await prisma.transactionRaw.deleteMany({
      where: { id: { in: txIds } },
    });
    deletedTransactions = deleted.count;
  }

  let removedVendors = 0;
  for (const vendorId of vendorIds) {
    const remaining = await prisma.transactionRaw.count({ where: { vendorId } });
    if (remaining === 0) {
      const apCount = await prisma.apPaymentEvent.count({ where: { vendorId } });
      const arCount = await prisma.arCollectionEvent.count({ where: { vendorId } });
      if (apCount === 0 && arCount === 0) {
        await prisma.vendor.delete({ where: { id: vendorId } });
        removedVendors += 1;
      }
    }
  }

  return { deletedTransactions, removedVendors };
}
