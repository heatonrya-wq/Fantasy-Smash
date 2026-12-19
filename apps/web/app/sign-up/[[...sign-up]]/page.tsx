import { SignUp } from '@clerk/nextjs';
import { notFound } from 'next/navigation';
import { AUTH_ON } from '../../../lib/auth';

export const metadata = { title: 'Sign up' };

export default function SignUpPage() {
  if (!AUTH_ON) notFound();
  return <div className="page signin"><SignUp /></div>;
}
