import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard';
import { CorporationGuard } from '../common/guards/corporation.guard';
import { CorporationId } from '../common/decorators/corporation-id.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthUser } from '../common/types/auth-user.type';
import { TransactionsReviewService } from './transactions-review.service';
import { ReviewListQueryDto } from './dto/review-list-query.dto';
import { ReviewPatchDto } from './dto/review-patch.dto';

/** `GET review` must be registered before `:transactionId` routes */
@Controller('transactions')
@UseGuards(SupabaseAuthGuard, CorporationGuard)
export class TransactionsReviewController {
  constructor(private readonly reviewService: TransactionsReviewService) {}

  @Get('sales-review')
  async listSalesReview(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: ReviewListQueryDto,
  ) {
    const data = await this.reviewService.listSalesReview(
      corporationId,
      user.id,
      query,
    );
    return { success: true, data, meta: data.meta, message: null };
  }

  @Get('review')
  async listReview(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: ReviewListQueryDto,
  ) {
    const data = await this.reviewService.listReview(
      corporationId,
      user.id,
      query,
    );
    return { success: true, data, meta: data.meta, message: null };
  }

  @Get(':transactionId/detail')
  async getDetail(
    @Param('transactionId') transactionId: string,
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.reviewService.getDetail(
      transactionId,
      corporationId,
      user.id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Patch(':transactionId/review')
  async patchReview(
    @Param('transactionId') transactionId: string,
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ReviewPatchDto,
  ) {
    const data = await this.reviewService.patchReview(
      transactionId,
      corporationId,
      user.id,
      dto,
    );
    return { success: true, data, meta: {}, message: null };
  }
}
