import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { VatCrossProofDuplicateAction } from './vat-cross-proof-duplicate.types';
import { VatFilingService } from './vat-filing.service';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard';
import { CorporationGuard } from '../common/guards/corporation.guard';
import { CorporationId } from '../common/decorators/corporation-id.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthUser } from '../common/types/auth-user.type';

@Controller('vat/filings')
@UseGuards(SupabaseAuthGuard, CorporationGuard)
export class VatFilingController {
  constructor(private readonly vatFilingService: VatFilingService) {}

  @Get('current')
  async getCurrent(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.vatFilingService.getCurrent(
      corporationId,
      user.id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Get(':id/summary')
  async getSummary(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    const data = await this.vatFilingService.getSummary(
      corporationId,
      user.id,
      id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Get(':id/duplicates')
  async listDuplicates(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    const data = await this.vatFilingService.listDuplicates(
      corporationId,
      user.id,
      id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post(':id/duplicates/resolve')
  async resolveDuplicate(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body()
    body: {
      apTransactionId: string;
      cardTransactionId: string;
      action: VatCrossProofDuplicateAction;
    },
  ) {
    const data = await this.vatFilingService.resolveDuplicate(
      corporationId,
      user.id,
      id,
      body,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post(':id/omission-check')
  async completeOmissionCheck(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    const data = await this.vatFilingService.completeOmissionCheck(
      corporationId,
      user.id,
      id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post(':id/paper-invoices')
  async addPaperInvoice(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body()
    body: {
      direction: 'PURCHASE' | 'SALES';
      transactionDate: string;
      merchantName: string;
      businessNumber: string;
      supplyAmount: number;
      vatAmount: number;
    },
  ) {
    const data = await this.vatFilingService.addPaperInvoice(
      corporationId,
      user.id,
      id,
      {
        direction: body.direction ?? 'PURCHASE',
        transactionDate: body.transactionDate,
        merchantName: body.merchantName,
        businessNumber: body.businessNumber,
        supplyAmount: body.supplyAmount,
        vatAmount: body.vatAmount,
      },
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post(':id/provisional-assessment')
  async updateProvisionalAssessment(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { amount: number },
  ) {
    const data = await this.vatFilingService.updateProvisionalAssessmentTax(
      corporationId,
      user.id,
      id,
      body.amount,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post(':id/other-sales')
  async updateOtherSales(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { supplyAmount: number; vatAmount: number },
  ) {
    const data = await this.vatFilingService.updateOtherSales(
      corporationId,
      user.id,
      id,
      body,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post(':id/smoke-reset')
  async smokeReset(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    const data = await this.vatFilingService.smokeReset(
      corporationId,
      user.id,
      id,
    );
    return { success: true, data, meta: {}, message: data.message };
  }

  @Post(':id/filed')
  async markFiled(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { receiptNumber?: string | null },
  ) {
    const data = await this.vatFilingService.markFiled(
      corporationId,
      user.id,
      id,
      body?.receiptNumber,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post(':id/confirm')
  async confirm(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    const data = await this.vatFilingService.confirm(
      corporationId,
      user.id,
      id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post(':id/prepare')
  async prepare(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    const data = await this.vatFilingService.prepare(
      corporationId,
      user.id,
      id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Get(':id')
  async getById(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    const data = await this.vatFilingService.getById(
      corporationId,
      user.id,
      id,
    );
    return { success: true, data, meta: {}, message: null };
  }
}
