import { Global, Module } from '@nestjs/common';
import { CorporationAccessService } from './corporation-access.service';

@Global()
@Module({
  providers: [CorporationAccessService],
  exports: [CorporationAccessService],
})
export class CorporationAccessModule {}
