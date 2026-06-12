/**
 * migration 전 스냅샷(insuranceRateVersion='') 4대보험·실지급 재계산
 * 사용: node scripts/backfill-insurance-snapshots.mjs [--corp=303] [--dry-run]
 */
import { PrismaClient } from '@prisma/client';
import {
  calculateInsurancePremiums,
  calculateNetPay,
} from '../dist/payroll/insurance/insurance-calculator.js';
import { resolveInsuranceEnrolled } from '../dist/payroll/insurance/insurance-enrolled.util.js';

const prisma = new PrismaClient();
const dryRun = process.argv.includes('--dry-run');
const corpArg = process.argv.find((a) => a.startsWith('--corp='));
const corpFilter = corpArg?.split('=')[1];

async function main() {
  const corps = corpFilter
    ? await prisma.corporation.findMany({
        where: { name: { contains: corpFilter } },
      })
    : await prisma.corporation.findMany();

  let updated = 0;
  for (const corp of corps) {
    const snaps = await prisma.monthlyPayrollSnapshot.findMany({
      where: {
        corporationId: corp.id,
        OR: [{ insuranceRateVersion: '' }, { insuranceEmployeeTotal: 0 }],
      },
      include: { employee: true },
    });

    for (const snap of snaps) {
      const enrolled = resolveInsuranceEnrolled(snap.employee);
      if (snap.isInsuranceOverridden) continue;

      const insurance = calculateInsurancePremiums({
        insuranceBaseSalary: snap.grossSalary,
        insuranceEnrolled: enrolled,
        workersCompRate: corp.workersCompRate,
        attributionYear: snap.year,
        attributionMonth: snap.month,
      });

      const netPay = calculateNetPay({
        grossSalary: snap.grossSalary,
        insuranceEmployeeTotal: insurance.insuranceEmployeeTotal,
        withholdingTax: snap.withholdingTax,
        localTax: snap.localTax,
      });

      if (
        snap.insuranceEmployeeTotal === insurance.insuranceEmployeeTotal &&
        snap.netPay === netPay &&
        snap.insuranceRateVersion === insurance.insuranceRateVersion
      ) {
        continue;
      }

      console.log(
        `[${corp.name}] ${snap.year}-${snap.month} ${snap.employee.name}: 공제 ${snap.insuranceEmployeeTotal} → ${insurance.insuranceEmployeeTotal}, 실지급 ${snap.netPay} → ${netPay}`,
      );

      if (!dryRun) {
        await prisma.monthlyPayrollSnapshot.update({
          where: { id: snap.id },
          data: {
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
            netPay,
          },
        });
      }
      updated += 1;
    }
  }

  console.log(
    dryRun
      ? `\n(dry-run) ${updated}건 갱신 대상`
      : `\n완료: ${updated}건 갱신`,
  );
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
