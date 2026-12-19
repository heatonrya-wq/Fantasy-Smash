import { clerkMiddleware } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';

// With the public key set, sessions are checked here without asking Clerk.
const jwtKey = process.env.CLERK_JWT_KEY?.replace(/\\n/g, '\n');

export default process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ? clerkMiddleware(jwtKey ? { jwtKey } : {}) : () => NextResponse.next();

export const config = {
  // Every page, but not static files.
  matcher: ['/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|webmanifest)).*)', '/__clerk/(.*)'],
};
