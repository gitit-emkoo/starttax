import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, Min } from 'class-validator';
import { InsuranceTotalSalaryService } from './insurance-total-salary.service';
import { MarkInsuranceTotalSalaryFiledDto } from './dto/mark-insurance-total-salary-filed.dto';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard';
import { CorporationGuard } from '../common/guards/corporation.guard';
import { CorporationId } from '../common/decorators/corporation-id.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthUser } from '../common/types/auth-user.type';

class FiscalYearQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  year!: number;
}

@Controller('insurance-total-salary')
@UseGuards(SupabaseAuthGuard, CorporationGuard)
export class InsuranceTotalSalaryController {
  constructor(
    private readonly insuranceTotalSalaryService: InsuranceTotalSalaryService,
  ) {}

  @Get()
  async getForFiscalYear(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: FiscalYearQueryDto,
  ) {
    const data = await this.insuranceTotalSalaryService.getForFiscalYear(
      corporationId,
      user.id,
      query.year,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post(':year/prepare')
  async prepare(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Param('year') year: string,
  ) {
    const data = await this.insuranceTotalSalaryService.prepareForFiscalYear(
      corporationId,
      user.id,
      Number(year),
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post(':id/filed')
  async markFiled(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: MarkInsuranceTotalSalaryFiledDto,
  ) {
    const data = await this.insuranceTotalSalaryService.markFiled(
      corporationId,
      user.id,
      id,
      dto,
    );
    return { success: true, data, meta: {}, message: data.message };
  }
}
