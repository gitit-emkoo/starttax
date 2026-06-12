export interface SupabaseJwtPayload {
  sub: string;
  email?: string;
  role?: string;
}

export interface VerifiedSupabaseUser {
  authUserId: string;
  email: string | null;
}
