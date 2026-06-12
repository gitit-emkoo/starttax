import { HttpStatus, Injectable } from '@nestjs/common';
import { InsuranceEnrolled, WithholdingTaxFilingStatus } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { PrismaService } from '../common/prisma/prisma.service';
import { CorporationAccessService } from '../common/corporation/corporation-access.service';
import { buildMonthKey } from '../closing/closing-month.util';
import { defaultInsuranceEnrolledForCreate } from '../payroll/insurance/insurance-enrolled.util';
import { PayrollVendorService } from '../payroll/vendor/payroll-vendor.service';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { UpdateEmployeeDto } from './dto/update-employee.dto';
import {
  collectTerminationMonthKeys,
  resolveEmployeeSetupSection,
} from './employee-setup.util';

export type EmployeeListItem = Awaited<
  ReturnType<EmployeesService['list']>
>[number];

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly corporationAccess: CorporationAccessService,
    private readonly payrollVendor: PayrollVendorService,
  ) {}

  async list(corporationId: string, actorUserId: string) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const employees = await this.prisma.employee.findMany({
      where: { corporationId },
      orderBy: [{ isRepresentative: 'desc' }, { createdAt: 'asc' }],
    });

    const monthKeys = collectTerminationMonthKeys(employees);
    const filedMonthKeys = new Set<string>();

    if (monthKeys.length > 0) {
      const orConditions = monthKeys.map((monthKey) => {
        const [yearStr, monthStr] = monthKey.split('-');
        return {
          year: Number(yearStr),
          month: Number(monthStr),
        };
      });

      const filedFilings = await this.prisma.withholdingTaxFiling.findMany({
        where: {
          corporationId,
          status: WithholdingTaxFilingStatus.FILED,
          OR: orConditions,
        },
        select: { year: true, month: true },
      });

      for (const filing of filedFilings) {
        filedMonthKeys.add(buildMonthKey(filing.year, filing.month));
      }
    }

    return employees.map((employee) => ({
      ...employee,
      setupSection: resolveEmployeeSetupSection(employee, filedMonthKeys),
    }));
  }

  async create(
    corporationId: string,
    actorUserId: string,
    dto: CreateEmployeeDto,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    const insuranceEnrolled =
      dto.insuranceEnrolled ??
      defaultInsuranceEnrolledForCreate({
        insuranceApplied: dto.insuranceApplied,
        isRepresentative: false,
      });
    return this.prisma.$transaction(async (tx) => {
      const employee = await tx.employee.create({
        data: {
          corporationId,
          name: dto.name,
          residentType: dto.residentType ?? 'LOCAL',
          baseSalary: dto.salary,
          defaultNonTaxableMeal: dto.defaultNonTaxableMeal ?? 0,
          dependentFamilyCount: dto.dependentFamilyCount ?? 1,
          childrenUnder20Count: dto.childrenUnder20Count ?? 0,
          insuranceApplied:
            dto.insuranceApplied ?? insuranceEnrolled !== InsuranceEnrolled.NONE,
          insuranceEnrolled,
          isRepresentative: false,
          setupSavedAt: new Date(),
        },
      });

      await this.payrollVendor.ensureEmployeeVendor(tx, {
        id: employee.id,
        corporationId,
        name: employee.name,
        vendorId: employee.vendorId,
      });

      return employee;
    });
  }

  async update(
    employeeId: string,
    corporationId: string,
    actorUserId: string,
    dto: UpdateEmployeeDto,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const existing = await this.prisma.employee.findFirst({
      where: { id: employeeId, corporationId },
    });
    if (!existing) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '직원을 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { employeeId },
      );
    }

    const filedMonthKeys = await this.loadFiledMonthKeys(corporationId, [
      existing,
    ]);
    if (
      resolveEmployeeSetupSection(existing, filedMonthKeys) === 'RESIGNED'
    ) {
      throw new AppException(
        ErrorCodes.PAYROLL_MONTH_FILED,
        '퇴사월 원천세 신고가 완료된 직원은 기초자료에서 수정할 수 없습니다.',
        HttpStatus.CONFLICT,
        { employeeId },
      );
    }

    const clearingTermination =
      dto.terminatedAt !== undefined &&
      (dto.terminatedAt === null || dto.terminatedAt === '');

    const insuranceEnrolled = this.resolveInsuranceEnrolledUpdate(existing, dto);

    return this.prisma.employee.update({
      where: { id: employeeId },
      data: {
        ...(dto.name != null ? { name: dto.name.trim() } : {}),
        ...(dto.baseSalary != null ? { baseSalary: dto.baseSalary } : {}),
        ...(dto.defaultNonTaxableMeal != null
          ? { defaultNonTaxableMeal: dto.defaultNonTaxableMeal }
          : {}),
        ...(dto.dependentFamilyCount != null
          ? { dependentFamilyCount: dto.dependentFamilyCount }
          : {}),
        ...(dto.childrenUnder20Count != null
          ? { childrenUnder20Count: dto.childrenUnder20Count }
          : {}),
        ...(insuranceEnrolled != null
          ? {
              insuranceEnrolled,
              insuranceApplied: insuranceEnrolled !== InsuranceEnrolled.NONE,
            }
          : {}),
        ...(dto.isActive != null ? { isActive: dto.isActive } : {}),
        ...(clearingTermination ? { isActive: true } : {}),
        ...(dto.terminatedAt !== undefined
          ? {
              terminatedAt:
                dto.terminatedAt === null || dto.terminatedAt === ''
                  ? null
                  : new Date(dto.terminatedAt),
            }
          : {}),
        setupSavedAt: new Date(),
      },
    });
  }

  private resolveInsuranceEnrolledUpdate(
    existing: {
      isRepresentative: boolean;
      insuranceEnrolled: InsuranceEnrolled;
    },
    dto: UpdateEmployeeDto,
  ): InsuranceEnrolled | null {
    if (dto.insuranceEnrolled != null) {
      return dto.insuranceEnrolled;
    }
    if (dto.insuranceApplied != null) {
      if (!dto.insuranceApplied) {
        return InsuranceEnrolled.NONE;
      }
      return existing.isRepresentative
        ? InsuranceEnrolled.REPRESENTATIVE
        : InsuranceEnrolled.EMPLOYEE;
    }
    return null;
  }

  private async loadFiledMonthKeys(
    corporationId: string,
    employees: { terminatedAt: Date | null }[],
  ): Promise<Set<string>> {
    const monthKeys = collectTerminationMonthKeys(employees);
    const filedMonthKeys = new Set<string>();
    if (monthKeys.length === 0) {
      return filedMonthKeys;
    }

    const orConditions = monthKeys.map((monthKey) => {
      const [yearStr, monthStr] = monthKey.split('-');
      return { year: Number(yearStr), month: Number(monthStr) };
    });

    const filedFilings = await this.prisma.withholdingTaxFiling.findMany({
      where: {
        corporationId,
        status: WithholdingTaxFilingStatus.FILED,
        OR: orConditions,
      },
      select: { year: true, month: true },
    });

    for (const filing of filedFilings) {
      filedMonthKeys.add(buildMonthKey(filing.year, filing.month));
    }
    return filedMonthKeys;
  }
}
