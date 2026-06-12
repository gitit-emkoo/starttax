import { Module } from '@nestjs/common';
import { CorporationAccessModule } from '../common/corporation/corporation-access.module';
import { PayrollModule } from '../payroll/payroll.module';
import { WithholdingTaxController } from './withholding-tax.controller';
import { WithholdingTaxService } from './withholding-tax.service';

@Module({
  imports: [CorporationAccessModule, PayrollModule],
  controllers: [WithholdingTaxController],
  providers: [WithholdingTaxService],
  exports: [WithholdingTaxService],
})
export class WithholdingTaxModule {}
