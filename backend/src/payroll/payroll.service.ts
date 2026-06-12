import { HttpStatus, Injectable } from '@nestjs/common';
import {
  Employee,
  InsuranceEnrolled,
  MonthlyPayrollSnapshot,
  PayrollExpenseRunStatus,
  PayrollPaymentStatus,
  Prisma,
  WithholdingTaxFilingStatus,
} from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { CorporationAccessService } from '../common/corporation/corporation-access.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { PutPayrollMonthlyDto } from './dto/put-payroll-monthly.dto';
import { InsurancePreviewDto } from './dto/insurance-preview.dto';
import { HometaxBreakdownService } from './hometax-breakdown.service';
import {
  buildMonthKey,
  isEmployeeActiveInMonth,
  isEmployeeResignedInMonth,
} from './payroll-month.util';
import { evaluateSetupStatus } from './payroll-setup.util';
import { RepresentativeEmployeeService } from './representative-employee.service';
import {
  calculateSimplifiedWithholdingTax,
  calculateTaxableSalary,
} from './simplified-tax/simplified-tax-calculator';
import {
  calculateInsurancePremiums,
  calculateNetPay,
} from './insurance/insurance-calculator';
import { resolveInsuranceEnrolled } from './insurance/insurance-enrolled.util';
import { PayrollJournalService } from './journal/payroll-journal.service';
import { assertPayrollReopenAllowed } from './payroll-reopen-guard.util';

export type PayrollSnapshotLineResponse = {
  employeeId: string;
  employeeName: string;
  isRepresentative: boolean;
  grossSalary: number;
  nonTaxableAmount: number;
  taxableSalary: number;
  withholdingTax: number;
  localTax: number;
  isTaxOverridden: boolean;
  taxTableVersion: string;
  paymentStatus: PayrollPaymentStatus;
  paymentDate: string | null;
  confirmed: boolean;
  dependentFamilyCount: number;
  childrenUnder20Count: number;
  insuranceApplied: boolean;
  insuranceEnrolled: InsuranceEnrolled;
  insuranceBaseSalary: number;
  nationalPensionEmployee: number;
  healthInsuranceEmployee: number;
  longTermCareEmployee: number;
  employmentInsuranceEmployee: number;
  insuranceEmployeeTotal: number;
  nationalPensionEmployer: number;
  healthInsuranceEmployer: number;
  longTermCareEmployer: number;
  employmentInsuranceEmployer: number;
  workersCompEmployer: number;
  insuranceEmployerTotal: number;
  netPay: number;
  insuranceRateVersion: string;
  isInsuranceOverridden: boolean;
  differsFromMaster: boolean;
  differsFromMasterInsurance: boolean;
};

export type PayrollSnapshotFlowStep = 'NEED_PREPARE' | 'CONFIRM_SAME' | 'READY';

/** @deprecated use PayrollSnapshotLineResponse */
export type PayrollMonthlyLineResponse = PayrollSnapshotLineResponse;

@Injectable()
export class PayrollService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly corporationAccess: CorporationAccessService,
    private readonly representativeEmployee: RepresentativeEmployeeService,
    private readonly hometaxBreakdownService: HometaxBreakdownService,
    private readonly payrollJournal: PayrollJournalService,
  ) {}

  async getSetupStatus(corporationId: string, actorUserId: string) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    await this.representativeEmployee.ensureRepresentativeEmployee(corporationId);

    const employees = await this.listActiveEmployeesForSetup(corporationId);
    const evaluated = evaluateSetupStatus(employees);

    return {
      status: evaluated.status,
      activeEmployeeCount: employees.length,
      incompleteEmployees: evaluated.incompleteEmployees,
    };
  }

  async prepareSnapshots(
    corporationId: string,
    actorUserId: string,
    year: number,
    month: number,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    await this.assertPayrollSetupComplete(corporationId);

    const employees = await this.listActiveEmployeesForMonth(
      corporationId,
      year,
      month,
    );
    if (employees.length === 0) {
      throw new AppException(
        ErrorCodes.PAYROLL_NO_ACTIVE_EMPLOYEES,
        '급여 대상 직원이 없습니다.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    const existing = await this.prisma.monthlyPayrollSnapshot.findMany({
      where: { corporationId, year, month },
    });
    const filing = await this.prisma.withholdingTaxFiling.findUnique({
      where: { corporationId_year_month: { corporationId, year, month } },
    });
    if (filing?.status === WithholdingTaxFilingStatus.FILED) {
      throw new AppException(
        ErrorCodes.PAYROLL_MONTH_FILED,
        '신고 완료된 귀속월입니다. 수정하려면 마감 취소 후 다시 진행해 주세요.',
        HttpStatus.CONFLICT,
        { year, month },
      );
    }
    if (existing.some((s) => s.confirmed)) {
      throw new AppException(
        ErrorCodes.PAYROLL_ALREADY_CONFIRMED,
        '이미 확정된 귀속월입니다. 수정하려면 마감 취소 후 다시 진행해 주세요.',
        HttpStatus.CONFLICT,
        { year, month },
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const corporation = await tx.corporation.findUniqueOrThrow({
        where: { id: corporationId },
        select: { workersCompRate: true },
      });
      const existingByEmployee = new Map(
        existing.map((s) => [s.employeeId, s]),
      );

      for (const employee of employees) {
        const prior = existingByEmployee.get(employee.id);
        const fields = this.buildSnapshotFieldsFromMaster(
          employee,
          year,
          month,
          corporation.workersCompRate,
          prior,
        );
        await tx.monthlyPayrollSnapshot.upsert({
          where: {
            corporationId_employeeId_year_month: {
              corporationId,
              employeeId: employee.id,
              year,
              month,
            },
          },
          create: {
            corporationId,
            employeeId: employee.id,
            year,
            month,
            monthKey: buildMonthKey(year, month),
            ...fields,
          },
          update: {
            ...fields,
          },
        });
      }
    });

    return this.getSnapshots(corporationId, actorUserId, year, month);
  }

  async getSnapshots(
    corporationId: string,
    actorUserId: string,
    year: number,
    month: number,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    await this.representativeEmployee.ensureRepresentativeEmployee(corporationId);

    const employees = await this.listActiveEmployeesForMonth(
      corporationId,
      year,
      month,
    );
    const snapshots = await this.prisma.monthlyPayrollSnapshot.findMany({
      where: { corporationId, year, month },
    });
    const snapshotByEmployee = new Map(
      snapshots.map((s) => [s.employeeId, s]),
    );
    const corporation = await this.prisma.corporation.findUniqueOrThrow({
      where: { id: corporationId },
      select: { workersCompRate: true },
    });

    const lines: PayrollSnapshotLineResponse[] = [];
    for (const employee of employees) {
      const snap = snapshotByEmployee.get(employee.id);
      if (snap) {
        lines.push(
          this.toLineResponse(
            employee,
            snap,
            year,
            month,
            corporation.workersCompRate,
          ),
        );
      }
    }

    const allConfirmed =
      employees.length > 0 &&
      lines.length === employees.length &&
      lines.every((line) => line.confirmed);

    return {
      year,
      month,
      monthKey: buildMonthKey(year, month),
      flowStep: this.resolveFlowStep(employees.length, lines, allConfirmed),
      lines,
      allConfirmed,
      activeEmployeeCount: employees.length,
    };
  }

  /** @deprecated alias — docs/24 레거시 */
  async getMonthly(
    corporationId: string,
    actorUserId: string,
    year: number,
    month: number,
  ) {
    return this.getSnapshots(corporationId, actorUserId, year, month);
  }

  async getMonthStatus(
    corporationId: string,
    actorUserId: string,
    year: number,
    month: number,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    await this.representativeEmployee.ensureRepresentativeEmployee(corporationId);

    const setupEmployees = await this.listActiveEmployeesForSetup(corporationId);
    const setupEval = evaluateSetupStatus(setupEmployees);

    const monthEmployees = await this.listActiveEmployeesForMonth(
      corporationId,
      year,
      month,
    );
    const snapshots = await this.prisma.monthlyPayrollSnapshot.findMany({
      where: { corporationId, year, month },
    });
    const filing = await this.prisma.withholdingTaxFiling.findUnique({
      where: { corporationId_year_month: { corporationId, year, month } },
    });
    const expenseRun = await this.prisma.payrollExpenseRun.findUnique({
      where: { corporationId_year_month: { corporationId, year, month } },
    });

    const allConfirmed =
      monthEmployees.length > 0 &&
      snapshots.length === monthEmployees.length &&
      snapshots.every((s) => s.confirmed);

    let payrollStatus: 'NEED_PREPARE' | 'NEED_CONFIRM' | 'CONFIRMED';
    if (allConfirmed) {
      payrollStatus = 'CONFIRMED';
    } else if (snapshots.length > 0) {
      payrollStatus = 'NEED_CONFIRM';
    } else {
      payrollStatus = 'NEED_PREPARE';
    }

    let filingStatus: 'NONE' | 'DRAFT' | 'READY' | 'FILED' = 'NONE';
    if (filing) {
      if (filing.status === WithholdingTaxFilingStatus.FILED) {
        filingStatus = 'FILED';
      } else if (filing.status === WithholdingTaxFilingStatus.READY) {
        filingStatus = 'READY';
      } else {
        filingStatus = 'DRAFT';
      }
    }

    let payrollExpenseStatus: 'NONE' | 'DRAFT' | 'CONFIRMED' = 'NONE';
    if (expenseRun) {
      payrollExpenseStatus =
        expenseRun.status === PayrollExpenseRunStatus.CONFIRMED
          ? 'CONFIRMED'
          : 'DRAFT';
    }

    return {
      year,
      month,
      setupStatus: setupEval.status,
      payrollStatus,
      filingStatus,
      payrollExpenseStatus,
      status: allConfirmed ? 'CONFIRMED' : 'NEED_CONFIRM',
      activeEmployeeCount: monthEmployees.length,
      allConfirmed,
    };
  }

  async listIssuedLedgers(corporationId: string, actorUserId: string) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const filings = await this.prisma.withholdingTaxFiling.findMany({
      where: {
        corporationId,
        status: WithholdingTaxFilingStatus.FILED,
      },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    });

    return filings.map((f) => ({
      year: f.year,
      month: f.month,
      monthKey: f.monthKey,
      filedAt: f.filedAt?.toISOString() ?? null,
      employeeCount: f.employeeCount,
      totalGross: f.totalGross,
      withholdingTax: f.withholdingTax,
      localTax: f.localTax,
    }));
  }

  async getIssuedLedger(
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
        '발행된 급여대장이 없습니다. 원천세 신고를 완료해 주세요.',
        HttpStatus.NOT_FOUND,
        { year, month },
      );
    }

    const snapshots = await this.getSnapshots(
      corporationId,
      actorUserId,
      year,
      month,
    );

    return {
      ...snapshots,
      issuedAt: filing.filedAt?.toISOString() ?? null,
      filingStatus: filing.status,
    };
  }

  async previewInsurance(
    corporationId: string,
    actorUserId: string,
    dto: InsurancePreviewDto,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const corporation = await this.prisma.corporation.findUniqueOrThrow({
      where: { id: corporationId },
      select: { workersCompRate: true },
    });

    const insuranceEnrolled = dto.insuranceApplied
      ? dto.isRepresentative
        ? InsuranceEnrolled.REPRESENTATIVE
        : InsuranceEnrolled.EMPLOYEE
      : InsuranceEnrolled.NONE;

    const insurance = calculateInsurancePremiums({
      insuranceBaseSalary: dto.baseSalary,
      insuranceEnrolled,
      workersCompRate: corporation.workersCompRate,
      attributionYear: dto.year,
      attributionMonth: dto.month,
    });

    const grossSalary = dto.baseSalary;
    const nonTaxableAmount = dto.defaultNonTaxableMeal;
    const taxableSalary = calculateTaxableSalary(grossSalary, nonTaxableAmount);
    const tax = calculateSimplifiedWithholdingTax({
      taxableSalary,
      dependentFamilyCount: dto.dependentFamilyCount,
      childrenUnder20Count: dto.childrenUnder20Count,
      attributionYear: dto.year,
      attributionMonth: dto.month,
    });

    return {
      insuranceEnrolled,
      grossSalary,
      nonTaxableAmount,
      taxableSalary,
      withholdingTax: tax.withholdingTax,
      localTax: tax.localTax,
      taxTableVersion: tax.taxTableVersion,
      ...insurance,
      netPay: calculateNetPay({
        grossSalary,
        insuranceEmployeeTotal: insurance.insuranceEmployeeTotal,
        withholdingTax: tax.withholdingTax,
        localTax: tax.localTax,
      }),
    };
  }

  async putSnapshots(
    corporationId: string,
    actorUserId: string,
    dto: PutPayrollMonthlyDto,
  ) {
    return this.putMonthly(corporationId, actorUserId, dto);
  }

  async putMonthly(
    corporationId: string,
    actorUserId: string,
    dto: PutPayrollMonthlyDto,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const employees = await this.listActiveEmployeesForMonth(
      corporationId,
      dto.year,
      dto.month,
    );
    const employeeMap = new Map(employees.map((e) => [e.id, e]));
    const corporation = await this.prisma.corporation.findUniqueOrThrow({
      where: { id: corporationId },
      select: { workersCompRate: true },
    });

    for (const line of dto.lines) {
      const employee = employeeMap.get(line.employeeId);
      if (!employee) {
        throw new AppException(
          ErrorCodes.VALIDATION_ERROR,
          '해당 월 급여 대상이 아닌 직원입니다.',
          HttpStatus.BAD_REQUEST,
          { employeeId: line.employeeId },
        );
      }

      const existing = await this.prisma.monthlyPayrollSnapshot.findUnique({
        where: {
          corporationId_employeeId_year_month: {
            corporationId,
            employeeId: line.employeeId,
            year: dto.year,
            month: dto.month,
          },
        },
      });

      if (!existing) {
        throw new AppException(
          ErrorCodes.PAYROLL_SNAPSHOT_NOT_FOUND,
          '급여 스냅샷이 없습니다. 원천세 신고 화면에서 먼저 준비해 주세요.',
          HttpStatus.NOT_FOUND,
          { employeeId: line.employeeId, year: dto.year, month: dto.month },
        );
      }

      if (existing.confirmed) {
        throw new AppException(
          ErrorCodes.PAYROLL_MONTH_CLOSED,
          '확정된 급여는 수정할 수 없습니다. 마감 취소 후 다시 수정해 주세요.',
          HttpStatus.CONFLICT,
          { employeeId: line.employeeId },
        );
      }

      if (
        line.paymentStatus === PayrollPaymentStatus.PAID &&
        !line.paymentDate
      ) {
        throw new AppException(
          ErrorCodes.VALIDATION_ERROR,
          '지급 완료 상태에서는 지급일을 입력해 주세요.',
          HttpStatus.BAD_REQUEST,
          { employeeId: line.employeeId },
        );
      }

      const taxableSalary = calculateTaxableSalary(
        line.grossSalary,
        line.nonTaxableAmount,
      );

      let withholdingTax = line.withholdingTax;
      let localTax = line.localTax;
      let isTaxOverridden =
        line.isTaxOverridden ?? existing.isTaxOverridden ?? false;
      let taxTableVersion = existing.taxTableVersion ?? '';

      const shouldRecalculate = line.resetTaxOverride || line.recalculate;
      if (shouldRecalculate) {
        isTaxOverridden = false;
      }

      if (!isTaxOverridden) {
        const tax = calculateSimplifiedWithholdingTax({
          taxableSalary,
          dependentFamilyCount: employee.dependentFamilyCount,
          childrenUnder20Count: employee.childrenUnder20Count,
          attributionYear: dto.year,
          attributionMonth: dto.month,
        });
        withholdingTax = tax.withholdingTax;
        localTax = tax.localTax;
        taxTableVersion = tax.taxTableVersion;
      } else {
        if (withholdingTax == null || localTax == null) {
          throw new AppException(
            ErrorCodes.VALIDATION_ERROR,
            '세액 직접 수정 시 원천세·지방소득세를 모두 입력해 주세요.',
            HttpStatus.BAD_REQUEST,
            { employeeId: line.employeeId },
          );
        }
        isTaxOverridden = true;
        taxTableVersion =
          existing.taxTableVersion ||
          calculateSimplifiedWithholdingTax({
            taxableSalary,
            dependentFamilyCount: employee.dependentFamilyCount,
            childrenUnder20Count: employee.childrenUnder20Count,
            attributionYear: dto.year,
            attributionMonth: dto.month,
          }).taxTableVersion;
      }

      let isInsuranceOverridden =
        line.isInsuranceOverridden ?? existing.isInsuranceOverridden ?? false;
      const shouldRecalculateInsurance =
        line.resetInsuranceOverride || line.recalculate;
      if (shouldRecalculateInsurance) {
        isInsuranceOverridden = false;
      }

      let insuranceFields: Pick<
        MonthlyPayrollSnapshot,
        | 'insuranceBaseSalary'
        | 'nationalPensionEmployee'
        | 'healthInsuranceEmployee'
        | 'longTermCareEmployee'
        | 'employmentInsuranceEmployee'
        | 'insuranceEmployeeTotal'
        | 'nationalPensionEmployer'
        | 'healthInsuranceEmployer'
        | 'longTermCareEmployer'
        | 'employmentInsuranceEmployer'
        | 'workersCompEmployer'
        | 'insuranceEmployerTotal'
        | 'insuranceRateVersion'
        | 'isInsuranceOverridden'
        | 'netPay'
      >;

      const hasInsuranceOverride =
        line.nationalPensionEmployee != null ||
        line.healthInsuranceEmployee != null ||
        line.longTermCareEmployee != null ||
        line.employmentInsuranceEmployee != null ||
        line.nationalPensionEmployer != null ||
        line.healthInsuranceEmployer != null ||
        line.longTermCareEmployer != null ||
        line.employmentInsuranceEmployer != null ||
        line.workersCompEmployer != null;

      if (hasInsuranceOverride && !shouldRecalculateInsurance) {
        isInsuranceOverridden = true;
        const npEmp =
          line.nationalPensionEmployee ?? existing.nationalPensionEmployee;
        const hiEmp =
          line.healthInsuranceEmployee ?? existing.healthInsuranceEmployee;
        const ltEmp = line.longTermCareEmployee ?? existing.longTermCareEmployee;
        const eiEmp =
          line.employmentInsuranceEmployee ??
          existing.employmentInsuranceEmployee;
        const npEr =
          line.nationalPensionEmployer ?? existing.nationalPensionEmployer;
        const hiEr = line.healthInsuranceEmployer ?? existing.healthInsuranceEmployer;
        const ltEr = line.longTermCareEmployer ?? existing.longTermCareEmployer;
        const eiEr =
          line.employmentInsuranceEmployer ??
          existing.employmentInsuranceEmployer;
        const wcEr = line.workersCompEmployer ?? existing.workersCompEmployer;
        const insuranceEmployeeTotal =
          npEmp + hiEmp + ltEmp + eiEmp;
        const insuranceEmployerTotal =
          npEr + hiEr + ltEr + eiEr + wcEr;
        insuranceFields = {
          insuranceBaseSalary: line.grossSalary,
          nationalPensionEmployee: npEmp,
          healthInsuranceEmployee: hiEmp,
          longTermCareEmployee: ltEmp,
          employmentInsuranceEmployee: eiEmp,
          insuranceEmployeeTotal,
          nationalPensionEmployer: npEr,
          healthInsuranceEmployer: hiEr,
          longTermCareEmployer: ltEr,
          employmentInsuranceEmployer: eiEr,
          workersCompEmployer: wcEr,
          insuranceEmployerTotal,
          insuranceRateVersion: existing.insuranceRateVersion,
          isInsuranceOverridden: true,
          netPay: calculateNetPay({
            grossSalary: line.grossSalary,
            insuranceEmployeeTotal,
            withholdingTax: withholdingTax!,
            localTax: localTax!,
          }),
        };
      } else if (existing.isInsuranceOverridden && !shouldRecalculateInsurance) {
        isInsuranceOverridden = true;
        insuranceFields = {
          insuranceBaseSalary: existing.insuranceBaseSalary,
          nationalPensionEmployee: existing.nationalPensionEmployee,
          healthInsuranceEmployee: existing.healthInsuranceEmployee,
          longTermCareEmployee: existing.longTermCareEmployee,
          employmentInsuranceEmployee: existing.employmentInsuranceEmployee,
          insuranceEmployeeTotal: existing.insuranceEmployeeTotal,
          nationalPensionEmployer: existing.nationalPensionEmployer,
          healthInsuranceEmployer: existing.healthInsuranceEmployer,
          longTermCareEmployer: existing.longTermCareEmployer,
          employmentInsuranceEmployer: existing.employmentInsuranceEmployer,
          workersCompEmployer: existing.workersCompEmployer,
          insuranceEmployerTotal: existing.insuranceEmployerTotal,
          insuranceRateVersion: existing.insuranceRateVersion,
          isInsuranceOverridden: true,
          netPay: calculateNetPay({
            grossSalary: line.grossSalary,
            insuranceEmployeeTotal: existing.insuranceEmployeeTotal,
            withholdingTax: withholdingTax!,
            localTax: localTax!,
          }),
        };
      } else {
        isInsuranceOverridden = false;
        insuranceFields = this.buildInsuranceFields(
          employee,
          line.grossSalary,
          dto.year,
          dto.month,
          corporation.workersCompRate,
          withholdingTax!,
          localTax!,
        );
      }

      let paymentDate: Date | null = null;
      if (line.paymentStatus === PayrollPaymentStatus.PAID) {
        if (!line.paymentDate?.trim()) {
          throw new AppException(
            ErrorCodes.VALIDATION_ERROR,
            '지급 완료 상태에서는 지급일을 YYYY-MM-DD 형식으로 입력해 주세요.',
            HttpStatus.BAD_REQUEST,
            { employeeId: line.employeeId },
          );
        }
        const parsed = new Date(line.paymentDate);
        if (Number.isNaN(parsed.getTime())) {
          throw new AppException(
            ErrorCodes.VALIDATION_ERROR,
            '지급일 형식이 올바르지 않습니다. YYYY-MM-DD 로 입력해 주세요.',
            HttpStatus.BAD_REQUEST,
            { employeeId: line.employeeId, paymentDate: line.paymentDate },
          );
        }
        paymentDate = parsed;
      }

      const shouldUpdateMaster = line.updateMaster !== false;

      await this.prisma.$transaction(async (tx) => {
        await tx.monthlyPayrollSnapshot.update({
          where: { id: existing.id },
          data: {
            grossSalary: line.grossSalary,
            nonTaxableAmount: line.nonTaxableAmount,
            taxableSalary,
            withholdingTax: withholdingTax!,
            localTax: localTax!,
            isTaxOverridden,
            taxTableVersion,
            paymentStatus: line.paymentStatus,
            paymentDate,
            ...insuranceFields,
          },
        });

        if (shouldUpdateMaster) {
          await tx.employee.update({
            where: { id: employee.id },
            data: {
              baseSalary: line.grossSalary,
              defaultNonTaxableMeal: line.nonTaxableAmount,
              setupSavedAt: new Date(),
            },
          });
        }
      });
    }

    return this.getSnapshots(corporationId, actorUserId, dto.year, dto.month);
  }

  async confirmSnapshots(
    corporationId: string,
    actorUserId: string,
    year: number,
    month: number,
  ) {
    return this.confirmMonthly(corporationId, actorUserId, year, month);
  }

  async confirmMonthly(
    corporationId: string,
    actorUserId: string,
    year: number,
    month: number,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    await this.assertPayrollSetupComplete(corporationId);

    const employees = await this.listActiveEmployeesForMonth(
      corporationId,
      year,
      month,
    );
    if (employees.length === 0) {
      throw new AppException(
        ErrorCodes.PAYROLL_NO_ACTIVE_EMPLOYEES,
        '급여 대상 직원이 없습니다.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    const snapshots = await this.prisma.monthlyPayrollSnapshot.findMany({
      where: { corporationId, year, month },
    });
    const snapshotMap = new Map(snapshots.map((s) => [s.employeeId, s]));

    for (const employee of employees) {
      const snap = snapshotMap.get(employee.id);
      if (!snap) {
        throw new AppException(
          ErrorCodes.PAYROLL_SNAPSHOT_NOT_FOUND,
          '급여 스냅샷이 없습니다. 원천세 신고 화면에서 먼저 준비해 주세요.',
          HttpStatus.NOT_FOUND,
          { employeeId: employee.id, year, month },
        );
      }
      if (snap.grossSalary <= 0) {
        throw new AppException(
          ErrorCodes.VALIDATION_ERROR,
          `${employee.name} 님의 이번 달 급여를 확인해 주세요.`,
          HttpStatus.BAD_REQUEST,
          { employeeId: employee.id },
        );
      }
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.monthlyPayrollSnapshot.updateMany({
        where: {
          corporationId,
          year,
          month,
          employeeId: { in: employees.map((e) => e.id) },
        },
        data: {
          confirmed: true,
          confirmedAt: now,
          confirmedByUserId: actorUserId,
        },
      });

      const confirmedSnapshots = await tx.monthlyPayrollSnapshot.findMany({
        where: {
          corporationId,
          year,
          month,
          employeeId: { in: employees.map((e) => e.id) },
        },
      });

      const resignedIds = employees
        .filter((e) => isEmployeeResignedInMonth(e, year, month))
        .map((e) => e.id);

      let priorByEmployee = new Map<string, typeof confirmedSnapshots>();
      if (resignedIds.length > 0) {
        const priorSnaps = await tx.monthlyPayrollSnapshot.findMany({
          where: {
            corporationId,
            year,
            month: { lt: month },
            employeeId: { in: resignedIds },
            confirmed: true,
          },
        });
        priorByEmployee = priorSnaps.reduce((map, snap) => {
          const list = map.get(snap.employeeId) ?? [];
          list.push(snap);
          map.set(snap.employeeId, list);
          return map;
        }, new Map<string, typeof priorSnaps>());
      }

      const hometaxBreakdown = this.hometaxBreakdownService.buildFromSnapshots(
        year,
        month,
        employees,
        confirmedSnapshots,
        priorByEmployee,
      );

      const totals = confirmedSnapshots.reduce(
        (acc, s) => ({
          totalGross: acc.totalGross + s.grossSalary,
          totalNonTaxable: acc.totalNonTaxable + s.nonTaxableAmount,
          totalTaxable: acc.totalTaxable + s.taxableSalary,
          withholdingTax: acc.withholdingTax + s.withholdingTax,
          localTax: acc.localTax + s.localTax,
          taxTableVersion: s.taxTableVersion,
        }),
        {
          totalGross: 0,
          totalNonTaxable: 0,
          totalTaxable: 0,
          withholdingTax: 0,
          localTax: 0,
          taxTableVersion: confirmedSnapshots[0]?.taxTableVersion ?? '2024-03-01',
        },
      );

      await tx.withholdingTaxFiling.upsert({
        where: {
          corporationId_year_month: { corporationId, year, month },
        },
        create: {
          corporationId,
          year,
          month,
          monthKey: buildMonthKey(year, month),
          employeeCount: confirmedSnapshots.length,
          totalGross: totals.totalGross,
          totalNonTaxable: totals.totalNonTaxable,
          totalTaxable: totals.totalTaxable,
          withholdingTax: totals.withholdingTax,
          localTax: totals.localTax,
          totalPayment: totals.withholdingTax + totals.localTax,
          taxTableVersion: totals.taxTableVersion,
          hometaxBreakdown: hometaxBreakdown as object,
          status: WithholdingTaxFilingStatus.READY,
          confirmedAt: now,
        },
        update: {
          employeeCount: confirmedSnapshots.length,
          totalGross: totals.totalGross,
          totalNonTaxable: totals.totalNonTaxable,
          totalTaxable: totals.totalTaxable,
          withholdingTax: totals.withholdingTax,
          localTax: totals.localTax,
          totalPayment: totals.withholdingTax + totals.localTax,
          taxTableVersion: totals.taxTableVersion,
          hometaxBreakdown: hometaxBreakdown as object,
          status: WithholdingTaxFilingStatus.READY,
          confirmedAt: now,
        },
      });
    });

    return this.getSnapshots(corporationId, actorUserId, year, month);
  }

  async reopenSnapshots(
    corporationId: string,
    actorUserId: string,
    year: number,
    month: number,
  ) {
    return this.reopenMonthly(corporationId, actorUserId, year, month);
  }

  async reopenMonthly(
    corporationId: string,
    actorUserId: string,
    year: number,
    month: number,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    await assertPayrollReopenAllowed(this.prisma, corporationId, year, month);

    await this.prisma.$transaction(async (tx) => {
      await this.payrollJournal.deleteOnReopen(tx, corporationId, year, month);

      await tx.monthlyPayrollSnapshot.updateMany({
        where: { corporationId, year, month },
        data: {
          confirmed: false,
          confirmedAt: null,
          confirmedByUserId: null,
        },
      });

      await tx.withholdingTaxFiling.updateMany({
        where: { corporationId, year, month },
        data: {
          status: WithholdingTaxFilingStatus.DRAFT,
          filedAt: null,
          filedByUserId: null,
        },
      });
    });

    return this.getSnapshots(corporationId, actorUserId, year, month);
  }

  private async assertPayrollSetupComplete(corporationId: string) {
    const employees = await this.listActiveEmployeesForSetup(corporationId);
    const evaluated = evaluateSetupStatus(employees);
    if (evaluated.status !== 'SETUP_DONE') {
      throw new AppException(
        ErrorCodes.PAYROLL_SETUP_INCOMPLETE,
        '급여·4대보험 기초자료를 먼저 등록해 주세요.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        { incompleteEmployees: evaluated.incompleteEmployees },
      );
    }
  }

  private resolveFlowStep(
    activeEmployeeCount: number,
    lines: PayrollSnapshotLineResponse[],
    allConfirmed: boolean,
  ): PayrollSnapshotFlowStep {
    if (allConfirmed) {
      return 'READY';
    }
    if (lines.length === 0 || lines.length < activeEmployeeCount) {
      return 'NEED_PREPARE';
    }
    return 'CONFIRM_SAME';
  }

  private buildSnapshotFieldsFromMaster(
    employee: Employee,
    year: number,
    month: number,
    workersCompRate: number,
    prior?: MonthlyPayrollSnapshot | null,
  ): Pick<
    MonthlyPayrollSnapshot,
    | 'grossSalary'
    | 'nonTaxableAmount'
    | 'taxableSalary'
    | 'withholdingTax'
    | 'localTax'
    | 'isTaxOverridden'
    | 'taxTableVersion'
    | 'insuranceBaseSalary'
    | 'nationalPensionEmployee'
    | 'healthInsuranceEmployee'
    | 'longTermCareEmployee'
    | 'employmentInsuranceEmployee'
    | 'insuranceEmployeeTotal'
    | 'nationalPensionEmployer'
    | 'healthInsuranceEmployer'
    | 'longTermCareEmployer'
    | 'employmentInsuranceEmployer'
    | 'workersCompEmployer'
    | 'insuranceEmployerTotal'
    | 'netPay'
    | 'insuranceRateVersion'
    | 'isInsuranceOverridden'
    | 'paymentStatus'
    | 'paymentDate'
    | 'confirmed'
  > {
    const grossSalary = employee.baseSalary ?? 0;
    const nonTaxableAmount = employee.defaultNonTaxableMeal;
    const taxableSalary = calculateTaxableSalary(grossSalary, nonTaxableAmount);
    const tax = calculateSimplifiedWithholdingTax({
      taxableSalary,
      dependentFamilyCount: employee.dependentFamilyCount,
      childrenUnder20Count: employee.childrenUnder20Count,
      attributionYear: year,
      attributionMonth: month,
    });

    const insuranceFields =
      prior?.isInsuranceOverridden === true
        ? {
            insuranceBaseSalary: prior.insuranceBaseSalary,
            nationalPensionEmployee: prior.nationalPensionEmployee,
            healthInsuranceEmployee: prior.healthInsuranceEmployee,
            longTermCareEmployee: prior.longTermCareEmployee,
            employmentInsuranceEmployee: prior.employmentInsuranceEmployee,
            insuranceEmployeeTotal: prior.insuranceEmployeeTotal,
            nationalPensionEmployer: prior.nationalPensionEmployer,
            healthInsuranceEmployer: prior.healthInsuranceEmployer,
            longTermCareEmployer: prior.longTermCareEmployer,
            employmentInsuranceEmployer: prior.employmentInsuranceEmployer,
            workersCompEmployer: prior.workersCompEmployer,
            insuranceEmployerTotal: prior.insuranceEmployerTotal,
            insuranceRateVersion: prior.insuranceRateVersion,
            isInsuranceOverridden: true as const,
            netPay: calculateNetPay({
              grossSalary,
              insuranceEmployeeTotal: prior.insuranceEmployeeTotal,
              withholdingTax: tax.withholdingTax,
              localTax: tax.localTax,
            }),
          }
        : this.buildInsuranceFields(
            employee,
            grossSalary,
            year,
            month,
            workersCompRate,
            tax.withholdingTax,
            tax.localTax,
          );

    return {
      grossSalary,
      nonTaxableAmount,
      taxableSalary,
      withholdingTax: tax.withholdingTax,
      localTax: tax.localTax,
      isTaxOverridden: false,
      taxTableVersion: tax.taxTableVersion,
      ...insuranceFields,
      paymentStatus: PayrollPaymentStatus.ACCRUED_UNPAID,
      paymentDate: null,
      confirmed: false,
    };
  }

  private buildInsuranceFields(
    employee: Employee,
    insuranceBaseSalary: number,
    year: number,
    month: number,
    workersCompRate: number,
    withholdingTax: number,
    localTax: number,
  ): Pick<
    MonthlyPayrollSnapshot,
    | 'insuranceBaseSalary'
    | 'nationalPensionEmployee'
    | 'healthInsuranceEmployee'
    | 'longTermCareEmployee'
    | 'employmentInsuranceEmployee'
    | 'insuranceEmployeeTotal'
    | 'nationalPensionEmployer'
    | 'healthInsuranceEmployer'
    | 'longTermCareEmployer'
    | 'employmentInsuranceEmployer'
    | 'workersCompEmployer'
    | 'insuranceEmployerTotal'
    | 'netPay'
    | 'insuranceRateVersion'
    | 'isInsuranceOverridden'
  > {
    const insurance = calculateInsurancePremiums({
      insuranceBaseSalary,
      insuranceEnrolled: resolveInsuranceEnrolled(employee),
      workersCompRate,
      attributionYear: year,
      attributionMonth: month,
    });

    return {
      insuranceBaseSalary: insurance.insuranceBaseSalary,
      nationalPensionEmployee: insurance.nationalPensionEmployee,
      healthInsuranceEmployee: insurance.healthInsuranceEmployee,
      longTermCareEmployee: insurance.longTermCareEmployee,
      employmentInsuranceEmployee: insurance.employmentInsuranceEmployee,
      insuranceEmployeeTotal: insurance.insuranceEmployeeTotal,
      nationalPensionEmployer: insurance.nationalPensionEmployer,
      healthInsuranceEmployer: insurance.healthInsuranceEmployer,
      longTermCareEmployer: insurance.longTermCareEmployer,
      employmentInsuranceEmployer: insurance.employmentInsuranceEmployer,
      workersCompEmployer: insurance.workersCompEmployer,
      insuranceEmployerTotal: insurance.insuranceEmployerTotal,
      insuranceRateVersion: insurance.insuranceRateVersion,
      isInsuranceOverridden: false,
      netPay: calculateNetPay({
        grossSalary: insuranceBaseSalary,
        insuranceEmployeeTotal: insurance.insuranceEmployeeTotal,
        withholdingTax,
        localTax,
      }),
    };
  }

  private computeMasterInsuranceTotals(
    employee: Employee,
    year: number,
    month: number,
    workersCompRate: number,
  ): {
    insuranceEmployeeTotal: number;
    insuranceEmployerTotal: number;
  } {
    const insurance = calculateInsurancePremiums({
      insuranceBaseSalary: employee.baseSalary ?? 0,
      insuranceEnrolled: resolveInsuranceEnrolled(employee),
      workersCompRate,
      attributionYear: year,
      attributionMonth: month,
    });
    return {
      insuranceEmployeeTotal: insurance.insuranceEmployeeTotal,
      insuranceEmployerTotal: insurance.insuranceEmployerTotal,
    };
  }

  private async listActiveEmployeesForSetup(
    corporationId: string,
  ): Promise<Employee[]> {
    return this.prisma.employee.findMany({
      where: { corporationId, isActive: true },
      orderBy: [{ isRepresentative: 'desc' }, { createdAt: 'asc' }],
    });
  }

  private async listActiveEmployeesForMonth(
    corporationId: string,
    year: number,
    month: number,
  ): Promise<Employee[]> {
    const employees = await this.prisma.employee.findMany({
      where: { corporationId },
      orderBy: [{ isRepresentative: 'desc' }, { createdAt: 'asc' }],
    });
    return employees.filter((e) => isEmployeeActiveInMonth(e, year, month));
  }

  private toLineResponse(
    employee: Employee,
    snapshot: MonthlyPayrollSnapshot,
    year: number,
    month: number,
    workersCompRate: number,
  ): PayrollSnapshotLineResponse {
    const masterGross = employee.baseSalary ?? 0;
    const masterNonTaxable = employee.defaultNonTaxableMeal;
    const masterInsurance = this.computeMasterInsuranceTotals(
      employee,
      year,
      month,
      workersCompRate,
    );
    const enrolled = resolveInsuranceEnrolled(employee);
    return {
      employeeId: employee.id,
      employeeName: employee.name,
      isRepresentative: employee.isRepresentative,
      grossSalary: snapshot.grossSalary,
      nonTaxableAmount: snapshot.nonTaxableAmount,
      taxableSalary: snapshot.taxableSalary,
      withholdingTax: snapshot.withholdingTax,
      localTax: snapshot.localTax,
      isTaxOverridden: snapshot.isTaxOverridden,
      taxTableVersion: snapshot.taxTableVersion,
      paymentStatus: snapshot.paymentStatus,
      paymentDate: snapshot.paymentDate
        ? snapshot.paymentDate.toISOString().slice(0, 10)
        : null,
      confirmed: snapshot.confirmed,
      dependentFamilyCount: employee.dependentFamilyCount,
      childrenUnder20Count: employee.childrenUnder20Count,
      insuranceApplied: employee.insuranceApplied,
      insuranceEnrolled: enrolled,
      insuranceBaseSalary: snapshot.insuranceBaseSalary,
      nationalPensionEmployee: snapshot.nationalPensionEmployee,
      healthInsuranceEmployee: snapshot.healthInsuranceEmployee,
      longTermCareEmployee: snapshot.longTermCareEmployee,
      employmentInsuranceEmployee: snapshot.employmentInsuranceEmployee,
      insuranceEmployeeTotal: snapshot.insuranceEmployeeTotal,
      nationalPensionEmployer: snapshot.nationalPensionEmployer,
      healthInsuranceEmployer: snapshot.healthInsuranceEmployer,
      longTermCareEmployer: snapshot.longTermCareEmployer,
      employmentInsuranceEmployer: snapshot.employmentInsuranceEmployer,
      workersCompEmployer: snapshot.workersCompEmployer,
      insuranceEmployerTotal: snapshot.insuranceEmployerTotal,
      netPay: snapshot.netPay,
      insuranceRateVersion: snapshot.insuranceRateVersion,
      isInsuranceOverridden: snapshot.isInsuranceOverridden,
      differsFromMaster:
        snapshot.grossSalary !== masterGross ||
        snapshot.nonTaxableAmount !== masterNonTaxable,
      differsFromMasterInsurance:
        snapshot.insuranceBaseSalary !== masterGross ||
        snapshot.insuranceEmployeeTotal !==
          masterInsurance.insuranceEmployeeTotal ||
        snapshot.insuranceEmployerTotal !==
          masterInsurance.insuranceEmployerTotal,
    };
  }
}
