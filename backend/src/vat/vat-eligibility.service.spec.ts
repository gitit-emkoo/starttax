import { Test } from '@nestjs/testing';
import { VatFilingKind, VatFilingStatus } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { VatCrossProofDuplicateService } from './vat-cross-proof-duplicate.service';
import { VatEligibilityService } from './vat-eligibility.service';
import { VatEligibilityStatus } from './vat-eligibility.types';

describe('VatEligibilityService', () => {
  let service: VatEligibilityService;

  const prisma = {
    corporateMetaProfile: { findUnique: jest.fn() },
    corporationMonthClosing: { findUnique: jest.fn() },
    vatFiling: { findFirst: jest.fn() },
    transactionRaw: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
  };

  const crossProofDuplicates = {
    assessForFiling: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    crossProofDuplicates.assessForFiling.mockResolvedValue({
      pendingBlockingCount: 0,
      pendingWarningCount: 0,
      autoExcludedBlockingCount: 0,
      excludedCardTransactionIds: [],
      candidates: [],
    });

    const moduleRef = await Test.createTestingModule({
      providers: [
        VatEligibilityService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: VatCrossProofDuplicateService,
          useValue: crossProofDuplicates,
        },
      ],
    }).compile();

    service = moduleRef.get(VatEligibilityService);
  });

  it('예정 + 직전기간 1.5억 미만 → PROVISIONAL_ASSESSMENT_ONLY', async () => {
    prisma.corporateMetaProfile.findUnique.mockResolvedValue({
      priorPeriodTaxableSupply: 100_000_000n,
    });

    const result = await service.evaluate('corp-1', {
      kind: VatFilingKind.PROVISIONAL_H1,
      taxYear: 2024,
      periodStart: '2026-01-01',
      periodEnd: '2026-03-31',
    });

    expect(result.status).toBe(
      VatEligibilityStatus.PROVISIONAL_ASSESSMENT_ONLY,
    );
    expect(result.provisionalAssessment?.mode).toBe('UNKNOWN');
  });

  it('예정 1기 + 직전 2기 확정 납부 → PAY', async () => {
    prisma.corporateMetaProfile.findUnique.mockResolvedValue({
      priorPeriodTaxableSupply: 100_000_000n,
    });
    prisma.vatFiling.findFirst.mockResolvedValue({
      finalPayableVat: { toNumber: () => 1_742_000 },
    });

    const result = await service.evaluate('corp-1', {
      kind: VatFilingKind.PROVISIONAL_H1,
      taxYear: 2024,
      periodStart: '2024-01-01',
      periodEnd: '2024-03-31',
    });

    expect(result.status).toBe(
      VatEligibilityStatus.PROVISIONAL_ASSESSMENT_ONLY,
    );
    expect(result.provisionalAssessment?.mode).toBe('PAY');
    expect(result.provisionalAssessment?.suggestedNoticeTax).toBe(871_000);
    expect(prisma.vatFiling.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          kind: VatFilingKind.FINAL_H2,
          taxYear: 2023,
          status: VatFilingStatus.FILED,
        }),
      }),
    );
  });

  it('예정 2기 + 직전 1기 환급 → WAIVED', async () => {
    prisma.corporateMetaProfile.findUnique.mockResolvedValue({
      priorPeriodTaxableSupply: 80_000_000n,
    });
    prisma.vatFiling.findFirst.mockResolvedValue({
      finalPayableVat: { toNumber: () => -533_874 },
    });

    const result = await service.evaluate('corp-1', {
      kind: VatFilingKind.PROVISIONAL_H2,
      taxYear: 2024,
      periodStart: '2024-07-01',
      periodEnd: '2024-09-30',
    });

    expect(result.status).toBe(
      VatEligibilityStatus.PROVISIONAL_ASSESSMENT_ONLY,
    );
    expect(result.provisionalAssessment?.mode).toBe('WAIVED');
    expect(result.provisionalAssessment?.suggestedNoticeTax).toBe(0);
  });

  it('확정 + 월 마감·거래 확정 완료 → SELF_SERVE_AVAILABLE', async () => {
    prisma.corporateMetaProfile.findUnique.mockResolvedValue({
      priorPeriodTaxableSupply: 200_000_000n,
    });
    prisma.corporationMonthClosing.findUnique.mockResolvedValue({
      closedAt: new Date(),
      readinessStatus: 'CLOSABLE',
    });
    prisma.transactionRaw.findMany.mockResolvedValue([]);
    prisma.transactionRaw.count.mockResolvedValue(0);

    const result = await service.evaluate('corp-1', {
      kind: VatFilingKind.FINAL_H1,
      taxYear: 2026,
      periodStart: '2026-01-01',
      periodEnd: '2026-06-30',
    });

    expect(result.status).toBe(VatEligibilityStatus.SELF_SERVE_AVAILABLE);
  });

  it('미확정 거래 있으면 NEED_DATA_COMPLETION', async () => {
    prisma.corporateMetaProfile.findUnique.mockResolvedValue({
      priorPeriodTaxableSupply: 200_000_000n,
    });
    prisma.corporationMonthClosing.findUnique.mockResolvedValue({
      closedAt: new Date(),
      readinessStatus: 'CLOSABLE',
    });
    prisma.transactionRaw.findMany.mockResolvedValue([]);
    prisma.transactionRaw.count.mockResolvedValue(3);

    const result = await service.evaluate('corp-1', {
      kind: VatFilingKind.FINAL_H1,
      taxYear: 2026,
      periodStart: '2026-01-01',
      periodEnd: '2026-06-30',
    });

    expect(result.status).toBe(VatEligibilityStatus.NEED_DATA_COMPLETION);
    expect(result.reasons[0]).toContain('미확정 거래');
  });
});
