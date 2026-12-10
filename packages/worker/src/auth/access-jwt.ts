import { ForbiddenError, UnauthorizedError, UnavailableError } from '@cfblog/core';
import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';
import type { WorkerEnv } from '../env.ts';

export type KeySetProvider = (teamDomain: string) => JWTVerifyGetKey;

const configSchema = z.object({
  // Yerel geliştirmede sahte Access bu bilgisayarda çalışır; http yalnızca orada kabul edilir.
  TEAM_DOMAIN: z
    .string()
    .regex(/^(?:https:\/\/[a-z0-9.-]+|http:\/\/(?:localhost|127\.0\.0\.1):\d+)$/i),
  POLICY_AUD: z.string().min(1),
  OWNER_EMAIL: z.email(),
});
const claimsSchema = z.object({ email: z.email() });

// Anahtar seti modül düzeyinde saklanır; her istekte yeniden indirilmez.
const remoteKeySets = new Map<string, JWTVerifyGetKey>();

export const remoteKeySet: KeySetProvider = (teamDomain) => {
  let keySet = remoteKeySets.get(teamDomain);
  if (!keySet) {
    keySet = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', teamDomain));
    remoteKeySets.set(teamDomain, keySet);
  }
  return keySet;
};

/**
 * Cloudflare Access'in imzaladığı token'ı doğrular ve blog sahibinin e-postasını döner.
 * Access kuralı yanlışlıkla geniş tutulsa bile sahibi dışında kimse giremez.
 */
export async function verifyAccessToken(
  token: string | undefined,
  env: WorkerEnv,
  keySetFor: KeySetProvider,
): Promise<string> {
  const config = configSchema.safeParse(env);
  if (!config.success) {
    throw new UnavailableError(
      'Yönetim paneli kilitli: TEAM_DOMAIN, POLICY_AUD ve OWNER_EMAIL tanımlanmalı. Kurulumu tamamlayın.',
    );
  }
  if (!token) throw new UnauthorizedError('Oturum bulunamadı.');

  const { TEAM_DOMAIN, POLICY_AUD, OWNER_EMAIL } = config.data;
  let email: string;
  try {
    const { payload } = await jwtVerify(token, keySetFor(TEAM_DOMAIN), {
      issuer: TEAM_DOMAIN,
      audience: POLICY_AUD,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat'],
    });
    email = claimsSchema.parse(payload).email;
  } catch (error) {
    if (error instanceof errors.JOSEError || error instanceof z.ZodError) {
      throw new UnauthorizedError('Oturum geçersiz.', { cause: error });
    }
    throw error;
  }
  if (email.toLowerCase() !== OWNER_EMAIL.toLowerCase()) {
    throw new ForbiddenError('Bu hesabın yönetim paneline erişimi yok.');
  }
  return email;
}
