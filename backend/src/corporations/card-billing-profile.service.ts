import { Injectable } from '@nestjs/common';
import {
  BillingCycleKind,
  CardSettingSource,
  CorporationCardType,
  PaymentEventStatus,
  Prisma,
} from '@prisma/client';
import { HttpStatus } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { CorporationAccessService } from '../common/corporation/corporation-access.service';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import {
  buildPayableSubAccountTitle,
  formatPaymentDayUserMessage,
  resolveIssuerBillingPreset,
  type BillingProfileProposal,
} from './card-billing-preset.util';
import {
  inferPaymentDayFromDates,
  resolveEffectivePaymentDay,
} from './card-billing-inference.util';
import { PatchCardBillingProfileDto } from './dto/patch-card-billing-profile.dto';

export type CardBillingProfileResponse = BillingProfileProposal & {
  paymentCardId: string;
  issuerName: string;
  cardType: CorporationCardType;
  payableSubAccountTitle: string | null;
};

@Injectable()
export class CardBillingProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly corporationAccess: CorporationAccessService,
  ) {}

  async getBillingProfile(
    corporationId: string,
    paymentCardId: string,
    actorUserId: string,
  ): Promise<CardBillingProfileResponse> {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    const card = await this.findCardOrThrow(corporationId, paymentCardId);
    return this.buildProfileResponse(card);
  }

  async patchBillingProfile(
    corporationId: string,
    paymentCardId: string,
    actorUserId: string,
    dto: PatchCardBillingProfileDto,
  ): Promise<CardBillingProfileResponse> {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    await this.findCardOrThrow(corporationId, paymentCardId);

    const data: Prisma.CorporationPaymentCardUpdateInput = {};

    if (dto.confirmSuggested === true) {
      const current = await this.buildProfileResponse(
        await this.findCardOrThrow(corporationId, paymentCardId),
      );
      if (current.paymentDayOfMonth == null) {
        throw new AppException(
          ErrorCodes.VALIDATION_ERROR,
          '확인할 결제일 제안이 없습니다.',
          HttpStatus.BAD_REQUEST,
        );
      }
      data.paymentDayOfMonth = current.paymentDayOfMonth;
      data.paymentDaySource = CardSettingSource.USER_CONFIRMED;
    } else if (dto.paymentDayOfMonth !== undefined) {
      if (dto.paymentDayOfMonth != null) {
        if (dto.paymentDayOfMonth < 1 || dto.paymentDayOfMonth > 31) {
          throw new AppException(
            ErrorCodes.VALIDATION_ERROR,
            '결제일은 1~31 사이여야 합니다.',
            HttpStatus.BAD_REQUEST,
          );
        }
        data.paymentDayOfMonth = dto.paymentDayOfMonth;
        data.paymentDaySource = CardSettingSource.USER_CONFIRMED;
      } else {
        data.paymentDayOfMonth = null;
        data.paymentDaySource = null;
      }
    }

    const updated = await this.prisma.corporationPaymentCard.update({
      where: { id: paymentCardId },
      data,
    });

    return this.buildProfileResponse(updated);
  }

  /** 신규 카드 생성 시 issuer 프리셋·보조계정 적용 */
  applyIssuerPresetOnCreate(params: {
    issuerKey: string;
    issuerName: string;
  }): Pick<
    Prisma.CorporationPaymentCardUncheckedCreateInput,
    | 'paymentDayOfMonth'
    | 'billingCycleKind'
    | 'billingCycleStartDay'
    | 'payableSubAccountTitle'
    | 'paymentDaySource'
    | 'billingCycleSource'
  > {
    const preset = resolveIssuerBillingPreset(params.issuerKey);
    const payableSubAccountTitle = buildPayableSubAccountTitle(params.issuerName);

    if (!preset) {
      return { payableSubAccountTitle };
    }

    return {
      payableSubAccountTitle,
      paymentDayOfMonth: preset.paymentDayOfMonth,
      billingCycleKind: preset.billingCycleKind,
      billingCycleStartDay: preset.billingCycleStartDay,
      paymentDaySource: preset.paymentDayOfMonth
        ? CardSettingSource.ISSUER_PRESET
        : null,
      billingCycleSource: CardSettingSource.ISSUER_PRESET,
    };
  }

  async buildProfileForCard(
    card: Prisma.CorporationPaymentCardGetPayload<object>,
  ): Promise<CardBillingProfileResponse> {
    return this.buildProfileResponse(card);
  }

  private async buildProfileResponse(
    card: Prisma.CorporationPaymentCardGetPayload<object>,
  ): Promise<CardBillingProfileResponse> {
    const preset = resolveIssuerBillingPreset(card.issuerKey);
    const inferred = await this.inferPaymentDayFromBank(card);
    const effective = resolveEffectivePaymentDay({
      storedDay: card.paymentDayOfMonth,
      storedSource: card.paymentDaySource,
      presetDay: preset?.paymentDayOfMonth ?? null,
      inferred,
    });

    const billingCycleKind =
      card.billingCycleKind ??
      preset?.billingCycleKind ??
      BillingCycleKind.CALENDAR_MONTH;
    const billingCycleStartDay =
      card.billingCycleStartDay ?? preset?.billingCycleStartDay ?? null;
    const billingCycleSource =
      card.billingCycleSource ??
      (preset ? CardSettingSource.ISSUER_PRESET : null);

    const userMessage =
      card.cardType === CorporationCardType.CREDIT
        ? formatPaymentDayUserMessage(
            card.issuerName,
            effective.paymentDayOfMonth,
            effective.inferredFromBank,
          )
        : null;

    return {
      paymentCardId: card.id,
      issuerName: card.issuerName,
      cardType: card.cardType,
      payableSubAccountTitle: card.payableSubAccountTitle,
      paymentDayOfMonth: effective.paymentDayOfMonth,
      billingCycleKind,
      billingCycleStartDay,
      paymentDaySource: effective.paymentDaySource,
      billingCycleSource,
      userMessage,
      inferredFromBank: effective.inferredFromBank,
    };
  }

  private async inferPaymentDayFromBank(
    card: Prisma.CorporationPaymentCardGetPayload<object>,
  ) {
    if (card.cardType !== CorporationCardType.CREDIT) return null;

    const events = await this.prisma.paymentEvent.findMany({
      where: {
        corporationId: card.corporationId,
        status: PaymentEventStatus.POSTED,
        OR: [
          { paymentCardId: card.id },
          { cardIssuerKey: card.issuerKey },
        ],
      },
      select: { paymentDate: true },
      orderBy: { paymentDate: 'desc' },
      take: 12,
    });

    return inferPaymentDayFromDates(events.map((e) => e.paymentDate));
  }

  private async findCardOrThrow(corporationId: string, paymentCardId: string) {
    const card = await this.prisma.corporationPaymentCard.findFirst({
      where: { id: paymentCardId, corporationId },
    });
    if (!card) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '카드를 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { paymentCardId },
      );
    }
    return card;
  }
}
