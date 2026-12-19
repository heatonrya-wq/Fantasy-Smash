// Sign-in is on only when the site is built with Clerk keys. Without them every page works as it does for a visitor.
import { auth } from '@clerk/nextjs/server';

export const AUTH_ON = !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

/** The visitor's session token for the API, or null when signed out. */
export const sessionToken = async () => (AUTH_ON ? (await auth()).getToken() : null);
