import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpStatus } from '@nestjs/common';
import * as jose from 'jose';
import { AppException } from '../errors/app.exception';
import { ErrorCodes } from '../errors/error-codes';
import { SupabaseJwtPayload, VerifiedSupabaseUser } from './supabase-jwt.types';

@Injectable()
export class SupabaseJwtService {
  private readonly jwtSecret?: Uint8Array;
  private readonly issuer?: string;
  private readonly remoteJwks?: ReturnType<typeof jose.createRemoteJWKSet>;

  constructor(private readonly config: ConfigService) {
    const supabaseUrl = this.config.get<string>('SUPABASE_URL');
    const nodeEnv = this.config.get<string>('NODE_ENV') ?? process.env.NODE_ENV;

    if (supabaseUrl) {
      const base = supabaseUrl.replace(/\/$/, '');
      this.issuer = `${base}/auth/v1`;
      if (nodeEnv !== 'test') {
        this.remoteJwks = jose.createRemoteJWKSet(
          new URL(`${this.issuer}/.well-known/jwks.json`),
        );
      }
    } else if (nodeEnv !== 'test') {
      throw new Error('SUPABASE_URL is required for JWT verification');
    }

    const secret =
      this.config.get<string>('SUPABASE_JWT_SECRET') ??
      (nodeEnv === 'test' ? 'test-jwt-secret-integration' : undefined);
    if (secret) {
      this.jwtSecret = new TextEncoder().encode(secret);
    }
  }

  async verifyAccessToken(token: string): Promise<VerifiedSupabaseUser> {
    if (!token?.trim()) {
      throw new AppException(
        ErrorCodes.UNAUTHORIZED,
        '인증이 필요합니다.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const verifyOptions = {
      ...(this.issuer ? { issuer: this.issuer } : {}),
      audience: 'authenticated',
    };

    if (this.remoteJwks) {
      try {
        const { payload } = await jose.jwtVerify(
          token,
          this.remoteJwks,
          verifyOptions,
        );
        return this.toVerifiedUser(payload);
      } catch (error) {
        if (!(error instanceof AppException) && !this.jwtSecret) {
          return this.failInvalidToken(error);
        }
      }
    }

    if (this.jwtSecret) {
      try {
        const { payload } = await jose.jwtVerify(
          token,
          this.jwtSecret,
          verifyOptions,
        );
        return this.toVerifiedUser(payload);
      } catch (error) {
        return this.failInvalidToken(error);
      }
    }

    throw new AppException(
      ErrorCodes.INVALID_TOKEN,
      'JWT 검증 설정이 없습니다. SUPABASE_URL을 확인해주세요.',
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
  }

  /** 테스트용 HS256 토큰 발급 */
  async signTestToken(authUserId: string, email?: string): Promise<string> {
    if (!this.jwtSecret) {
      throw new Error('signTestToken requires SUPABASE_JWT_SECRET or test env');
    }
    return new jose.SignJWT({
      sub: authUserId,
      email: email ?? 'test@starttex.local',
      role: 'authenticated',
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('2h')
      .setAudience('authenticated')
      .setIssuer(this.issuer ?? 'https://test.supabase.co/auth/v1')
      .sign(this.jwtSecret);
  }

  private toVerifiedUser(payload: jose.JWTPayload): VerifiedSupabaseUser {
    const claims = payload as SupabaseJwtPayload;
    if (!claims.sub) {
      throw new AppException(
        ErrorCodes.INVALID_TOKEN,
        '유효하지 않은 인증 토큰입니다.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    return {
      authUserId: claims.sub,
      email: claims.email ?? null,
    };
  }

  private failInvalidToken(error: unknown): never {
    if (error instanceof AppException) {
      throw error;
    }
    throw new AppException(
      ErrorCodes.INVALID_TOKEN,
      '유효하지 않은 인증 토큰입니다.',
      HttpStatus.UNAUTHORIZED,
      {
        reason: error instanceof Error ? error.message : 'jwt_verify_failed',
      },
    );
  }
}
