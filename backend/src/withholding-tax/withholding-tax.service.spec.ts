import { HttpStatus } from '@nestjs/common';
import { WithholdingTaxFilingStatus } from '@prisma/client';
import { ErrorCodes } from '../common/errors/error-codes';
import { CorporationAccessService } from '../common/corporation/corporation-access.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { PayrollJournalService } from '../payroll/journal/payroll-journal.service';
import { WithholdingTaxService } from './withholding-tax.service';

describe('WithholdingTaxService.markFiled', () => {
  const corporationId = 'corp-1';
  const actorUserId = 'user-1';
  const year = 2026;
  const month = 5;

  const baseFiling = {
    id: 'filing-1',
    corporationId,
    year,
    month,
    monthKey: '2026-05',
    employeeCount: 2,
    totalGross: 1_000_000,
    totalNonTaxable: 0,
    totalTaxable: 1_000_000,
    withholdingTax: 10_000,
    localTax: 1_000,
    totalPayment: 11_000,
    taxTableVersion: '2026-03-01',
    status: WithholdingTaxFilingStatus.READY,
    confirmedAt: new Date('2026-06-01T00:00:00.000Z'),
    filedAt: null,
    filedByUserId: null,
    hometaxBreakdown: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  let service: WithholdingTaxService;
  let prisma: {
    withholdingTaxFiling: {
      findUnique: jest.Mock;
      update: jest.Mock;
    };
    employee: {
      updateMany: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let corporationAccess: { assertMember: jest.Mock };
  let payrollJournal: { createOnFiled: jest.Mock };

  beforeEach(() => {
    prisma = {
      withholdingTaxFiling: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      employee: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      $transaction: jest.fn(async (fn) =>
        fn({
          withholdingTaxFiling: prisma.withholdingTaxFiling,
          employee: prisma.employee,
        }),
      ),
    };
    corporationAccess = {
      assertMember: jest.fn().mockResolvedValue(undefined),
    };
    payrollJournal = {
      createOnFiled: jest.fn().mockResolvedValue({ id: 'run-1' }),
    };
    service = new WithholdingTaxService(
      prisma as unknown as PrismaService,
      corporationAccess as unknown as CorporationAccessService,
      payrollJournal as unknown as PayrollJournalService,
    );
  });

  it('READY → FILED: status·filedAt·filedByUserId 저장, 집계값은 유지', async () => {
    prisma.withholdingTaxFiling.findUnique.mockResolvedValue(baseFiling);
    prisma.withholdingTaxFiling.update.mockImplementation(({ data }) =>
      Promise.resolve({ ...baseFiling, ...data }),
    );

    const result = await service.markFiled(
      corporationId,
      actorUserId,
      year,
      month,
    );

    expect(corporationAccess.assertMember).toHaveBeenCalledWith(
      corporationId,
      actorUserId,
    );
    expect(prisma.withholdingTaxFiling.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: baseFiling.id },
        data: {
          status: WithholdingTaxFilingStatus.FILED,
          filedAt: expect.any(Date),
          filedByUserId: actorUserId,
        },
      }),
    );
    expect(payrollJournal.createOnFiled).toHaveBeenCalledWith(
      expect.anything(),
      {
        corporationId,
        withholdingTaxFilingId: baseFiling.id,
        year,
        month,
      },
    );
    expect(result.status).toBe('FILED');
    expect(result.filedAt).not.toBeNull();
    expect(result.withholdingTax).toBe(10_000);
    expect(result.totalGross).toBe(1_000_000);
    expect(result.confirmedAt).toBe(baseFiling.confirmedAt!.toISOString());
  });

  it('이미 FILED면 PAYROLL_MONTH_FILED', async () => {
    prisma.withholdingTaxFiling.findUnique.mockResolvedValue({
      ...baseFiling,
      status: WithholdingTaxFilingStatus.FILED,
      filedAt: new Date(),
      filedByUserId: actorUserId,
    });

    await expect(
      service.markFiled(corporationId, actorUserId, year, month),
    ).rejects.toMatchObject({
      code: ErrorCodes.PAYROLL_MONTH_FILED,
      status: HttpStatus.CONFLICT,
    });
    expect(prisma.withholdingTaxFiling.update).not.toHaveBeenCalled();
  });

  it('DRAFT면 PAYROLL_NOT_CONFIRMED', async () => {
    prisma.withholdingTaxFiling.findUnique.mockResolvedValue({
      ...baseFiling,
      status: WithholdingTaxFilingStatus.DRAFT,
    });

    await expect(
      service.markFiled(corporationId, actorUserId, year, month),
    ).rejects.toMatchObject({
      code: ErrorCodes.PAYROLL_NOT_CONFIRMED,
      status: HttpStatus.UNPROCESSABLE_ENTITY,
    });
  });

  it('filing 없으면 PAYROLL_NOT_CONFIRMED', async () => {
    prisma.withholdingTaxFiling.findUnique.mockResolvedValue(null);

    await expect(
      service.markFiled(corporationId, actorUserId, year, month),
    ).rejects.toMatchObject({
      code: ErrorCodes.PAYROLL_NOT_CONFIRMED,
    });
  });

  it('FILED 후 getFiling 조회 가능', async () => {
    const filed = {
      ...baseFiling,
      status: WithholdingTaxFilingStatus.FILED,
      filedAt: new Date('2026-06-02T09:00:00.000Z'),
      filedByUserId: actorUserId,
    };
    prisma.withholdingTaxFiling.findUnique.mockResolvedValue(filed);

    const result = await service.getFiling(
      corporationId,
      actorUserId,
      year,
      month,
    );

    expect(result.status).toBe('FILED');
    expect(result.filedAt).toBe(filed.filedAt.toISOString());
  });
});
