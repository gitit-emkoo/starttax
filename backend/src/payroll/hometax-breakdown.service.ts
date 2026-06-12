import { Injectable } from '@nestjs/common';
import { Employee, MonthlyPayrollSnapshot } from '@prisma/client';
import {
  HometaxBreakdown,
  HometaxA02Line,
} from './hometax-breakdown.types';
import { computeHometaxPaymentColumns } from './hometax-payment-columns.util';
import { calculateMidtermResignationSettlement } from './midterm-resignation/midterm-resignation-calculator';
import {
  isEmployeeActiveInMonth,
  isEmployeeResignedInMonth,
} from './payroll-month.util';

@Injectable()
export class HometaxBreakdownService {
  buildFromSnapshots(
    year: number,
    month: number,
    employees: Employee[],
    snapshots: MonthlyPayrollSnapshot[],
    priorSnapshotsByEmployee: Map<string, MonthlyPayrollSnapshot[]>,
  ): HometaxBreakdown {
    const snapshotByEmployee = new Map(
      snapshots.map((s) => [s.employeeId, s]),
    );

    let a01Gross = 0;
    let a01Withholding = 0;
    let a01Local = 0;
    let a01Count = 0;

    const a02Lines: HometaxA02Line[] = [];

    for (const employee of employees) {
      const snap = snapshotByEmployee.get(employee.id);
      if (!snap) continue;

      a01Count += 1;
      a01Gross += snap.grossSalary;
      a01Withholding += snap.withholdingTax;
      a01Local += snap.localTax;

      if (!isEmployeeResignedInMonth(employee, year, month)) {
        continue;
      }

      const ytdSnaps = this.collectYtdSnapshots(
        employee,
        year,
        month,
        priorSnapshotsByEmployee.get(employee.id) ?? [],
        snap,
      );

      const ytdGross = ytdSnaps.reduce((sum, s) => sum + s.grossSalary, 0);
      const ytdTaxable = ytdSnaps.reduce((sum, s) => sum + s.taxableSalary, 0);
      const ytdWithheld = ytdSnaps.reduce((sum, s) => sum + s.withholdingTax, 0);
      const ytdLocalWithheld = ytdSnaps.reduce((sum, s) => sum + s.localTax, 0);

      const settlement = calculateMidtermResignationSettlement({
        ytdTaxableSalary: ytdTaxable,
        ytdWithholdingTax: ytdWithheld,
        ytdLocalTax: ytdLocalWithheld,
        dependentFamilyCount: employee.dependentFamilyCount,
        childrenUnder20Count: employee.childrenUnder20Count,
        attributionYear: year,
      });

      a02Lines.push({
        employeeId: employee.id,
        employeeName: employee.name,
        ytdGross,
        ytdTaxable,
        ytdWithheld,
        ytdLocalWithheld,
        determinedTax: settlement.determinedTax,
        determinedLocalTax: settlement.determinedLocalTax,
        adjustmentTax: settlement.adjustmentWithholdingTax,
        adjustmentLocalTax: settlement.adjustmentLocalTax,
      });
    }

    const a02Withholding = a02Lines.reduce((sum, l) => sum + l.adjustmentTax, 0);
    const a02Local = a02Lines.reduce((sum, l) => sum + l.adjustmentLocalTax, 0);
    const a02Gross = a02Lines.reduce((sum, l) => sum + l.ytdGross, 0);

    const paymentColumns = computeHometaxPaymentColumns({
      a01WithholdingTax: a01Withholding,
      a01LocalTax: a01Local,
      a02WithholdingTax: a02Withholding,
      a02LocalTax: a02Local,
    });

    return {
      a01: {
        employeeCount: a01Count,
        totalGross: a01Gross,
        withholdingTax: a01Withholding,
        monthlyRefundOffset: paymentColumns.a01.monthlyRefundOffset,
        netTax: paymentColumns.a01.netTax,
        localTax: a01Local,
        localMonthlyRefundOffset: paymentColumns.a01.localMonthlyRefundOffset,
        localNetTax: paymentColumns.a01.localNetTax,
      },
      a02: {
        employeeCount: a02Lines.length,
        totalGross: a02Gross,
        withholdingTax: a02Withholding,
        monthlyRefundOffset: paymentColumns.a02.monthlyRefundOffset,
        netTax: paymentColumns.a02.netTax,
        localTax: a02Local,
        localMonthlyRefundOffset: paymentColumns.a02.localMonthlyRefundOffset,
        localNetTax: paymentColumns.a02.localNetTax,
        lines: a02Lines,
      },
      a10: {
        withholdingTax: paymentColumns.a10.collectedTax,
        monthlyRefundOffset: paymentColumns.a10.monthlyRefundOffset,
        netTax: paymentColumns.a10.netTax,
        localTax: paymentColumns.a10.localCollectedTax,
        localMonthlyRefundOffset: paymentColumns.a10.localMonthlyRefundOffset,
        localNetTax: paymentColumns.a10.localNetTax,
      },
      payment: paymentColumns.payment,
    };
  }

  private collectYtdSnapshots(
    employee: Employee,
    year: number,
    month: number,
    priorConfirmed: MonthlyPayrollSnapshot[],
    currentSnap: MonthlyPayrollSnapshot,
  ): MonthlyPayrollSnapshot[] {
    const inYear = priorConfirmed.filter(
      (s) =>
        s.year === year &&
        s.month < month &&
        s.confirmed &&
        isEmployeeActiveInMonth(employee, s.year, s.month),
    );
    return [...inYear, currentSnap];
  }
}
