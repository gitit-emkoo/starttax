import { Module } from '@nestjs/common';
import { PayrollModule } from '../payroll/payroll.module';
import { CompaniesController } from './corporations.controller';
import { CorporationsService } from './corporations.service';
import { CardBillingProfileService } from './card-billing-profile.service';

@Module({
  imports: [PayrollModule],
  controllers: [CompaniesController],
  providers: [CorporationsService, CardBillingProfileService],
  exports: [CorporationsService, CardBillingProfileService],
})
export class CorporationsModule {}
