import { SignIn } from '@clerk/nextjs';
import { notFound } from 'next/navigation';
import { AUTH_ON } from '../../../lib/auth';

export const metadata = { title: 'Sign in' };

export default function SignInPage() {
  if (!AUTH_ON) notFound();
  return <div className="page signin"><SignIn /></div>;
}
