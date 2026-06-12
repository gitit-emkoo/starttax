/** DB User 조회 전, JWT만 검증된 상태 */
export interface VerifiedJwtUser {
  authUserId: string;
  email: string | null;
}
