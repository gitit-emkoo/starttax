import { Injectable } from '@nestjs/common';
import {
  MonthClosingReadinessStatus,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import type { ReadinessReason } from './closing-readiness.codes';

@Injectable()
export class ClosingAuditService {
  constructor(private readonly prisma: PrismaService) {}

  async recordStatusChange(params: {
    corporationId: string;
    year: number;
    month: number;
    monthKey: string;
    readinessStatus: MonthClosingReadinessStatus;
    previousReadinessStatus: MonthClosingReadinessStatus | null;
    reasons: ReadinessReason[];
    resolverUserId?: string;
  }): Promise<void> {
    const { reasons, previousReadinessStatus, readinessStatus } = params;

    if (
      previousReadinessStatus !== null &&
      previousReadinessStatus === readinessStatus
    ) {
      return;
    }

    const primary = reasons[0];
    await this.prisma.closingAudit.create({
      data: {
        corporationId: params.corporationId,
        year: params.year,
        month: params.month,
        monthKey: params.monthKey,
        readinessStatus,
        previousReadinessStatus: previousReadinessStatus ?? undefined,
        triggeredRule: primary?.code ?? readinessStatus,
        triggeredEntityType: 'CorporationMonthClosing',
        description: primary?.message ?? `readiness=${readinessStatus}`,
        resolverUserId: params.resolverUserId,
        metadata: {
          reasons: reasons.slice(0, 5),
        } as unknown as Prisma.InputJsonValue,
      },
    });
  }

  async recordRuleHits(params: {
    corporationId: string;
    year: number;
    month: number;
    monthKey: string;
    readinessStatus: MonthClosingReadinessStatus;
    reasons: ReadinessReason[];
  }): Promise<void> {
    for (const reason of params.reasons.slice(0, 5)) {
      await this.prisma.closingAudit.create({
        data: {
          corporationId: params.corporationId,
          year: params.year,
          month: params.month,
          monthKey: params.monthKey,
          readinessStatus: params.readinessStatus,
          triggeredRule: reason.code,
          triggeredEntityType:
            reason.transactionIds?.length ? 'TransactionRaw' : 'JournalEntry',
          triggeredEntityId:
            reason.transactionIds?.[0] ?? reason.journalEntryIds?.[0],
          description: reason.message,
          metadata: {
            count: reason.count,
            transactionIds: reason.transactionIds,
            journalEntryIds: reason.journalEntryIds,
          } as unknown as Prisma.InputJsonValue,
        },
      });
    }
  }
}
