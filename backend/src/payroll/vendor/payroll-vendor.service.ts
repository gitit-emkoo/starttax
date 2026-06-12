import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma, Vendor, VendorSource } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  PAYROLL_SYSTEM_VENDOR_DEFS,
  PAYROLL_SYSTEM_VENDOR_KEYS,
  buildLocalTaxVendorAliases,
  buildLocalTaxVendorTradeName,
  employeeVendorBusinessNumber,
} from './payroll-vendor.constants';

type PrismaTx = Prisma.TransactionClient;

@Injectable()
export class PayrollVendorService {
  constructor(private readonly prisma: PrismaService) {}

  async seedSystemVendorsOnCompanyCreate(
    tx: PrismaTx,
    corporationId: string,
    localTaxSigungu: string,
  ): Promise<void> {
    const authority = buildLocalTaxVendorTradeName(localTaxSigungu);
    if (!authority) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        '지방세 관할 시/군/구를 선택해 주세요.',
        HttpStatus.BAD_REQUEST,
        { field: 'localTaxSigungu' },
      );
    }

    for (const key of PAYROLL_SYSTEM_VENDOR_KEYS) {
      const def = PAYROLL_SYSTEM_VENDOR_DEFS[key];
      const tradeName =
        key === 'LOCAL_TAX' ? authority : def.tradeName;
      const aliases =
        key === 'LOCAL_TAX'
          ? buildLocalTaxVendorAliases(authority)
          : def.aliases;

      await this.upsertPayrollVendor(tx, {
        corporationId,
        businessNumber: def.businessNumber,
        tradeName,
        aliases,
        source: VendorSource.PAYROLL_SYSTEM,
      });
    }
  }

  async ensureEmployeeVendor(
    tx: PrismaTx,
    employee: { id: string; corporationId: string; name: string; vendorId: string | null },
  ): Promise<Vendor> {
    const tradeName = employee.name.trim() || '직원';
    const businessNumber = employeeVendorBusinessNumber(employee.id);

    if (employee.vendorId) {
      const linked = await tx.vendor.findUnique({
        where: { id: employee.vendorId },
      });
      if (linked) {
        if (linked.tradeName !== tradeName) {
          return tx.vendor.update({
            where: { id: linked.id },
            data: {
              tradeName,
              aliases: linked.aliases.includes(tradeName)
                ? linked.aliases
                : [...linked.aliases, tradeName],
            },
          });
        }
        return linked;
      }
    }

    const vendor = await this.upsertPayrollVendor(tx, {
      corporationId: employee.corporationId,
      businessNumber,
      tradeName,
      aliases: [],
      source: VendorSource.PAYROLL_EMPLOYEE,
    });

    if (!employee.vendorId) {
      await tx.employee.update({
        where: { id: employee.id },
        data: { vendorId: vendor.id },
      });
    }

    return vendor;
  }

  async resolveSystemVendors(
    tx: PrismaTx,
    corporationId: string,
  ): Promise<{
    nps: Vendor;
    nhis: Vendor;
    comwel: Vendor;
    nts: Vendor;
    localTax: Vendor;
  }> {
    const keys = PAYROLL_SYSTEM_VENDOR_KEYS.map(
      (k) => PAYROLL_SYSTEM_VENDOR_DEFS[k].businessNumber,
    );
    const vendors = await tx.vendor.findMany({
      where: { corporationId, businessNumber: { in: keys } },
    });
    const byBn = new Map(vendors.map((v) => [v.businessNumber, v]));

    const pick = (bn: string, label: string) => {
      const v = byBn.get(bn);
      if (!v) {
        throw new AppException(
          ErrorCodes.VALIDATION_ERROR,
          `급여 시스템 거래처(${label})가 없습니다. 회사 설정을 확인해 주세요.`,
          HttpStatus.UNPROCESSABLE_ENTITY,
          { businessNumber: bn },
        );
      }
      return v;
    };

    return {
      nps: pick(PAYROLL_SYSTEM_VENDOR_DEFS.NPS.businessNumber, '국민연금공단'),
      nhis: pick(PAYROLL_SYSTEM_VENDOR_DEFS.NHIS.businessNumber, '국민건강보험공단'),
      comwel: pick(PAYROLL_SYSTEM_VENDOR_DEFS.COMWEL.businessNumber, '근로복지공단'),
      nts: pick(PAYROLL_SYSTEM_VENDOR_DEFS.NTS.businessNumber, '국세청'),
      localTax: pick(PAYROLL_SYSTEM_VENDOR_DEFS.LOCAL_TAX.businessNumber, '지방세'),
    };
  }

  private async upsertPayrollVendor(
    tx: PrismaTx,
    params: {
      corporationId: string;
      businessNumber: string;
      tradeName: string;
      aliases: string[];
      source: VendorSource;
    },
  ): Promise<Vendor> {
    const existing = await tx.vendor.findUnique({
      where: {
        corporationId_businessNumber: {
          corporationId: params.corporationId,
          businessNumber: params.businessNumber,
        },
      },
    });

    if (existing) {
      const aliases = new Set([...existing.aliases, ...params.aliases]);
      return tx.vendor.update({
        where: { id: existing.id },
        data: {
          tradeName: params.tradeName || existing.tradeName,
          aliases: [...aliases],
          source: params.source,
        },
      });
    }

    return tx.vendor.create({
      data: {
        corporationId: params.corporationId,
        businessNumber: params.businessNumber,
        tradeName: params.tradeName,
        aliases: params.aliases,
        source: params.source,
      },
    });
  }
}
