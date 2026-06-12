import { Injectable } from '@nestjs/common';
import {
  GreyQuestionType,
  ParserJobStatus,
  Prisma,
  ReviewAnswerValue,
  ReviewQuestionStatus,
  TransactionAttachmentType,
  TransactionRaw,
  TransactionProcessingKind,
  TransactionStatus,
  UploadStatus,
  VatStatus,
} from '@prisma/client';
import { HttpStatus } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { CorporationAccessService } from '../common/corporation/corporation-access.service';
import { ClassificationService } from '../accounting/classification/classification.service';
import { TransactionsService } from './transactions.service';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { ReviewListQueryDto } from './dto/review-list-query.dto';
import { ReviewPatchDto, ReviewPatchAction } from './dto/review-patch.dto';
import { TransactionReviewAuditService } from './audit/transaction-review-audit.service';
import { assertAccountVatNotConflict } from '../common/validators/vat-account-conflict.validator';
import { ConfirmClassificationDto } from './dto/confirm-classification.dto';
import { formatAccountSettlementLine } from '../accounting/chart-of-accounts/settlement-display.util';
import type { ReviewBadgeKind } from './review/review-badge.util';
import { resolveReviewBadge } from './review/review-badge.util';
import {
  compareReviewListItems,
  REVIEW_LIST_DEFAULT_STATUSES,
} from './review/review-list-sort.util';
import {
  canConfirmAccountingReview,
  REVIEW_MEMO_MIN_LENGTH,
} from './review/review-confirm.policy';
import {
  isMemoBodyValid,
  isReviewMemoRequired,
} from './review/review-memo.policy';
import { parseMonthRange } from '../closing/closing-month.util';
import { ClosingReadinessService } from '../closing/closing-readiness.service';
import { VendorService, vendorSourceFromTransactionSource } from '../reconciliation/ap-occurrence/vendor.service';
import { normalizeBusinessNumber } from '../reconciliation/ap-occurrence/business-number.util';
import {
  resolveApDisplayMerchantName,
  resolveArDisplayMerchantName,
} from '../reconciliation/ap-occurrence/hometax-trade-name.util';
import { AR_OTHER_CLOSING_NOTICE } from '../reconciliation/ar-occurrence/ar-sales-review.rules';
import { AR_RECEIVABLE_ACCOUNT } from '../closing/closing-sales-summary.util';

type PrismaTx = Prisma.TransactionClient;

export type ReviewPatchResult =
  | {
      transaction: TransactionRaw;
      confirmClassification: boolean;
      confirmAccounting?: false;
    }
  | {
      transaction: TransactionRaw;
      confirmClassification: boolean;
      confirmAccounting: true;
      journalEntryId: string | null;
      idempotent: boolean;
    };

const LOCKED_STATUSES: TransactionStatus[] = [
  TransactionStatus.ACCOUNTING_PROCESSING,
  TransactionStatus.ACCOUNTING_CONFIRMED,
  TransactionStatus.FILED_CONNECTED,
  TransactionStatus.CLOSING_CONNECTED,
];

@Injectable()
export class TransactionsReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly corporationAccess: CorporationAccessService,
    private readonly classificationService: ClassificationService,
    private readonly transactionsService: TransactionsService,
    private readonly reviewAudit: TransactionReviewAuditService,
    private readonly closingReadiness: ClosingReadinessService,
    private readonly vendorService: VendorService,
  ) {}

  async listSalesReview(
    corporationId: string,
    actorUserId: string,
    query: ReviewListQueryDto,
  ) {
    return this.listReviewByProcessingKinds(
      corporationId,
      actorUserId,
      query,
      [TransactionProcessingKind.AR_OCCURRENCE],
    );
  }

  async listReview(
    corporationId: string,
    actorUserId: string,
    query: ReviewListQueryDto,
  ) {
    return this.listReviewByProcessingKinds(
      corporationId,
      actorUserId,
      query,
      [
        TransactionProcessingKind.EXPENSE_OCCURRENCE,
        TransactionProcessingKind.AP_OCCURRENCE,
      ],
    );
  }

  private async listReviewByProcessingKinds(
    corporationId: string,
    actorUserId: string,
    query: ReviewListQueryDto,
    processingKinds: TransactionProcessingKind[],
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    const where: Prisma.TransactionRawWhereInput = {
      corporationId,
      processingKind: {
        in: processingKinds,
      },
      ...(query.status
        ? { status: query.status }
        : {
            status: { in: [...REVIEW_LIST_DEFAULT_STATUSES] },
          }),
      ...(query.sourceType ? { sourceType: query.sourceType } : {}),
      ...(query.merchant
        ? { merchantName: { contains: query.merchant, mode: 'insensitive' } }
        : {}),
      ...(query.accountTitle === AR_RECEIVABLE_ACCOUNT
        ? {}
        : query.accountTitle
          ? { accountTitle: query.accountTitle }
          : {}),
      ...(query.accountTitle === AR_RECEIVABLE_ACCOUNT && query.subAccountTitle
        ? query.subAccountTitle === '__NONE__'
          ? { vendorId: null }
          : {
              OR: [
                { vendor: { tradeName: query.subAccountTitle } },
                { merchantName: query.subAccountTitle },
              ],
            }
        : query.subAccountTitle
          ? query.subAccountTitle === '__NONE__'
            ? { OR: [{ subAccountTitle: null }, { subAccountTitle: '' }] }
            : { subAccountTitle: query.subAccountTitle }
          : {}),
      ...(query.year != null && query.month != null
        ? (() => {
            const range = parseMonthRange(query.year, query.month);
            return {
              transactionDate: {
                gte: range.start,
                lt: range.endExclusive,
              },
            };
          })()
        : query.dateFrom || query.dateTo
          ? {
              transactionDate: {
                ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
                ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
              },
            }
          : {}),
      ...(query.hasReviewQuestions
        ? {
            reviewQuestions: {
              some: { status: ReviewQuestionStatus.PENDING },
            },
          }
        : {}),
      ...(query.duplicateRelated
        ? await this.buildDuplicateRelatedFilter(corporationId)
        : {}),
    };

    if (query.readyToConfirm) {
      where.status = TransactionStatus.NEED_REVIEW;
      where.AND = [
        {
          OR: [
            { reviewQuestions: { none: {} } },
            {
              reviewQuestions: {
                every: { status: { not: ReviewQuestionStatus.PENDING } },
              },
            },
          ],
        },
        {
          OR: [
            {
              AND: [
                { suggestedAccountTitle: { not: null } },
                { suggestedVatStatus: { not: null } },
              ],
            },
            {
              AND: [
                { accountTitle: { not: null } },
                { vatStatus: { not: null } },
              ],
            },
          ],
        },
      ];
    }

    const include = {
      reviewQuestions: { select: { id: true, status: true } },
      vendor: { select: { tradeName: true } },
      sourceFile: {
        select: {
          id: true,
          originalFileName: true,
          uploadStatus: true,
          parserJobs: {
            select: { status: true, duplicateOfUploadId: true },
            take: 1,
            orderBy: { createdAt: 'desc' as const },
          },
        },
      },
    };

    const allRows = await this.prisma.transactionRaw.findMany({
      where,
      include,
    });
    allRows.sort(compareReviewListItems);

    const total = allRows.length;
    const rows = allRows.slice(skip, skip + pageSize);

    const needsConfirmationCount = allRows.filter(
      (t) => t.status === TransactionStatus.NEED_REVIEW,
    ).length;
    const accountingPendingCount = allRows.filter(
      (t) => t.status === TransactionStatus.USER_CONFIRMED,
    ).length;
    const accountingProcessingCount = allRows.filter(
      (t) => t.status === TransactionStatus.ACCOUNTING_PROCESSING,
    ).length;
    const accountingCompletedCount = allRows.filter(
      (t) => t.status === TransactionStatus.ACCOUNTING_CONFIRMED,
    ).length;

    const monthKey =
      query.year != null && query.month != null
        ? parseMonthRange(query.year, query.month).monthKey
        : null;

    const items = rows.map((tx) => {
      const pendingQuestions = tx.reviewQuestions.filter(
        (q) => q.status === ReviewQuestionStatus.PENDING,
      ).length;
      const job = tx.sourceFile?.parserJobs[0];
      const duplicateUploadCandidate =
        tx.sourceFile?.uploadStatus === UploadStatus.DUPLICATE_CANDIDATE ||
        job?.status === ParserJobStatus.DUPLICATE_CANDIDATE;

      const reviewBadge = resolveReviewBadge(tx.status);
      const { accountLine, classificationVatStatus } =
        this.resolveClassificationDisplay(tx, reviewBadge);

      const displayMerchantName = this.resolveDisplayMerchantName(tx);

      return {
        id: tx.id,
        transactionDate: tx.transactionDate,
        merchantName: displayMerchantName,
        amount: tx.amount.toString(),
        status: tx.status,
        sourceType: tx.sourceType,
        accountTitle: tx.accountTitle,
        subAccountTitle: tx.subAccountTitle,
        vatStatus: tx.vatStatus,
        accountLine,
        classificationVatStatus,
        hasReviewQuestions: tx.reviewQuestions.length > 0,
        pendingQuestionCount: pendingQuestions,
        duplicateUploadCandidate,
        uploadFileName: tx.sourceFile?.originalFileName ?? null,
        reviewBadge,
      };
    });

    return {
      items,
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize) || 0,
        needsConfirmationCount,
        accountingPendingCount,
        accountingProcessingCount,
        accountingCompletedCount,
        ...(monthKey
          ? { year: query.year, month: query.month, monthKey }
          : {}),
      },
    };
  }

  async getDetail(
    transactionId: string,
    corporationId: string,
    actorUserId: string,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    const tx = await this.prisma.transactionRaw.findFirst({
      where: { id: transactionId, corporationId },
      include: {
        classificationAudits: { orderBy: { createdAt: 'desc' }, take: 10 },
        vendor: { select: { id: true, businessNumber: true, tradeName: true } },
        reviewQuestions: {
          include: { answer: true },
          orderBy: { createdAt: 'asc' },
        },
        memos: { orderBy: { updatedAt: 'desc' } },
        attachments: { orderBy: { createdAt: 'desc' } },
        reviewEditLogs: { orderBy: { createdAt: 'desc' }, take: 50 },
        sourceFile: {
          include: {
            parserJobs: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              include: { failedRowRecords: { orderBy: { rowNumber: 'asc' } } },
            },
          },
        },
      },
    });

    if (!tx) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '거래를 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { transactionId },
      );
    }

    const job = tx.sourceFile?.parserJobs[0];
    const duplicateUploadCandidate =
      tx.sourceFile?.uploadStatus === UploadStatus.DUPLICATE_CANDIDATE ||
      job?.status === ParserJobStatus.DUPLICATE_CANDIDATE;

    const editable = !LOCKED_STATUSES.includes(tx.status);
    const latestMemoBody = tx.memos[0]?.body ?? null;
    const memoContext = this.buildMemoContext(tx);
    const answerByQuestionId = new Map(
      tx.reviewQuestions
        .filter((q) => q.answer?.answerValue)
        .map((q) => [q.id, q.answer!.answerValue]),
    );
    const confirmState = canConfirmAccountingReview({
      status: tx.status,
      editable,
      memoContext,
      memoBody: latestMemoBody,
      questions: tx.reviewQuestions,
      answerByQuestionId,
    });

    const reviewBadge = resolveReviewBadge(tx.status);
    const { accountLine, classificationVatStatus } =
      this.resolveClassificationDisplay(tx, reviewBadge);

    const needsVendorBusinessNumber =
      (tx.processingKind === TransactionProcessingKind.AP_OCCURRENCE ||
        tx.processingKind === TransactionProcessingKind.AR_OCCURRENCE) &&
      !tx.vendorId;

    const displayMerchantName = this.resolveDisplayMerchantName(tx);
    const rawPayload = (tx.rawPayload ?? {}) as Record<string, unknown>;
    const arClosingEligible = rawPayload.__arClosingEligible;

    return {
      transaction: {
        id: tx.id,
        corporationId: tx.corporationId,
        transactionDate: tx.transactionDate,
        merchantName: displayMerchantName,
        amount: tx.amount.toString(),
        vatAmount: tx.vatAmount?.toString() ?? null,
        sourceType: tx.sourceType,
        processingKind: tx.processingKind,
        status: tx.status,
        vendorId: tx.vendorId,
        vendor: tx.vendor
          ? {
              id: tx.vendor.id,
              businessNumber: tx.vendor.businessNumber,
              tradeName: tx.vendor.tradeName,
            }
          : null,
        reviewBadge,
        accountLine,
        classificationVatStatus,
        accountTitle: tx.accountTitle,
        subAccountTitle: tx.subAccountTitle,
        vatStatus: tx.vatStatus,
        sourceFileId: tx.sourceFileId,
        uploadedAt: tx.uploadedAt,
        createdAt: tx.createdAt,
        updatedAt: tx.updatedAt,
      },
      classificationAudits: tx.classificationAudits,
      reviewQuestions: tx.reviewQuestions.map((q) => ({
        id: q.id,
        questionType: q.questionType,
        promptText: q.promptText,
        status: q.status,
        answer: q.answer,
      })),
      memos: tx.memos,
      attachments: tx.attachments,
      editHistory: tx.reviewEditLogs,
      arClosingNotice:
        tx.processingKind === TransactionProcessingKind.AR_OCCURRENCE &&
        arClosingEligible === false
          ? AR_OTHER_CLOSING_NOTICE
          : null,
      parserSource: tx.sourceFile
        ? {
            uploadId: tx.sourceFile.id,
            fileName: tx.sourceFile.originalFileName,
            uploadStatus: tx.sourceFile.uploadStatus,
            parserJob: job
              ? {
                  jobId: job.id,
                  status: job.status,
                  parsedRows: job.parsedRows,
                  failedRows: job.failedRows,
                  duplicateOfUploadId: job.duplicateOfUploadId,
                  parserAudit: job.parserAudit,
                }
              : null,
            failedRowRecords: job?.failedRowRecords ?? [],
          }
        : null,
      flags: {
        duplicateUploadCandidate,
        hasParserFailedRows: (job?.failedRowRecords.length ?? 0) > 0,
        editable,
        memoRequired: confirmState.memoRequired,
        memoMinLength: REVIEW_MEMO_MIN_LENGTH,
        canConfirmAccounting:
          confirmState.allowed && !needsVendorBusinessNumber,
        needsVendorBusinessNumber,
      },
    };
  }

  async patchReview(
    transactionId: string,
    corporationId: string,
    actorUserId: string,
    dto: ReviewPatchDto,
  ): Promise<ReviewPatchResult> {
    if (dto.action === ReviewPatchAction.CONFIRM_ACCOUNTING) {
      return this.confirmAccountingReview(
        transactionId,
        corporationId,
        actorUserId,
        dto,
      );
    }

    if (dto.action === ReviewPatchAction.CONFIRM_CLASSIFICATION) {
      const confirmDto: ConfirmClassificationDto = {
        accountTitle: dto.accountTitle,
        vatStatus: dto.vatStatus,
        answers: dto.answers,
      };
      const result = await this.classificationService.confirmClassification(
        transactionId,
        corporationId,
        actorUserId,
        confirmDto,
      );
      void this.closingReadiness.triggerEvaluateForDate(
        corporationId,
        result.transaction.transactionDate,
        actorUserId,
      );
      return { transaction: result.transaction, confirmClassification: true };
    }

    const patchResult = await this.prisma.$transaction(async (tx) => {
      await this.corporationAccess.assertMember(corporationId, actorUserId, tx);

      const transaction = await tx.transactionRaw.findFirst({
        where: { id: transactionId, corporationId },
      });

      if (!transaction) {
        throw new AppException(
          ErrorCodes.NOT_FOUND,
          '거래를 찾을 수 없습니다.',
          HttpStatus.NOT_FOUND,
          { transactionId },
        );
      }

      this.assertEditable(transaction.status);

      if (dto.businessNumber !== undefined) {
        await this.linkVendorBusinessNumber(
          tx,
          transaction,
          dto.businessNumber,
          corporationId,
          actorUserId,
          transactionId,
        );
      }

      if (transaction.status === TransactionStatus.USER_CONFIRMED) {
        if (dto.accountTitle !== undefined || dto.vatStatus !== undefined) {
          throw new AppException(
            ErrorCodes.TRANSACTION_NOT_EDITABLE,
            'USER_CONFIRMED 상태에서는 계정/부가세를 직접 수정할 수 없습니다.',
            HttpStatus.CONFLICT,
          );
        }
      }

      if (transaction.status === TransactionStatus.NEED_REVIEW) {
        if (dto.accountTitle !== undefined) {
          if (dto.vatStatus === undefined && transaction.vatStatus) {
            assertAccountVatNotConflict(dto.accountTitle, transaction.vatStatus);
          }
          await this.reviewAudit.logChange(
            {
              transactionId,
              corporationId,
              actorUserId,
              field: 'accountTitle',
              previousValue: transaction.accountTitle,
              newValue: dto.accountTitle,
            },
            tx,
          );
          await tx.transactionRaw.update({
            where: { id: transactionId },
            data: { accountTitle: dto.accountTitle },
          });
        }

        if (dto.vatStatus !== undefined) {
          const account =
            dto.accountTitle ?? transaction.accountTitle ?? transaction.suggestedAccountTitle;
          if (account) {
            assertAccountVatNotConflict(account, dto.vatStatus);
          }
          await this.reviewAudit.logChange(
            {
              transactionId,
              corporationId,
              actorUserId,
              field: 'vatStatus',
              previousValue: transaction.vatStatus,
              newValue: dto.vatStatus,
            },
            tx,
          );
          await tx.transactionRaw.update({
            where: { id: transactionId },
            data: { vatStatus: dto.vatStatus },
          });
        }

        if (dto.answers?.length) {
          for (const answer of dto.answers) {
            const question = await tx.transactionReviewQuestion.findFirst({
              where: { id: answer.questionId, transactionId },
            });
            if (!question) {
              throw new AppException(
                ErrorCodes.NOT_FOUND,
                '검토 질문을 찾을 수 없습니다.',
                HttpStatus.NOT_FOUND,
                { questionId: answer.questionId },
              );
            }
            await tx.transactionReviewAnswer.upsert({
              where: { questionId: answer.questionId },
              create: {
                questionId: answer.questionId,
                answerValue: answer.answerValue as ReviewAnswerValue,
                actorUserId,
              },
              update: {
                answerValue: answer.answerValue as ReviewAnswerValue,
                actorUserId,
              },
            });
            await tx.transactionReviewQuestion.update({
              where: { id: answer.questionId },
              data: { status: ReviewQuestionStatus.ANSWERED },
            });
            await this.reviewAudit.logChange(
              {
                transactionId,
                corporationId,
                actorUserId,
                field: `reviewAnswer:${answer.questionId}`,
                previousValue: null,
                newValue: answer.answerValue,
              },
              tx,
            );
          }
        }
      }

      if (dto.memo !== undefined) {
        await this.upsertMemo(
          tx,
          transactionId,
          corporationId,
          actorUserId,
          dto.memo,
        );
      }

      if (dto.attachments?.length) {
        for (const att of dto.attachments) {
          const created = await tx.transactionAttachment.create({
            data: {
              transactionId,
              corporationId,
              storagePath: att.storagePath,
              originalFileName: att.originalFileName,
              mimeType: att.mimeType,
              fileSize: att.fileSize ?? 0,
              attachmentType:
                (att.attachmentType as TransactionAttachmentType) ??
                TransactionAttachmentType.OTHER,
              metadata: (att.metadata ?? {}) as Prisma.InputJsonValue,
              uploadedByUserId: actorUserId,
            },
          });
          await this.reviewAudit.logChange(
            {
              transactionId,
              corporationId,
              actorUserId,
              field: 'attachment',
              previousValue: null,
              newValue: { attachmentId: created.id },
            },
            tx,
          );
        }
      }

      const updated = await tx.transactionRaw.findUniqueOrThrow({
        where: { id: transactionId },
      });

      return { transaction: updated, confirmClassification: false };
    });

    void this.closingReadiness.triggerEvaluateForDate(
      corporationId,
      patchResult.transaction.transactionDate,
      actorUserId,
    );

    return patchResult;
  }

  private async confirmAccountingReview(
    transactionId: string,
    corporationId: string,
    actorUserId: string,
    dto: ReviewPatchDto,
  ): Promise<ReviewPatchResult> {
    const tx = await this.prisma.transactionRaw.findFirst({
      where: { id: transactionId, corporationId },
      include: {
        reviewQuestions: { include: { answer: true } },
        memos: { orderBy: { updatedAt: 'desc' }, take: 1 },
      },
    });

    if (!tx) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '거래를 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { transactionId },
      );
    }

    this.assertEditable(tx.status);

    if (
      (tx.processingKind === TransactionProcessingKind.AP_OCCURRENCE ||
        tx.processingKind === TransactionProcessingKind.AR_OCCURRENCE) &&
      !tx.vendorId
    ) {
      throw new AppException(
        ErrorCodes.VENDOR_NOT_LINKED,
        '사업자번호를 입력해 거래처를 연결한 뒤 회계 확정해 주세요.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        { transactionId },
      );
    }

    if (
      tx.status !== TransactionStatus.NEED_REVIEW &&
      tx.status !== TransactionStatus.USER_CONFIRMED
    ) {
      throw new AppException(
        ErrorCodes.INVALID_TRANSACTION_STATUS,
        '회계 처리 확정은 확인필요 또는 회계확정 대기 상태에서만 가능합니다.',
        HttpStatus.CONFLICT,
        { status: tx.status },
      );
    }

    const answerByQuestionId = new Map<string, string>();
    for (const q of tx.reviewQuestions) {
      if (q.answer?.answerValue) {
        answerByQuestionId.set(q.id, q.answer.answerValue);
      }
    }
    for (const answer of dto.answers ?? []) {
      answerByQuestionId.set(answer.questionId, answer.answerValue);
    }

    const pendingQuestions = tx.reviewQuestions.filter(
      (q) => q.status === ReviewQuestionStatus.PENDING,
    );
    if (
      tx.status === TransactionStatus.NEED_REVIEW &&
      pendingQuestions.some((q) => !answerByQuestionId.has(q.id))
    ) {
      throw new AppException(
        ErrorCodes.REVIEW_ANSWER_REQUIRED,
        '모든 검토 질문에 답변해주세요.',
        HttpStatus.CONFLICT,
        { pendingQuestionIds: pendingQuestions.map((q) => q.id) },
      );
    }

    const memoContext = this.buildMemoContext(tx);
    const effectiveMemo =
      dto.memo !== undefined ? dto.memo : (tx.memos[0]?.body ?? '');

    if (isReviewMemoRequired(memoContext) && !isMemoBodyValid(effectiveMemo)) {
      throw new AppException(
        ErrorCodes.REVIEW_MEMO_REQUIRED,
        `확인필요 거래는 메모 ${REVIEW_MEMO_MIN_LENGTH}자 이상이 필요합니다.`,
        HttpStatus.CONFLICT,
        { minLength: REVIEW_MEMO_MIN_LENGTH },
      );
    }

    if (dto.memo !== undefined) {
      await this.prisma.$transaction(async (prismaTx) => {
        await this.upsertMemo(
          prismaTx,
          transactionId,
          corporationId,
          actorUserId,
          dto.memo!,
        );
      });
    }

    if (tx.status === TransactionStatus.NEED_REVIEW) {
      const confirmDto: ConfirmClassificationDto = {
        accountTitle: dto.accountTitle,
        vatStatus: dto.vatStatus,
        answers: dto.answers,
      };
      await this.classificationService.confirmClassification(
        transactionId,
        corporationId,
        actorUserId,
        confirmDto,
      );
    }

    const accounting = await this.transactionsService.confirmTransaction(
      transactionId,
      corporationId,
      actorUserId,
      {},
    );

    return {
      transaction: accounting.transaction,
      confirmClassification: tx.status === TransactionStatus.NEED_REVIEW,
      confirmAccounting: true,
      journalEntryId: accounting.journalEntry?.id ?? null,
      idempotent: accounting.idempotent,
    };
  }

  private resolveClassificationDisplay(
    tx: {
      status: TransactionStatus;
      suggestedAccountTitle: string | null;
      suggestedSubAccountTitle: string | null;
      suggestedVatStatus: VatStatus | null;
      accountTitle: string | null;
      subAccountTitle: string | null;
      vatStatus: VatStatus | null;
    },
    reviewBadge: ReviewBadgeKind,
  ): { accountLine: string | null; classificationVatStatus: VatStatus | null } {
    const needsUserAction =
      reviewBadge === 'NEEDS_CONFIRMATION' || reviewBadge === 'ACCOUNTING_PENDING';

    if (needsUserAction) {
      return {
        accountLine: formatAccountSettlementLine(
          tx.suggestedAccountTitle ?? tx.accountTitle,
          tx.suggestedSubAccountTitle ?? tx.subAccountTitle,
        ),
        classificationVatStatus: tx.suggestedVatStatus ?? tx.vatStatus,
      };
    }

    return {
      accountLine: formatAccountSettlementLine(
        tx.accountTitle,
        tx.subAccountTitle,
      ),
      classificationVatStatus: tx.vatStatus,
    };
  }

  private buildMemoContext(
    tx: Pick<
      TransactionRaw,
      'status' | 'amount' | 'accountTitle' | 'suggestedAccountTitle'
    > & {
      reviewQuestions: {
        questionType: GreyQuestionType;
        status: ReviewQuestionStatus;
      }[];
    },
  ) {
    return {
      status: tx.status,
      amount: Number(tx.amount),
      accountTitle: tx.accountTitle,
      suggestedAccountTitle: tx.suggestedAccountTitle,
      reviewQuestions: tx.reviewQuestions.map((q) => ({
        questionType: q.questionType,
        status: q.status,
      })),
    };
  }

  private async upsertMemo(
    tx: PrismaTx,
    transactionId: string,
    corporationId: string,
    actorUserId: string,
    memoBody: string,
  ) {
    const trimmed = memoBody.trim();
    const existing = await tx.transactionMemo.findFirst({
      where: { transactionId },
      orderBy: { updatedAt: 'desc' },
    });

    if (existing) {
      const updated = await tx.transactionMemo.update({
        where: { id: existing.id },
        data: { body: trimmed },
      });
      await this.reviewAudit.logChange(
        {
          transactionId,
          corporationId,
          actorUserId,
          field: 'memo',
          previousValue: { memoId: existing.id, body: existing.body },
          newValue: { memoId: updated.id, body: updated.body },
        },
        tx,
      );
      return updated;
    }

    const created = await tx.transactionMemo.create({
      data: {
        transactionId,
        corporationId,
        body: trimmed,
        createdByUserId: actorUserId,
      },
    });
    await this.reviewAudit.logChange(
      {
        transactionId,
        corporationId,
        actorUserId,
        field: 'memo',
        previousValue: null,
        newValue: { memoId: created.id, body: created.body },
      },
      tx,
    );
    return created;
  }

  private async linkVendorBusinessNumber(
    tx: PrismaTx,
    transaction: TransactionRaw,
    rawBusinessNumber: string,
    corporationId: string,
    actorUserId: string,
    transactionId: string,
  ): Promise<void> {
    if (
      transaction.processingKind !== TransactionProcessingKind.AP_OCCURRENCE &&
      transaction.processingKind !== TransactionProcessingKind.AR_OCCURRENCE
    ) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        '사업자번호는 세금계산서 거래에만 입력할 수 있습니다.',
        HttpStatus.BAD_REQUEST,
        { transactionId },
      );
    }

    const normalized = normalizeBusinessNumber(rawBusinessNumber);
    if (!normalized) {
      throw new AppException(
        ErrorCodes.INVALID_BUSINESS_NUMBER,
        '사업자등록번호 10자리를 입력해 주세요.',
        HttpStatus.BAD_REQUEST,
        { transactionId },
      );
    }

    const vendor = await this.vendorService.upsertByBusinessNumber(tx, {
      corporationId,
      businessNumber: normalized,
      tradeName: transaction.merchantName,
      source: vendorSourceFromTransactionSource(transaction.sourceType),
    });

    await this.reviewAudit.logChange(
      {
        transactionId,
        corporationId,
        actorUserId,
        field: 'vendorId',
        previousValue: transaction.vendorId,
        newValue: vendor.id,
      },
      tx,
    );

    await tx.transactionRaw.update({
      where: { id: transactionId },
      data: { vendorId: vendor.id },
    });
  }

  private async buildDuplicateRelatedFilter(
    corporationId: string,
  ): Promise<Pick<Prisma.TransactionRawWhereInput, 'sourceFileId'>> {
    const pendingDupJobs = await this.prisma.parserJob.findMany({
      where: {
        corporationId,
        status: ParserJobStatus.DUPLICATE_CANDIDATE,
        duplicateOfUploadId: { not: null },
      },
      select: { duplicateOfUploadId: true },
    });

    const existingUploadIds = [
      ...new Set(
        pendingDupJobs
          .map((j) => j.duplicateOfUploadId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];

    return {
      sourceFileId:
        existingUploadIds.length > 0 ? { in: existingUploadIds } : { in: ['__none__'] },
    };
  }

  private resolveDisplayMerchantName(tx: {
    processingKind: TransactionProcessingKind;
    merchantName: string;
    vendor?: { tradeName: string } | null;
    rawPayload: unknown;
  }): string {
    const raw = tx.rawPayload as Record<string, unknown> | null;
    if (tx.processingKind === TransactionProcessingKind.AR_OCCURRENCE) {
      return resolveArDisplayMerchantName({
        merchantName: tx.merchantName,
        vendorTradeName: tx.vendor?.tradeName,
        rawPayload: raw,
      });
    }
    return resolveApDisplayMerchantName({
      merchantName: tx.merchantName,
      vendorTradeName: tx.vendor?.tradeName,
      rawPayload: raw,
    });
  }

  private assertEditable(status: TransactionStatus): void {
    if (LOCKED_STATUSES.includes(status)) {
      throw new AppException(
        ErrorCodes.TRANSACTION_NOT_EDITABLE,
        '회계 처리 중이거나 확정된 거래는 수정할 수 없습니다.',
        HttpStatus.CONFLICT,
        { status },
      );
    }
  }
}
