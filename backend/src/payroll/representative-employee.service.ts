import { Injectable } from '@nestjs/common';
import { Employee, Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';

const DEFAULT_REPRESENTATIVE_NAME = '대표';

@Injectable()
export class RepresentativeEmployeeService {
  constructor(private readonly prisma: PrismaService) {}

  async ensureRepresentativeEmployee(
    corporationId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<Employee> {
    const db = tx ?? this.prisma;

    const existing = await db.employee.findFirst({
      where: { corporationId, isRepresentative: true },
      orderBy: { createdAt: 'asc' },
    });
    if (existing) return existing;

    const anyEmployee = await db.employee.findFirst({
      where: { corporationId },
      orderBy: { createdAt: 'asc' },
    });
    if (anyEmployee) return anyEmployee;

    return db.employee.create({
      data: {
        corporationId,
        name: DEFAULT_REPRESENTATIVE_NAME,
        isRepresentative: true,
        dependentFamilyCount: 1,
        defaultNonTaxableMeal: 0,
      },
    });
  }

  async createRepresentativeOnCompanyCreate(
    corporationId: string,
    representativeName: string | undefined,
    tx: Prisma.TransactionClient,
  ): Promise<Employee> {
    return tx.employee.create({
      data: {
        corporationId,
        name: representativeName?.trim() || DEFAULT_REPRESENTATIVE_NAME,
        isRepresentative: true,
        dependentFamilyCount: 1,
        defaultNonTaxableMeal: 0,
      },
    });
  }
}
