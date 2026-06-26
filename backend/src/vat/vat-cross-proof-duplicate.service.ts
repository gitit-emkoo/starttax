import { HttpStatus, Injectable } from '@nestjs/common';
import {
  Prisma,
  TransactionStatus,
  VatFiling,
  VatFilingStatus,
} from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { PrismaService } from '../common/prisma/prisma.service';
import { parseDateOnly } from './vat-filing-period.util';
import { decimalToMoney } from './vat-transaction-row.util';
import {
  applyCrossProofResolutions,
  buildDuplicatePairKey,
  detectCrossProofDuplicates,
  type VatCrossProofDetectionRow,
} from './vat-cross-proof-duplicate.util';
import {
  VatCrossProofDuplicateAction,
  type VatCrossProofDuplicateAssessment,
  type VatCrossProofDuplicateResolution,
} from './vat-cross-proof-duplicate.types';

function dateToIsoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function parseResolutions(value: Prisma.JsonValue | null): VatCrossProofDuplicateResolution[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter(
    (item): item is VatCrossProofDuplicateResolution =>
      item != null &&
      typeof item === 'object' &&
      'pairKey' in item &&
      'action' in item,
  );
}

@Injectable()
export class VatCrossProofDuplicateService {
  constructor(private readonly prisma: PrismaService) {}

  async loadDetectionRows(
    corporationId: string,
    periodStart: string,
    periodEnd: string,
  ): Promise<VatCrossProofDetectionRow[]> {
    const rows = await this.prisma.transactionRaw.findMany({
      where: {
        corporationId,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
        transactionDate: {
          gte: parseDateOnly(periodStart),
          lte: parseDateOnly(periodEnd),
        },
      },
      select: {
        id: true,
        transactionDate: true,
        amount: true,
        vatAmount: true,
        sourceType: true,
        processingKind: true,
        vatStatus: true,
        vendorId: true,
        merchantName: true,
        vendor: {
          select: {
            tradeName: true,
            aliases: true,
          },
        },
      },
      orderBy: { transactionDate: 'asc' },
    });

    return rows.map((row) => ({
      id: row.id,
      transactionDate: dateToIsoDate(row.transactionDate),
      amount: decimalToMoney(row.amount),
      vatAmount: row.vatAmount != null ? decimalToMoney(row.vatAmount) : null,
      sourceType: row.sourceType,
      processingKind: row.processingKind,
      vatStatus: row.vatStatus,
      vendorId: row.vendorId,
      merchantName: row.merchantName,
      vendorTradeName: row.vendor?.tradeName ?? null,
      vendorAliases: row.vendor?.aliases ?? [],
    }));
  }

  async assessForFiling(filing: VatFiling): Promise<VatCrossProofDuplicateAssessment> {
    const periodStart = dateToIsoDate(filing.periodStart);
    const periodEnd = dateToIsoDate(filing.periodEnd);
    const rows = await this.loadDetectionRows(
      filing.corporationId,
      periodStart,
      periodEnd,
    );

    const candidates = detectCrossProofDuplicates(rows);
    const resolutions = parseResolutions(
      filing.duplicateResolutions as Prisma.JsonValue | null,
    );

    return applyCrossProofResolutions(candidates, resolutions);
  }

  async getExcludedCardTransactionIds(filing: VatFiling): Promise<Set<string>> {
    const assessment = await this.assessForFiling(filing);
    return new Set(assessment.excludedCardTransactionIds);
  }

  async resolveDuplicate(
    filing: VatFiling,
    actorUserId: string,
    input: {
      apTransactionId: string;
      cardTransactionId: string;
      action: VatCrossProofDuplicateAction;
    },
  ): Promise<VatCrossProofDuplicateAssessment> {
    if (filing.status === VatFilingStatus.FILED) {
      throw new AppException(
        ErrorCodes.VAT_ALREADY_FILED,
        '이미 신고 완료된 부가세 건은 중복 처리를 변경할 수 없습니다.',
        HttpStatus.CONFLICT,
        { filingId: filing.id },
      );
    }

    const assessment = await this.assessForFiling(filing);
    const pairKey = buildDuplicatePairKey(
      input.apTransactionId,
      input.cardTransactionId,
    );

    const candidate = assessment.candidates.find((item) => item.pairKey === pairKey);
    if (!candidate) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '해당 교차 중복 후보를 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { pairKey },
      );
    }

    const existing = parseResolutions(
      filing.duplicateResolutions as Prisma.JsonValue | null,
    ).filter((resolution) => resolution.pairKey !== pairKey);

    const resolution: VatCrossProofDuplicateResolution = {
      pairKey,
      apTransactionId: input.apTransactionId,
      cardTransactionId: input.cardTransactionId,
      action: input.action,
      resolvedAt: new Date().toISOString(),
      resolvedByUserId: actorUserId,
    };

    await this.prisma.vatFiling.update({
      where: { id: filing.id },
      data: {
        duplicateResolutions: [...existing, resolution] as unknown as Prisma.InputJsonValue,
      },
    });

    const refreshed = await this.prisma.vatFiling.findUniqueOrThrow({
      where: { id: filing.id },
    });

    return this.assessForFiling(refreshed);
  }
}
