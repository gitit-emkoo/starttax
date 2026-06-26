import { Module } from '@nestjs/common';
import { InsuranceTotalSalaryController } from './insurance-total-salary.controller';
import { InsuranceTotalSalaryService } from './insurance-total-salary.service';

@Module({
  controllers: [InsuranceTotalSalaryController],
  providers: [InsuranceTotalSalaryService],
  exports: [InsuranceTotalSalaryService],
})
export class InsuranceTotalSalaryModule {}
