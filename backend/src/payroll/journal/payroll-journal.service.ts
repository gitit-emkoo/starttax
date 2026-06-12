import { HttpStatus, Injectable } from '@nestjs/common';
import {
  JournalEntryStatus,
  PayrollExpenseRunStatus,
  PayrollJournalSlot,
  Prisma,
  WithholdingTaxFilingStatus,
} from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { CorporationAccessService } from '../../common/corporation/corporation-access.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { parseMonthRange } from '../../closing/closing-month.util';
import { buildMonthKey } from '../payroll-month.util';
import { PayrollVendorService } from '../vendor/payroll-vendor.service';
import {
  aggregatePayrollJournalTotals,
  buildInsuranceOccurrenceJournal,
  buildSalaryOccurrenceJournal,
  buildTaxOccurrenceJournal,
  type PayrollJournalTotals,
  type PayrollSnapshotForJournal,
  type PayrollVendorTradeNames,
} from './payroll-journal.builder';

type PrismaTx = Prisma.TransactionClient;

export type PayrollExpenseJournalLine = {
  lineOrder: number;
  accountTitle: string;
  subAccountTitle: string | null;
  side: 'DEBIT' | 'CREDIT';
  amount: number;
};

export type PayrollExpenseJournalSheet = {
  slot: PayrollJournalSlot;
  label: string;
  journalEntryId: string;
  lines: PayrollExpenseJournalLine[];
};

export type PayrollExpenseJournalData = {
  year: number;
  month: number;
  monthKey: string;
  status: 'NONE' | 'DRAFT' | 'CONFIRMED';
  confirmedAt: string | null;
  totals: PayrollJournalTotals;
  /** @deprecated 단일 전표 호환 — 첫 장 lines */
  journalEntryId: string | null;
  /** @deprecated 단일 전표 호환 — 전체 lines 합본 */
  lines: PayrollExpenseJournalLine[];
  journals: PayrollExpenseJournalSheet[];
};

const SLOT_LABELS: Record<PayrollJournalSlot, string> = {
  SALARY: '급여 전표',
  INSURANCE: '4대보험 전표',
  TAX: '세금 전표',
};

@Injectable()
export class PayrollJournalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly corporationAccess: CorporationAccessService,
    private readonly payrollVendor: PayrollVendorService,
  ) {}

  async createOnFiled(
    tx: PrismaTx,
    input: {
      corporationId: string;
      withholdingTaxFilingId: string;
      year: number;
      month: number;
    },
  ) {
    const existing = await tx.payrollExpenseRun.findUnique({
      where: {
        corporationId_year_month: {
          corporationId: input.corporationId,
          year: input.year,
          month: input.month,
        },
      },
      include: { journalEntries: true },
    });

    const snapshots = await tx.monthlyPayrollSnapshot.findMany({
      where: {
        corporationId: input.corporationId,
        year: input.year,
        month: input.month,
        confirmed: true,
      },
      include: {
        employee: { select: { id: true, name: true, vendorId: true, corporationId: true } },
      },
    });

    if (snapshots.length === 0) {
      throw new AppException(
        ErrorCodes.PAYROLL_SNAPSHOT_NOT_FOUND,
        '확정된 급여 스냅샷이 없습니다.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        input,
      );
    }

    const journalSnapshots = await this.prepareSnapshots(tx, snapshots);
    const vendors = await this.resolveVendorTradeNames(tx, input.corporationId, snapshots);

    const plans: Array<{ slot: PayrollJournalSlot; lines: ReturnType<typeof buildSalaryOccurrenceJournal> }> = [
      { slot: PayrollJournalSlot.SALARY, lines: buildSalaryOccurrenceJournal(journalSnapshots, vendors) },
      { slot: PayrollJournalSlot.INSURANCE, lines: buildInsuranceOccurrenceJournal(journalSnapshots, vendors) },
      { slot: PayrollJournalSlot.TAX, lines: buildTaxOccurrenceJournal(journalSnapshots, vendors) },
    ].filter((p) => p.lines.length > 0);

    const plansToCreate = plans.filter(
      (p) => !existing?.journalEntries.some((j) => j.payrollJournalSlot === p.slot),
    );

    if (existing && plansToCreate.length === 0) {
      return existing;
    }

    const { endExclusive } = parseMonthRange(input.year, input.month);
    const entryDate = new Date(endExclusive.getTime() - 24 * 60 * 60 * 1000);

    const run =
      existing ??
      (await tx.payrollExpenseRun.create({
        data: {
          corporationId: input.corporationId,
          year: input.year,
          month: input.month,
          monthKey: buildMonthKey(input.year, input.month),
          withholdingTaxFilingId: input.withholdingTaxFilingId,
          status: PayrollExpenseRunStatus.DRAFT,
        },
      }));

    for (const plan of plansToCreate) {

      const accountTitle =
        plan.slot === PayrollJournalSlot.SALARY
          ? '급여'
          : plan.slot === PayrollJournalSlot.INSURANCE
            ? '복리후생비'
            : '예수금';

      await tx.journalEntry.create({
        data: {
          corporationId: input.corporationId,
          payrollExpenseRunId: run.id,
          payrollJournalSlot: plan.slot,
          entryKind: 'PAYROLL_OCCURRENCE',
          entryDate,
          accountTitle,
          status: JournalEntryStatus.DRAFT,
          lines: {
            create: plan.lines.map((line) => ({
              lineOrder: line.lineOrder,
              accountTitle: line.accountTitle,
              subAccountTitle: line.subAccountTitle,
              side: line.side,
              amount: line.amount,
            })),
          },
        },
      });
    }

    return run;
  }

  async getExpenseJournal(
    corporationId: string,
    actorUserId: string,
    year: number,
    month: number,
  ): Promise<PayrollExpenseJournalData> {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.prisma.withholdingTaxFiling.findUnique({
      where: { corporationId_year_month: { corporationId, year, month } },
    });

    if (!filing || filing.status !== WithholdingTaxFilingStatus.FILED) {
      return this.emptyJournalResponse(year, month);
    }

    const run = await this.ensureExpenseJournal(
      corporationId,
      filing.id,
      year,
      month,
    );

    if (!run?.journalEntries.length) {
      return this.emptyJournalResponse(year, month);
    }

    const snapshots = await this.prisma.monthlyPayrollSnapshot.findMany({
      where: { corporationId, year, month, confirmed: true },
      include: {
        employee: { select: { id: true, name: true } },
      },
    });

    return this.toJournalResponse(year, month, run, snapshots);
  }

  private async ensureExpenseJournal(
    corporationId: string,
    withholdingTaxFilingId: string,
    year: number,
    month: number,
  ) {
    const include = {
      journalEntries: {
        orderBy: { payrollJournalSlot: 'asc' as const },
        include: { lines: { orderBy: { lineOrder: 'asc' as const } } },
      },
    };

    let run = await this.prisma.payrollExpenseRun.findUnique({
      where: { corporationId_year_month: { corporationId, year, month } },
      include,
    });

    if (run && run.journalEntries.length > 0) {
      return run;
    }

    await this.prisma.$transaction(async (tx) => {
      await this.createOnFiled(tx, {
        corporationId,
        withholdingTaxFilingId,
        year,
        month,
      });
    });

    return this.prisma.payrollExpenseRun.findUnique({
      where: { corporationId_year_month: { corporationId, year, month } },
      include,
    });
  }

  private async prepareSnapshots(
    tx: PrismaTx,
    snapshots: Array<{
      grossSalary: number;
      netPay: number;
      withholdingTax: number;
      localTax: number;
      nationalPensionEmployee: number;
      nationalPensionEmployer: number;
      healthInsuranceEmployee: number;
      healthInsuranceEmployer: number;
      longTermCareEmployee: number;
      longTermCareEmployer: number;
      employmentInsuranceEmployee: number;
      employmentInsuranceEmployer: number;
      workersCompEmployer: number;
      employee: { id: string; name: string; vendorId: string | null; corporationId: string };
    }>,
  ): Promise<PayrollSnapshotForJournal[]> {
    for (const snap of snapshots) {
      await this.payrollVendor.ensureEmployeeVendor(tx, {
        id: snap.employee.id,
        corporationId: snap.employee.corporationId,
        name: snap.employee.name,
        vendorId: snap.employee.vendorId,
      });
    }

    return snapshots.map((snap) => ({
      employeeId: snap.employee.id,
      employeeName: snap.employee.name,
      grossSalary: snap.grossSalary,
      netPay: snap.netPay,
      withholdingTax: snap.withholdingTax,
      localTax: snap.localTax,
      nationalPensionEmployee: snap.nationalPensionEmployee,
      nationalPensionEmployer: snap.nationalPensionEmployer,
      healthInsuranceEmployee: snap.healthInsuranceEmployee,
      healthInsuranceEmployer: snap.healthInsuranceEmployer,
      longTermCareEmployee: snap.longTermCareEmployee,
      longTermCareEmployer: snap.longTermCareEmployer,
      employmentInsuranceEmployee: snap.employmentInsuranceEmployee,
      employmentInsuranceEmployer: snap.employmentInsuranceEmployer,
      workersCompEmployer: snap.workersCompEmployer,
    }));
  }

  private async resolveVendorTradeNames(
    tx: PrismaTx,
    corporationId: string,
    snapshots: Array<{
      employee: { id: string; name: string; vendorId: string | null; corporationId: string };
    }>,
  ): Promise<PayrollVendorTradeNames> {
    const system = await this.payrollVendor.resolveSystemVendors(tx, corporationId);
    const employees: Record<string, string> = {};

    for (const snap of snapshots) {
      const vendor = await this.payrollVendor.ensureEmployeeVendor(tx, {
        id: snap.employee.id,
        corporationId: snap.employee.corporationId,
        name: snap.employee.name,
        vendorId: snap.employee.vendorId,
      });
      employees[snap.employee.id] = vendor.tradeName;
    }

    return {
      employees,
      nps: system.nps.tradeName,
      nhis: system.nhis.tradeName,
      comwel: system.comwel.tradeName,
      nts: system.nts.tradeName,
      localTax: system.localTax.tradeName,
    };
  }

  private toJournalResponse(
    year: number,
    month: number,
    run: {
      status: PayrollExpenseRunStatus;
      confirmedAt: Date | null;
      journalEntries: Array<{
        id: string;
        payrollJournalSlot: PayrollJournalSlot | null;
        lines: Array<{
          lineOrder: number;
          accountTitle: string;
          subAccountTitle: string | null;
          side: 'DEBIT' | 'CREDIT';
          amount: { toString(): string } | number;
        }>;
      }>;
    },
    snapshots: Array<{
      grossSalary: number;
      netPay: number;
      withholdingTax: number;
      localTax: number;
      nationalPensionEmployee: number;
      nationalPensionEmployer: number;
      healthInsuranceEmployee: number;
      healthInsuranceEmployer: number;
      longTermCareEmployee: number;
      longTermCareEmployer: number;
      employmentInsuranceEmployee: number;
      employmentInsuranceEmployer: number;
      workersCompEmployer: number;
    }>,
  ): PayrollExpenseJournalData {
    const journalSnapshots: PayrollSnapshotForJournal[] = snapshots.map((s) => ({
      employeeId: '',
      employeeName: '',
      grossSalary: s.grossSalary,
      netPay: s.netPay,
      withholdingTax: s.withholdingTax,
      localTax: s.localTax,
      nationalPensionEmployee: s.nationalPensionEmployee,
      nationalPensionEmployer: s.nationalPensionEmployer,
      healthInsuranceEmployee: s.healthInsuranceEmployee,
      healthInsuranceEmployer: s.healthInsuranceEmployer,
      longTermCareEmployee: s.longTermCareEmployee,
      longTermCareEmployer: s.longTermCareEmployer,
      employmentInsuranceEmployee: s.employmentInsuranceEmployee,
      employmentInsuranceEmployer: s.employmentInsuranceEmployer,
      workersCompEmployer: s.workersCompEmployer,
    }));

    const journals: PayrollExpenseJournalSheet[] = run.journalEntries
      .filter((j) => j.payrollJournalSlot)
      .map((entry) => ({
        slot: entry.payrollJournalSlot!,
        label: SLOT_LABELS[entry.payrollJournalSlot!],
        journalEntryId: entry.id,
        lines: entry.lines.map((line) => ({
          lineOrder: line.lineOrder,
          accountTitle: line.accountTitle,
          subAccountTitle: line.subAccountTitle,
          side: line.side,
          amount: Number(line.amount),
        })),
      }));

    const flatLines = journals.flatMap((j) => j.lines);

    return {
      year,
      month,
      monthKey: buildMonthKey(year, month),
      status: run.status,
      confirmedAt: run.confirmedAt?.toISOString() ?? null,
      totals: aggregatePayrollJournalTotals(journalSnapshots),
      journalEntryId: journals[0]?.journalEntryId ?? null,
      lines: flatLines,
      journals,
    };
  }

  async deleteOnReopen(
    tx: PrismaTx,
    corporationId: string,
    year: number,
    month: number,
  ) {
    const run = await tx.payrollExpenseRun.findUnique({
      where: { corporationId_year_month: { corporationId, year, month } },
    });
    if (!run) return;
    await tx.payrollExpenseRun.delete({ where: { id: run.id } });
  }

  async confirmExpenseJournal(
    corporationId: string,
    actorUserId: string,
    year: number,
    month: number,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filing = await this.prisma.withholdingTaxFiling.findUnique({
      where: { corporationId_year_month: { corporationId, year, month } },
    });

    if (!filing || filing.status !== WithholdingTaxFilingStatus.FILED) {
      throw new AppException(
        ErrorCodes.PAYROLL_LEDGER_NOT_ISSUED,
        '급여 발생전표가 없습니다. 원천세 신고 완료 후 자동 생성됩니다.',
        HttpStatus.NOT_FOUND,
        { year, month },
      );
    }

    const run = await this.ensureExpenseJournal(
      corporationId,
      filing.id,
      year,
      month,
    );

    if (!run?.journalEntries.length) {
      throw new AppException(
        ErrorCodes.PAYROLL_LEDGER_NOT_ISSUED,
        '급여 발생전표가 없습니다. 원천세 신고 완료 후 자동 생성됩니다.',
        HttpStatus.NOT_FOUND,
        { year, month },
      );
    }

    if (run.status === PayrollExpenseRunStatus.CONFIRMED) {
      return this.getExpenseJournal(corporationId, actorUserId, year, month);
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.payrollExpenseRun.update({
        where: { id: run.id },
        data: {
          status: PayrollExpenseRunStatus.CONFIRMED,
          confirmedAt: now,
          confirmedByUserId: actorUserId,
        },
      });
      await tx.journalEntry.updateMany({
        where: { payrollExpenseRunId: run.id },
        data: {
          status: JournalEntryStatus.CONFIRMED,
          confirmedAt: now,
        },
      });
    });

    return this.getExpenseJournal(corporationId, actorUserId, year, month);
  }

  private emptyJournalResponse(
    year: number,
    month: number,
  ): PayrollExpenseJournalData {
    return {
      year,
      month,
      monthKey: buildMonthKey(year, month),
      status: 'NONE',
      confirmedAt: null,
      journalEntryId: null,
      journals: [],
      totals: {
        totalGross: 0,
        totalNetPay: 0,
        totalWithholdingTax: 0,
        totalLocalTax: 0,
        totalEmployeeInsurance: 0,
        totalEmployerInsurance: 0,
      },
      lines: [],
    };
  }
}
