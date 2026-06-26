import { Injectable } from '@nestjs/common';
import { Prisma, TransactionSourceType, Vendor, VendorSource } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { normalizeBusinessNumber } from './business-number.util';

type PrismaTx = Prisma.TransactionClient;

export function vendorSourceFromTransactionSource(
  sourceType: TransactionSourceType,
): VendorSource {
  switch (sourceType) {
    case TransactionSourceType.HOMETAX_EXCEL:
      return VendorSource.HOMETAX_EXCEL;
    case TransactionSourceType.CASH_RECEIPT:
      return VendorSource.HOMETAX_EXCEL;
    case TransactionSourceType.TAX_INVOICE:
      return VendorSource.TAX_INVOICE;
    default:
      return VendorSource.MANUAL_REVIEW;
  }
}

@Injectable()
export class VendorService {
  constructor(private readonly prisma: PrismaService) {}

  async upsertByBusinessNumber(
    tx: PrismaTx,
    params: {
      corporationId: string;
      businessNumber: string;
      tradeName: string;
      representativeName?: string | null;
      source: VendorSource;
    },
  ): Promise<Vendor> {
    const normalized = normalizeBusinessNumber(params.businessNumber);
    if (!normalized) {
      throw new Error('INVALID_BUSINESS_NUMBER');
    }

    const tradeName = params.tradeName.trim() || '미확인 거래처';
    const now = new Date();

    const existing = await tx.vendor.findUnique({
      where: {
        corporationId_businessNumber: {
          corporationId: params.corporationId,
          businessNumber: normalized,
        },
      },
    });

    if (existing) {
      const aliases = new Set(existing.aliases);
      if (tradeName !== existing.tradeName) {
        aliases.add(tradeName);
      }
      const rep = params.representativeName?.trim();
      if (
        rep &&
        rep.length >= 2 &&
        rep !== existing.tradeName &&
        rep !== tradeName
      ) {
        aliases.add(rep);
      }

      return tx.vendor.update({
        where: { id: existing.id },
        data: {
          tradeName: existing.tradeName || tradeName,
          aliases: [...aliases],
          lastMatchedAt: now,
        },
      });
    }

    const createAliases: string[] = [];
    const rep = params.representativeName?.trim();
    if (
      rep &&
      rep.length >= 2 &&
      rep !== tradeName
    ) {
      createAliases.push(rep);
    }

    return tx.vendor.create({
      data: {
        corporationId: params.corporationId,
        businessNumber: normalized,
        tradeName,
        aliases: createAliases,
        source: params.source,
        lastMatchedAt: now,
      },
    });
  }
}
