import {
  ClerkProvider,
  Show,
  SignIn,
  SignUp,
  UserButton,
  useAuth,
} from '@clerk/react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  PUBLISHABLE_KEY,
  SIGN_IN_PATH,
  SIGN_UP_PATH,
  clerkConfigured,
  showsSignUp,
} from './clerk-token.ts';
import { usePathname } from '../admin/use-pathname.ts';
import { Mark, WORDMARK } from '../components/Mark.tsx';
import { briefStorage, waitingBrief } from '../templates/template-brief.ts';
import { ACCESS_SIGN_OUT_PATH, AUTH_MODE } from './mode.ts';
import {
  OwnerGate,
  OwnerSignInForm,
  OwnerSignOut,
  useOwnerSignedIn,
} from './owner.tsx';

export {
  clerkConfigured,
  getClerkToken,
  onClerkSessionChange,
} from './clerk-token.ts';

/** Wraps the app in `ClerkProvider` only when a key is actually present. */
export function ClerkRoot({ children }: { children: ReactNode }) {
  if (!clerkConfigured || !PUBLISHABLE_KEY) return children;
  return (
    <ClerkProvider
      publishableKey={PUBLISHABLE_KEY}
      afterSignOutUrl="/"
      // Both forms live in this shell rather than on Clerk's hosted Account
      // Portal, so "Sign up" on vibld.com and the link under the sign-in
      // form land on the same page, on this domain.
      signInUrl="/"
      signUpUrl={SIGN_UP_PATH}
    >
      {children}
    </ClerkProvider>
  );
}

/**
 * Gates `children` behind sign-in. A generation costs real model or sandbox
 * spend (docs/decisions.md L5/L7), so the builder itself -- not just the
 * endpoints it calls -- should be unreachable signed out, rather than
 * relying on every caller to notice the small `AuthStatus` affordance and a
 * 401 is enough of a gate.
 *
 * An unconfigured deployment (no publishable key: local `pnpm dev`, or a
 * preview build with no Clerk secret set) renders `children` directly --
 * there is no session to gate on, and `/api/plan` already falls back to the
 * deterministic fake rather than answering for real.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  // A copy signed in by owner password shows its own form; one behind
  // Cloudflare Access was signed in before the page loaded (D123).
  if (AUTH_MODE === 'owner') return <OwnerGate>{children}</OwnerGate>;
  if (!clerkConfigured) return children;
  return (
    <>
      <Show when="signed-in">{children}</Show>
      <Show when="signed-out">
        <SignInLanding />
      </Show>
    </>
  );
}

function SignInLanding() {
  // A path rather than a toggle, so vibld.com can link straight to the
  // sign-up form (`SITE.signUpUrl` in apps/marketing). The builder is
  // unreachable signed out either way; which form shows is the only thing
  // the path decides.
  const [waiting] = useState(() => waitingBrief(briefStorage()));
  const signingUp = showsSignUp(usePathname(), waiting !== null);
  return (
    <div className="auth-gate">
      <div className="auth-gate__brand">
        <span className="shell__logo">
          <Mark size={22} />
        </span>
        <div>
          <p className="shell__name">{WORDMARK}</p>
          <p className="shell__tagline">Vibe. Build. Ship.</p>
        </div>
      </div>
      {waiting ? (
        <p className="auth-gate__waiting">
          {waiting === 'design'
            ? 'Your design is ready to make your own.'
            : 'Your request is saved and ready to build.'}{' '}
          {signingUp
            ? 'Create a free account to continue.'
            : 'Sign in to continue.'}
        </p>
      ) : null}
      {signingUp ? (
        <SignUp signInUrl={waiting ? SIGN_IN_PATH : '/'} />
      ) : (
        <SignIn signUpUrl={SIGN_UP_PATH} />
      )}
    </div>
  );
}

/**
 * The header's sign-out affordance. Signing in itself now happens on
 * `SignInLanding` above (docs/decisions.md L5) -- the only thing a
 * signed-out caller can reach once `AuthGate` wraps the app -- so this is
 * just `UserButton`, wrapped the same defensive `Show` every other
 * signed-in-only widget in the header uses.
 */
export function AuthStatus() {
  if (AUTH_MODE === 'owner') {
    return (
      <div className="shell__auth">
        <OwnerSignOut />
      </div>
    );
  }
  if (AUTH_MODE === 'access') {
    return (
      <div className="shell__auth">
        <a className="button" href={ACCESS_SIGN_OUT_PATH}>
          Sign out
        </a>
      </div>
    );
  }
  if (!clerkConfigured) return null;
  return (
    <div className="shell__auth">
      <Show when="signed-in">
        <UserButton />
      </Show>
    </div>
  );
}

/**
 * Whether somebody is signed in: `null` until Clerk knows.
 *
 * For the one page that renders for everybody, a shared project's
 * (`SharedProjectPage`), which shows the same project either way and only
 * asks when somebody presses Remix. An unconfigured deployment has no
 * sessions and counts as signed in, as `AuthGate` treats it. Which of the
 * two functions this is is fixed when the module loads, so a component
 * calls the same hooks on every render.
 */
export const useSignedIn: () => boolean | null =
  AUTH_MODE === 'owner'
    ? () => useOwnerSignedIn()
    : clerkConfigured
      ? () => {
          const { isLoaded, isSignedIn } = useAuth();
          return isLoaded ? Boolean(isSignedIn) : null;
        }
      : () => true;

/**
 * Renders `children` only while somebody is signed in. Under Clerk that is
 * its own `Show`; under the owner's password and Cloudflare Access the
 * whole builder is already behind sign-in (D123), so nothing more to wait
 * for.
 */
export function SignedIn({ children }: { children: ReactNode }) {
  if (AUTH_MODE === 'clerk') return <Show when="signed-in">{children}</Show>;
  return children;
}

/**
 * Sign in without leaving the page, and come back to `returnTo` after,
 * whether the person signs in or signs up from here.
 *
 * Hash routing, because the page it sits on has an address of its own
 * (`/s/<token>`) and Clerk's steps must not replace it.
 */
export function SignInToContinue({
  returnTo,
  signUpUrl = SIGN_UP_PATH,
}: {
  returnTo: string;
  /** Where its "Sign up" link goes; a page that keeps its reader passes its own. */
  signUpUrl?: string;
}) {
  if (AUTH_MODE === 'owner') {
    return (
      <OwnerSignInForm onSignedIn={() => window.location.assign(returnTo)} />
    );
  }
  if (!clerkConfigured) return null;
  return (
    <SignIn
      routing="hash"
      forceRedirectUrl={returnTo}
      signUpForceRedirectUrl={returnTo}
      signUpUrl={signUpUrl}
    />
  );
}

/**
 * `SignInToContinue` with the sign-up form first, for a page whose reader
 * is more likely new than returning (the playbook, D326). Its "Sign in"
 * link goes to `signInUrl`, which should come back to the same page.
 */
export function SignUpToContinue({
  returnTo,
  signInUrl,
}: {
  returnTo: string;
  signInUrl: string;
}) {
  if (AUTH_MODE === 'owner') return <SignInToContinue returnTo={returnTo} />;
  if (!clerkConfigured) return null;
  return (
    <SignUp
      routing="hash"
      forceRedirectUrl={returnTo}
      signInForceRedirectUrl={returnTo}
      signInUrl={signInUrl}
    />
  );
}
