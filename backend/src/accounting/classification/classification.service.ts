import { Injectable } from '@nestjs/common';
import {
  Prisma,
  ReviewAnswerValue,
  ReviewQuestionStatus,
  StateEntityType,
  TransactionProcessingKind,
  TransactionRaw,
  TransactionStatus,
  VatStatus,
} from '@prisma/client';
import { assertExpenseOccurrenceProcessingKind } from '../../reconciliation/card-settlement/settlement-expense.guard';
import { HttpStatus } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StateMachineService } from '../../common/state-machine/state-machine.service';
import { CorporationAccessService } from '../../common/corporation/corporation-access.service';
import { ClassificationRuleEngineService } from '../rules/classification-rule-engine.service';
import { ClassificationInput } from '../rules/classification.types';
import { normalizeMerchant } from '../rules/merchant/merchant-normalizer';
import { APPLIED_RULE_VERSION } from '../rules/registry/applied-rule-version';
import { extractHourFromRawPayload } from '../rules/category/time-pattern.policy';
import { mapAnswerToAccountVat, resolveReviewAnswerMapping } from '../rules/greylist-question.rules';
import { resolveArSalesReviewAnswer } from '../../reconciliation/ar-occurrence/ar-sales-review.rules';
import { assertAccountVatNotConflict } from '../../common/validators/vat-account-conflict.validator';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { ConfirmClassificationDto } from '../../transactions/dto/confirm-classification.dto';

type PrismaTx = Prisma.TransactionClient;

export interface AutoClassifyResult {
  transaction: TransactionRaw;
  auditId: string;
  reviewQuestionIds: string[];
}

export interface ConfirmClassificationResult {
  transaction: TransactionRaw;
}

@Injectable()
export class ClassificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stateMachine: StateMachineService,
    private readonly ruleEngine: ClassificationRuleEngineService,
    private readonly corporationAccess: CorporationAccessService,
  ) {}

  async autoClassify(
    transactionId: string,
    corporationId: string,
    actorUserId: string,
  ): Promise<AutoClassifyResult> {
    return this.prisma.$transaction(async (tx) => {
      await this.corporationAccess.assertMember(corporationId, actorUserId, tx);
      const transaction = await this.getTransactionOrThrow(
        tx,
        transactionId,
        corporationId,
      );

      if (
        transaction.status !== TransactionStatus.RAW &&
        transaction.status !== TransactionStatus.NEED_REVIEW
      ) {
        throw new AppException(
          ErrorCodes.INVALID_TRANSACTION_STATUS,
          'RAW 또는 확인필요 상태의 거래만 자동분류할 수 있습니다.',
          HttpStatus.CONFLICT,
          { currentStatus: transaction.status },
        );
      }

      if (
        transaction.status === TransactionStatus.NEED_REVIEW &&
        transaction.accountTitle
      ) {
        throw new AppException(
          ErrorCodes.INVALID_TRANSACTION_STATUS,
          '이미 분류가 확정된 거래는 자동분류를 다시 실행할 수 없습니다.',
          HttpStatus.CONFLICT,
          { currentStatus: transaction.status },
        );
      }

      const isReviewRefresh = transaction.status === TransactionStatus.NEED_REVIEW;

      if (transaction.processingKind === TransactionProcessingKind.AR_OCCURRENCE) {
        throw new AppException(
          ErrorCodes.VALIDATION_ERROR,
          '매출 세금계산서는 매출 검토 화면에서 처리해 주세요.',
          HttpStatus.CONFLICT,
          { transactionId },
        );
      }

      assertExpenseOccurrenceProcessingKind(
        transaction.processingKind,
        transactionId,
      );

      const input = this.toClassificationInput(transaction);
      const normalized = normalizeMerchant(transaction.merchantName ?? '');
      const ruleResult = this.ruleEngine.classify(input);

      const suggestedAccountTitle =
        ruleResult.suggestedAccountTitle?.trim() || null;
      const suggestedSubAccountTitle =
        ruleResult.suggestedSubAccountTitle?.trim() || null;

      await tx.transactionRaw.update({
        where: { id: transactionId },
        data: {
          suggestedAccountTitle,
          suggestedSubAccountTitle,
          suggestedVatStatus: ruleResult.suggestedVatStatus,
        },
      });

      const reviewQuestionIds: string[] = [];
      let generatedReviewQuestionId: string | null = null;

      if (ruleResult.requiresReview && ruleResult.promptText) {
        const questionType =
          ruleResult.greyQuestionType ??
          this.ruleEngine.toGreyQuestionType(ruleResult);

        await tx.transactionReviewQuestion.deleteMany({
          where: { transactionId },
        });

        const question = await tx.transactionReviewQuestion.create({
          data: {
            transactionId,
            corporationId,
            questionType,
            promptText: ruleResult.promptText,
            status: ReviewQuestionStatus.PENDING,
          },
        });
        reviewQuestionIds.push(question.id);
        generatedReviewQuestionId = question.id;
      } else {
        await tx.transactionReviewQuestion.deleteMany({
          where: { transactionId },
        });
      }

      const audit = await tx.classificationAudit.create({
        data: {
          transactionId,
          corporationId,
          matchedRuleId: ruleResult.matchedRuleId,
          ruleType: ruleResult.ruleType,
          merchantName: transaction.merchantName ?? '',
          normalizedMerchantName: normalized.canonical ?? normalized.display,
          sourceType: transaction.sourceType,
          suggestedAccountTitle,
          suggestedSubAccountTitle,
          suggestedVatStatus: ruleResult.suggestedVatStatus,
          confidence: ruleResult.confidence,
          requiresReview: ruleResult.requiresReview,
          matchedKeywords: ruleResult.matchedKeywords ?? [],
          reviewReason: ruleResult.reviewReason ?? null,
          fallbackTier: ruleResult.fallbackTier,
          appliedRuleVersion: APPLIED_RULE_VERSION,
          generatedReviewQuestionId,
          actorUserId,
        },
      });

      if (isReviewRefresh) {
        const refreshed = await tx.transactionRaw.findUniqueOrThrow({
          where: { id: transactionId },
        });
        return {
          transaction: refreshed,
          auditId: audit.id,
          reviewQuestionIds,
        };
      }

      const afterClassify = await this.stateMachine.transition({
        entityType: StateEntityType.TRANSACTION_RAW,
        entityId: transactionId,
        corporationId,
        toStatus: TransactionStatus.NEED_REVIEW,
        actorUserId,
        reason: 'auto-classify',
        metadata: {
          matchedRuleId: ruleResult.matchedRuleId,
          auditId: audit.id,
        },
        tx,
      });

      if (!ruleResult.requiresReview) {
        assertAccountVatNotConflict(
          ruleResult.suggestedAccountTitle,
          ruleResult.suggestedVatStatus,
          ruleResult.suggestedSubAccountTitle,
        );
        await tx.transactionRaw.update({
          where: { id: transactionId },
          data: {
            accountTitle: ruleResult.suggestedAccountTitle,
            subAccountTitle: ruleResult.suggestedSubAccountTitle,
            vatStatus: ruleResult.suggestedVatStatus,
          },
        });
        const autoConfirmed = await this.stateMachine.transition({
          entityType: StateEntityType.TRANSACTION_RAW,
          entityId: transactionId,
          corporationId,
          toStatus: TransactionStatus.USER_CONFIRMED,
          actorUserId,
          reason: 'auto-confirm-classification',
          metadata: {
            accountTitle: ruleResult.suggestedAccountTitle,
            subAccountTitle: ruleResult.suggestedSubAccountTitle,
            vatStatus: ruleResult.suggestedVatStatus,
          },
          tx,
        });
        return {
          transaction: autoConfirmed.entity,
          auditId: audit.id,
          reviewQuestionIds,
        };
      }

      return {
        transaction: afterClassify.entity,
        auditId: audit.id,
        reviewQuestionIds,
      };
    });
  }

  async confirmClassification(
    transactionId: string,
    corporationId: string,
    actorUserId: string,
    dto: ConfirmClassificationDto,
  ): Promise<ConfirmClassificationResult> {
    return this.prisma.$transaction(async (tx) => {
      await this.corporationAccess.assertMember(corporationId, actorUserId, tx);
      const transaction = await this.getTransactionOrThrow(
        tx,
        transactionId,
        corporationId,
      );

      assertExpenseOccurrenceProcessingKind(
        transaction.processingKind,
        transactionId,
      );

      if (transaction.status !== TransactionStatus.NEED_REVIEW) {
        throw new AppException(
          ErrorCodes.INVALID_TRANSACTION_STATUS,
          '확인이 필요한 거래만 분류 확정할 수 있습니다.',
          HttpStatus.CONFLICT,
          { currentStatus: transaction.status },
        );
      }

      const questions = await tx.transactionReviewQuestion.findMany({
        where: { transactionId },
        include: { answer: true },
      });

      let accountTitle: string;
      let vatStatus: VatStatus;

      if (questions.length > 0) {
        const pending = questions.filter(
          (q) => q.status === ReviewQuestionStatus.PENDING,
        );
        if (pending.length > 0 && !dto.answers?.length) {
          throw new AppException(
            ErrorCodes.REVIEW_ANSWER_REQUIRED,
            '검토 질문에 답변이 필요합니다.',
            HttpStatus.CONFLICT,
            { pendingQuestionIds: pending.map((q) => q.id) },
          );
        }

        const answerByQuestion = new Map(
          (dto.answers ?? []).map((a) => [a.questionId, a.answerValue]),
        );

        let resolvedAccount: string | null = null;
        let resolvedSubAccount: string | null = null;
        let resolvedVat: VatStatus | null = null;
        let arClosingEligible: boolean | undefined;

        for (const question of questions) {
          const answerValue =
            answerByQuestion.get(question.id) ??
            question.answer?.answerValue;

          if (!answerValue) {
            throw new AppException(
              ErrorCodes.REVIEW_ANSWER_REQUIRED,
              '모든 검토 질문에 답변해주세요.',
              HttpStatus.CONFLICT,
              { questionId: question.id },
            );
          }

          const arMapped =
            transaction.processingKind === TransactionProcessingKind.AR_OCCURRENCE
              ? resolveArSalesReviewAnswer(
                  question.questionType,
                  answerValue as ReviewAnswerValue,
                )
              : null;
          const mapped =
            arMapped ??
            resolveReviewAnswerMapping(
              question.questionType,
              answerValue as ReviewAnswerValue,
            );
          if (!mapped) {
            throw new AppException(
              ErrorCodes.VALIDATION_ERROR,
              '지원하지 않는 답변입니다.',
              HttpStatus.BAD_REQUEST,
              { answerValue },
            );
          }

          resolvedAccount = mapped.accountTitle;
          resolvedSubAccount = mapped.subAccountTitle;
          resolvedVat = mapped.vatStatus;
          if (arMapped) {
            arClosingEligible = arMapped.closingEligible;
          }

          await tx.transactionReviewAnswer.upsert({
            where: { questionId: question.id },
            create: {
              questionId: question.id,
              answerValue: answerValue as ReviewAnswerValue,
              actorUserId,
            },
            update: {
              answerValue: answerValue as ReviewAnswerValue,
              actorUserId,
            },
          });

          await tx.transactionReviewQuestion.update({
            where: { id: question.id },
            data: { status: ReviewQuestionStatus.ANSWERED },
          });
        }

        if (!resolvedAccount || !resolvedSubAccount || !resolvedVat) {
          throw new AppException(
            ErrorCodes.VALIDATION_ERROR,
            '답변으로 계정과목을 확정할 수 없습니다.',
            HttpStatus.BAD_REQUEST,
          );
        }
        accountTitle = resolvedAccount;
        vatStatus = resolvedVat;
        assertAccountVatNotConflict(
          accountTitle,
          vatStatus,
          resolvedSubAccount,
        );
        const existingPayload =
          (transaction.rawPayload as Record<string, unknown> | null) ?? {};
        await tx.transactionRaw.update({
          where: { id: transactionId },
          data: {
            accountTitle: resolvedAccount,
            subAccountTitle: resolvedSubAccount,
            vatStatus: resolvedVat,
            ...(arClosingEligible !== undefined
              ? {
                  rawPayload: {
                    ...existingPayload,
                    __arClosingEligible: arClosingEligible,
                  } as Prisma.InputJsonValue,
                }
              : {}),
          },
        });
      } else {
        if (!transaction.suggestedAccountTitle || !transaction.suggestedVatStatus) {
          throw new AppException(
            ErrorCodes.CLASSIFICATION_NOT_CONFIRMED,
            '추천된 계정과목이 없습니다. 자동분류를 먼저 실행해주세요.',
            HttpStatus.CONFLICT,
          );
        }
        accountTitle = dto.accountTitle ?? transaction.suggestedAccountTitle;
        const subAccountTitle =
          transaction.suggestedSubAccountTitle ?? null;
        vatStatus = dto.vatStatus ?? transaction.suggestedVatStatus!;

        assertAccountVatNotConflict(accountTitle, vatStatus, subAccountTitle);

        await tx.transactionRaw.update({
          where: { id: transactionId },
          data: {
            accountTitle,
            subAccountTitle,
            vatStatus,
          },
        });
      }

      const transitioned = await this.stateMachine.transition({
        entityType: StateEntityType.TRANSACTION_RAW,
        entityId: transactionId,
        corporationId,
        toStatus: TransactionStatus.USER_CONFIRMED,
        actorUserId,
        reason: 'confirm-classification',
        metadata: { accountTitle, vatStatus },
        tx,
      });

      return { transaction: transitioned.entity };
    });
  }

  private async getTransactionOrThrow(
    tx: PrismaTx,
    transactionId: string,
    corporationId: string,
  ): Promise<TransactionRaw> {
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
    return transaction;
  }

  private toClassificationInput(transaction: TransactionRaw): ClassificationInput {
    return {
      merchantName: transaction.merchantName,
      sourceType: transaction.sourceType,
      amount: Number(transaction.amount),
      transactionHour: extractHourFromRawPayload(transaction.rawPayload),
    };
  }
}
