import { Show, SignInButton, UserButton } from '@clerk/nextjs';
import Link from 'next/link';

/** Header account controls. Rendered only when sign-in is on. */
export function AccountLink() {
  return (
    <div className="account">
      <Show when="signed-out"><SignInButton><button type="button" className="signin-btn">Sign in</button></SignInButton></Show>
      <Show when="signed-in"><Link href="/account">Account</Link><UserButton appearance={{ elements: { userButtonAvatarBox: { width: 36, height: 36 } } }} /></Show>
    </div>
  );
}
