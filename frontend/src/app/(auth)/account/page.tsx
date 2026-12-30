import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthCard, PRIMARY_BUTTON } from "@/components/auth/AuthCard";
import { LAST_AUTHENTICATOR, ROLE_LABELS } from "@/content/auth";
import { visibleSections } from "@/lib/portal";
import { MAX_AUTHENTICATORS, enrolUrl, nextStep } from "@/lib/second-step";
import { readSecondStep } from "@/lib/supabase/factors";
import { createSupabase } from "@/lib/supabase/server";
import { getMe } from "@/services/session";

import { removeAuthenticator, signOut } from "./actions";
import { noticeFor } from "@/lib/notices";

export const metadata: Metadata = { title: "Your Account | Igbo Union of Saint Louis" };

const NOTICES: Record<string, string> = {
  last: LAST_AUTHENTICATOR,
  failed: "That authenticator could not be removed. Please try again.",
};

async function load() {
  const me = await getMe();
  if (!me) return { me: null, step: null };
  const supabase = await createSupabase();
  return { me, step: supabase ? await readSecondStep(supabase) : null };
}

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const notice = noticeFor(NOTICES, (await searchParams).notice);
  let loaded;
  try {
    loaded = await load();
  } catch {
    return (
      <AuthCard title="Your Account">
        <p role="alert" className="text-sm text-brand-red">
          We could not load your account right now. Please try again in a moment.
        </p>
      </AuthCard>
    );
  }
  const { me, step } = loaded;
  // The proxy only checks that a session cookie exists; FastAPI is what decided this one is no good.
  if (!me || !step) redirect("/login?next=%2Faccount");
  // Someone who still has the second step to do, or to set up, goes there first.
  const destination = nextStep({ hasAuthenticator: step.verified.length > 0, passed: me.mfa_verified, required: me.mfa_required, next: "/account" });
  if (destination !== "/account") redirect(destination);
  return (
    <AuthCard title="Your Account">
      <dl className="space-y-4 text-sm">
        <div>
          <dt className="font-bold">Email</dt>
          <dd className="text-muted">{me.email ?? "Not available"}</dd>
        </div>
        <div>
          <dt className="font-bold">Role</dt>
          <dd className="text-muted">
            {me.roles.length > 0 ? me.roles.map((role) => ROLE_LABELS[role] ?? role).join(", ") : "No role assigned yet"}
          </dd>
        </div>
      </dl>
      {me.roles.includes("MEMBER") ? (
        <p className="mt-4 text-sm">
          <Link href="/member" prefetch={false} className="font-semibold text-brand-green underline">
            Open the Member Portal
          </Link>
        </p>
      ) : null}
      {visibleSections(me.permissions).length > 0 ? (
        <p className="mt-4 text-sm">
          <Link href="/admin" prefetch={false} className="font-semibold text-brand-green underline">
            Open the Admin Portal
          </Link>
        </p>
      ) : null}
      <section aria-labelledby="second-step" className="mt-6 border-t border-gray-200 pt-5 text-sm">
        <h2 id="second-step" className="font-bold">
          Second sign-in step
        </h2>
        {notice ? (
          <p role="alert" className="mt-2 text-brand-red">
            {notice}
          </p>
        ) : null}
        {step.verified.length === 0 ? (
          <p className="mt-2 text-muted">Off. You can protect your account with an authenticator app.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {step.verified.map((authenticator) => (
              <li key={authenticator.id} className="flex items-center justify-between gap-3">
                <span className="text-muted">{authenticator.name}</span>
                <form action={removeAuthenticator}>
                  <input type="hidden" name="factor_id" value={authenticator.id} />
                  <button type="submit" className="font-semibold text-brand-red underline" aria-label={`Remove ${authenticator.name}`}>
                    Remove
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        {step.verified.length < MAX_AUTHENTICATORS ? (
          <Link href={enrolUrl("/account")} prefetch={false} className="mt-3 inline-block font-semibold text-brand-green underline">
            {step.verified.length === 0 ? "Set up an authenticator" : "Add a backup authenticator"}
          </Link>
        ) : null}
      </section>
      <form action={signOut} className="mt-6">
        <button type="submit" className={PRIMARY_BUTTON}>
          Sign Out
        </button>
      </form>
    </AuthCard>
  );
}
