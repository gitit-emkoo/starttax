import { Module } from '@nestjs/common';
import { PaymentStatementFilingController } from './payment-statement-filing.controller';
import { PaymentStatementFilingService } from './payment-statement-filing.service';
import { EmployedIncomePaymentStatementService } from './employed-income-payment-statement.service';

@Module({
  controllers: [PaymentStatementFilingController],
  providers: [PaymentStatementFilingService, EmployedIncomePaymentStatementService],
  exports: [PaymentStatementFilingService, EmployedIncomePaymentStatementService],
})
export class PaymentStatementModule {}
