import { Show, SignInButton, UserButton } from '@clerk/nextjs';
import Link from 'next/link';

/** Header account controls. Rendered only when sign-in is on. */
export function AccountLink() {
  return (
    <div className="account">
      <Show when="signed-out"><SignInButton><button type="button">Sign in</button></SignInButton></Show>
      <Show when="signed-in"><Link href="/account">Account</Link><UserButton /></Show>
    </div>
  );
}
