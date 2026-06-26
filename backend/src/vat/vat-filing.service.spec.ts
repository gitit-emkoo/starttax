import { HttpStatus } from '@nestjs/common';
import { VatFilingKind, VatFilingStatus } from '@prisma/client';
import { CorporationAccessService } from '../common/corporation/corporation-access.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { VatAggregationService } from './vat-aggregation.service';
import { VatCrossProofDuplicateService } from './vat-cross-proof-duplicate.service';
import { VatEligibilityService } from './vat-eligibility.service';
import { VatEligibilityStatus } from './vat-eligibility.types';
import { VatFilingService } from './vat-filing.service';
import { VatPaperInvoiceService } from './vat-paper-invoice.service';

describe('VatFilingService.completeOmissionCheck', () => {
  const corporationId = 'corp-1';
  const actorUserId = 'user-1';
  const filingId = 'filing-1';

  const baseFiling = {
    id: filingId,
    corporationId,
    kind: VatFilingKind.FINAL_H1,
    taxYear: 2026,
    filingKey: '2026-H1-FINAL',
    periodStart: new Date('2026-01-01'),
    periodEnd: new Date('2026-06-30'),
    dueDate: new Date('2026-07-25'),
    status: VatFilingStatus.REVIEWING,
    preparedAt: new Date('2026-06-01'),
    omissionCheckCompletedAt: null,
    confirmedAt: null,
    filedAt: null,
    filedByUserId: null,
    receiptNumber: null,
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
    hometaxPayload: null,
    duplicateResolutions: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  let service: VatFilingService;
  let prisma: {
    vatFiling: {
      findFirst: jest.Mock;
      update: jest.Mock;
    };
  };
  let corporationAccess: { assertMember: jest.Mock };
  let confirmSpy: jest.SpyInstance;

  beforeEach(() => {
    prisma = {
      vatFiling: {
        findFirst: jest.fn(),
        update: jest.fn().mockResolvedValue({
          ...baseFiling,
          omissionCheckCompletedAt: new Date('2026-06-24T00:00:00.000Z'),
        }),
      },
    };
    corporationAccess = {
      assertMember: jest.fn().mockResolvedValue(undefined),
    };

    service = new VatFilingService(
      prisma as unknown as PrismaService,
      corporationAccess as unknown as CorporationAccessService,
      {} as VatEligibilityService,
      {} as VatAggregationService,
      {} as VatCrossProofDuplicateService,
      {} as VatPaperInvoiceService,
    );

    confirmSpy = jest.spyOn(service, 'confirm').mockResolvedValue({
      filing: { status: VatFilingStatus.READY_TO_FILE },
      confirmedAt: '2026-06-24T00:00:00.000Z',
      hometaxGuideMessage: '이 금액으로 홈택스 별지 제21호에 입력하세요.',
    } as never);
  });

  afterEach(() => {
    confirmSpy.mockRestore();
  });

  it('누락 확인 기록 후 confirm으로 위임', async () => {
    prisma.vatFiling.findFirst.mockResolvedValue(baseFiling);

    await service.completeOmissionCheck(corporationId, actorUserId, filingId);

    expect(prisma.vatFiling.update).toHaveBeenCalledWith({
      where: { id: filingId },
      data: { omissionCheckCompletedAt: expect.any(Date) },
    });
    expect(confirmSpy).toHaveBeenCalledWith(
      corporationId,
      actorUserId,
      filingId,
    );
  });

  it('집계 전이면 422', async () => {
    prisma.vatFiling.findFirst.mockResolvedValue({
      ...baseFiling,
      preparedAt: null,
    });

    await expect(
      service.completeOmissionCheck(corporationId, actorUserId, filingId),
    ).rejects.toMatchObject({ status: HttpStatus.UNPROCESSABLE_ENTITY });

    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('FILED면 409', async () => {
    prisma.vatFiling.findFirst.mockResolvedValue({
      ...baseFiling,
      status: VatFilingStatus.FILED,
    });

    await expect(
      service.completeOmissionCheck(corporationId, actorUserId, filingId),
    ).rejects.toMatchObject({ status: HttpStatus.CONFLICT });

    expect(confirmSpy).not.toHaveBeenCalled();
  });
});

describe('VatFilingService.addPaperInvoice', () => {
  const corporationId = 'corp-1';
  const actorUserId = 'user-1';
  const filingId = 'filing-1';

  let service: VatFilingService;
  let prisma: { vatFiling: { findFirst: jest.Mock } };
  let paperInvoices: { addForFiling: jest.Mock };
  let aggregation: {
    prepareFiling: jest.Mock;
    computeFilingSummaryBundle: jest.Mock;
    buildSummaryResponse: jest.Mock;
  };
  let eligibility: { evaluate: jest.Mock };

  beforeEach(() => {
    prisma = {
      vatFiling: {
        findFirst: jest.fn().mockResolvedValue({
          id: filingId,
          corporationId,
          status: VatFilingStatus.REVIEWING,
          periodStart: new Date('2026-01-01'),
          periodEnd: new Date('2026-06-30'),
          kind: VatFilingKind.FINAL_H1,
        }),
      },
    };
    paperInvoices = {
      addForFiling: jest.fn().mockResolvedValue({ transactionId: 'tx-paper-1' }),
    };
    aggregation = {
      prepareFiling: jest.fn().mockResolvedValue({
        filing: {
          id: filingId,
          corporationId,
          status: VatFilingStatus.REVIEWING,
          periodStart: new Date('2026-01-01'),
          periodEnd: new Date('2026-06-30'),
          kind: VatFilingKind.FINAL_H1,
        },
      }),
      computeFilingSummaryBundle: jest.fn().mockResolvedValue({}),
      buildSummaryResponse: jest.fn().mockReturnValue({
        filing: { status: VatFilingStatus.REVIEWING },
      }),
    };
    eligibility = {
      evaluate: jest.fn().mockResolvedValue({
        status: VatEligibilityStatus.SELF_SERVE_AVAILABLE,
        reasons: [],
      }),
    };

    service = new VatFilingService(
      prisma as unknown as PrismaService,
      { assertMember: jest.fn() } as unknown as CorporationAccessService,
      eligibility as unknown as VatEligibilityService,
      aggregation as unknown as VatAggregationService,
      {} as VatCrossProofDuplicateService,
      paperInvoices as unknown as VatPaperInvoiceService,
    );
  });

  it('종이계산서 추가 후 prepare 재집계', async () => {
    const input = {
      direction: 'PURCHASE' as const,
      transactionDate: '2026-03-15',
      merchantName: '테스트',
      businessNumber: '1234567890',
      supplyAmount: 100_000,
      vatAmount: 10_000,
    };

    const result = await service.addPaperInvoice(
      corporationId,
      actorUserId,
      filingId,
      input,
    );

    expect(paperInvoices.addForFiling).toHaveBeenCalled();
    expect(aggregation.prepareFiling).toHaveBeenCalled();
    expect(result.addedTransactionId).toBe('tx-paper-1');
  });
});
