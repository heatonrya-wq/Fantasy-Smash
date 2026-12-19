// Sign-in through Clerk. The web app sends Clerk's session token; the API checks its signature and loads the profile once.

import { createClerkClient, verifyToken } from '@clerk/backend';

export interface Profile { emailVerified: boolean; phoneVerified: boolean; displayName: string | null; avatarUrl: string | null }
export interface AuthProvider {
  /** The account the token belongs to, or null if the token is forged, expired or meant for another site. */
  verify(token: string): Promise<string | null>;
  profile(subject: string): Promise<Profile>;
}

export interface ClerkOptions {
  secretKey: string;
  /** PEM public key. Without it, Clerk's keys are fetched and cached. */
  jwtKey?: string;
  /** Web origins allowed to send tokens, such as https://example.com. */
  authorizedParties: string[];
}

export function clerkAuth(opts: ClerkOptions): AuthProvider {
  if (!opts.authorizedParties.length) throw new Error('set WEB_ORIGINS to the web app origins that may sign in');
  const clerk = createClerkClient({ secretKey: opts.secretKey });
  return {
    async verify(token) {
      try {
        const claims = await verifyToken(token, { ...(opts.jwtKey ? { jwtKey: opts.jwtKey } : { secretKey: opts.secretKey }), authorizedParties: opts.authorizedParties });
        // Clerk skips the origin check when a token names no origin, so require one.
        return claims.azp ? claims.sub : null;
      } catch (e: any) {
        // Trouble reaching Clerk is not the visitor's fault: let it surface as a server error.
        if (/^jwk|^secret-key/.test(e?.reason ?? '') && e.reason !== 'jwk-kid-mismatch') throw e;
        return null;
      }
    },
    async profile(subject) {
      const u = await clerk.users.getUser(subject);
      const verified = (x: { verification: { status: string } | null } | null | undefined) => x?.verification?.status === 'verified';
      return {
        emailVerified: verified(u.primaryEmailAddress),
        phoneVerified: verified(u.primaryPhoneNumber),
        displayName: [u.firstName, u.lastName].filter(Boolean).join(' ') || null,
        avatarUrl: u.imageUrl || null,
      };
    },
  };
}
