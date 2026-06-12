import { Global, Module } from '@nestjs/common';
import { SupabaseJwtService } from './supabase-jwt.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { SupabaseJwtOnlyGuard } from '../guards/supabase-jwt-only.guard';
import { CorporationGuard } from '../guards/corporation.guard';

@Global()
@Module({
  providers: [
    SupabaseJwtService,
    SupabaseAuthGuard,
    SupabaseJwtOnlyGuard,
    CorporationGuard,
  ],
  exports: [
    SupabaseJwtService,
    SupabaseAuthGuard,
    SupabaseJwtOnlyGuard,
    CorporationGuard,
  ],
})
export class AuthModule {}
