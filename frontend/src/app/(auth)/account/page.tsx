import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AuthCard, PRIMARY_BUTTON } from "@/components/auth/AuthCard";
import { ROLE_LABELS } from "@/content/auth";
import { getMe } from "@/services/session";

import { signOut } from "./actions";

export const metadata: Metadata = { title: "Your Account | Igbo Union of Saint Louis" };

export default async function AccountPage() {
  let me;
  try {
    me = await getMe();
  } catch {
    return (
      <AuthCard title="Your Account">
        <p role="alert" className="text-sm text-brand-red">
          We could not load your account right now. Please try again in a moment.
        </p>
      </AuthCard>
    );
  }
  // The proxy only checks that a session cookie exists; FastAPI is what decided this one is no good.
  if (!me) redirect("/login?next=%2Faccount");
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
      {me.mfa_required && !me.mfa_verified ? (
        <p role="status" className="mt-5 rounded-md bg-brand-green-soft p-3 text-sm text-brand-green-dark">
          Your role needs a second sign-in step before officer tools can be used. Setting it up will be available soon.
        </p>
      ) : null}
      <form action={signOut} className="mt-6">
        <button type="submit" className={PRIMARY_BUTTON}>
          Sign Out
        </button>
      </form>
    </AuthCard>
  );
}
