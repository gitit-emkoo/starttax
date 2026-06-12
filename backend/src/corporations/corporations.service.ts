import { HttpStatus, Injectable } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { PrismaService } from '../common/prisma/prisma.service';
import { CorporationAccessService } from '../common/corporation/corporation-access.service';
import { PayrollVendorService } from '../payroll/vendor/payroll-vendor.service';
import { CreateCorporationDto } from './dto/create-corporation.dto';
import { UpsertPaymentSetupDto } from './dto/upsert-payment-setup.dto';
import { resolvePaymentCardIssuerKey } from './payment-card-issuer.util';
import { CardBillingProfileService } from './card-billing-profile.service';
import { RepresentativeEmployeeService } from '../payroll/representative-employee.service';
import { isValidLocalTaxSigungu, resolveLocalTaxAuthority } from './local-tax-sigungu.constants';

@Injectable()
export class CorporationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly corporationAccess: CorporationAccessService,
    private readonly cardBillingProfile: CardBillingProfileService,
    private readonly representativeEmployee: RepresentativeEmployeeService,
    private readonly payrollVendor: PayrollVendorService,
  ) {}

  async getMe(corporationId: string, actorUserId: string) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    return this.prisma.corporation.findUniqueOrThrow({
      where: { id: corporationId },
      include: { metaProfile: true },
    });
  }

  async createForUser(actorUserId: string, dto: CreateCorporationDto) {
    const selection = dto.localTaxSigungu?.trim() ?? '';
    if (!isValidLocalTaxSigungu(selection)) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        '지방세 관할 시/군/구를 선택해 주세요.',
        HttpStatus.BAD_REQUEST,
        { field: 'localTaxSigungu' },
      );
    }
    const localTaxSigungu = resolveLocalTaxAuthority(selection);

    return this.prisma.$transaction(async (tx) => {
      const corporation = await tx.corporation.create({
        data: {
          name: dto.name,
          businessNumber: dto.businessNumber,
          metaProfile: {
            create: { localTaxSigungu },
          },
        },
      });

      await tx.corporationMember.create({
        data: {
          userId: actorUserId,
          corporationId: corporation.id,
          role: UserRole.OWNER,
        },
      });

      await this.payrollVendor.seedSystemVendorsOnCompanyCreate(
        tx,
        corporation.id,
        localTaxSigungu,
      );

      const representative =
        await this.representativeEmployee.createRepresentativeOnCompanyCreate(
          corporation.id,
          dto.representativeName,
          tx,
        );

      await this.payrollVendor.ensureEmployeeVendor(tx, {
        id: representative.id,
        corporationId: corporation.id,
        name: representative.name,
        vendorId: representative.vendorId,
      });

      return corporation;
    });
  }

  async getPaymentSetup(corporationId: string, actorUserId: string) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    const [bankAccounts, cards] = await Promise.all([
      this.prisma.corporationBankAccount.findMany({
        where: { corporationId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          bankName: true,
          accountLast4: true,
          displayName: true,
          isActive: true,
        },
      }),
      this.prisma.corporationPaymentCard.findMany({
        where: { corporationId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          cardType: true,
          issuerName: true,
          issuerKey: true,
          cardNumberLast4: true,
          linkedBankAccountId: true,
          isActive: true,
        },
      }),
    ]);
    return { bankAccounts, cards };
  }

  async upsertPaymentSetup(
    corporationId: string,
    actorUserId: string,
    dto: UpsertPaymentSetupDto,
  ) {
    await this.corporationAccess.assertMember(corporationId, actorUserId);

    return this.prisma.$transaction(async (tx) => {
      const existingBankIds = new Set(
        (
          await tx.corporationBankAccount.findMany({
            where: { corporationId },
            select: { id: true },
          })
        ).map((r) => r.id),
      );

      const existingCardIds = new Set(
        (
          await tx.corporationPaymentCard.findMany({
            where: { corporationId },
            select: { id: true },
          })
        ).map((r) => r.id),
      );

      const requestedBankIds = new Set<string>();
      for (const bank of dto.bankAccounts) {
        if (bank.id && existingBankIds.has(bank.id)) {
          requestedBankIds.add(bank.id);
          await tx.corporationBankAccount.update({
            where: { id: bank.id },
            data: {
              bankName: bank.bankName,
              accountLast4: bank.accountLast4,
              displayName: bank.displayName ?? null,
              isActive: bank.isActive ?? true,
            },
          });
          continue;
        }
        const created = await tx.corporationBankAccount.create({
          data: {
            corporationId,
            bankName: bank.bankName,
            accountLast4: bank.accountLast4,
            displayName: bank.displayName ?? null,
            isActive: bank.isActive ?? true,
          },
        });
        requestedBankIds.add(created.id);
      }

      const toDeleteBankIds = [...existingBankIds].filter((id) => !requestedBankIds.has(id));
      if (toDeleteBankIds.length > 0) {
        await tx.corporationBankAccount.deleteMany({
          where: { corporationId, id: { in: toDeleteBankIds } },
        });
      }

      const finalBankIdSet = new Set(
        (
          await tx.corporationBankAccount.findMany({
            where: { corporationId },
            select: { id: true },
          })
        ).map((b) => b.id),
      );

      const requestedCardIds = new Set<string>();
      for (const card of dto.cards) {
        const linkedBankAccountId =
          card.linkedBankAccountId && finalBankIdSet.has(card.linkedBankAccountId)
            ? card.linkedBankAccountId
            : null;
        const issuerKey = resolvePaymentCardIssuerKey(
          card.issuerName,
          card.issuerKey,
        );
        const presetFields =
          card.id && existingCardIds.has(card.id)
            ? {}
            : this.cardBillingProfile.applyIssuerPresetOnCreate({
                issuerKey,
                issuerName: card.issuerName,
              });

        if (card.id && existingCardIds.has(card.id)) {
          requestedCardIds.add(card.id);
          await tx.corporationPaymentCard.update({
            where: { id: card.id },
            data: {
              cardType: card.cardType,
              issuerName: card.issuerName,
              issuerKey,
              cardNumberLast4: card.cardNumberLast4,
              linkedBankAccountId,
              isActive: card.isActive ?? true,
            },
          });
          continue;
        }

        const created = await tx.corporationPaymentCard.create({
          data: {
            corporationId,
            cardType: card.cardType,
            issuerName: card.issuerName,
            issuerKey,
            cardNumberLast4: card.cardNumberLast4,
            linkedBankAccountId,
            isActive: card.isActive ?? true,
            ...presetFields,
          },
        });
        requestedCardIds.add(created.id);
      }

      const toDeleteCardIds = [...existingCardIds].filter((id) => !requestedCardIds.has(id));
      if (toDeleteCardIds.length > 0) {
        await tx.corporationPaymentCard.deleteMany({
          where: { corporationId, id: { in: toDeleteCardIds } },
        });
      }

      const bankAccounts = await tx.corporationBankAccount.findMany({
        where: { corporationId },
        orderBy: { createdAt: 'asc' },
      });
      const cards = await tx.corporationPaymentCard.findMany({
        where: { corporationId },
        orderBy: { createdAt: 'asc' },
      });

      return { bankAccounts, cards };
    });
  }
}
