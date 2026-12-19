import type { Metadata } from "next";

import { AuthCard } from "@/components/auth/AuthCard";
import { LoginForm } from "@/components/auth/LoginForm";
import { LINK_INVALID } from "@/content/auth";
import { safeNext } from "@/lib/safe-next";

export const metadata: Metadata = { title: "Sign In | Igbo Union of Saint Louis" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <AuthCard title="Sign In" intro="For Union officers and members.">
      {error === "link" ? (
        <p role="alert" className="mb-4 rounded-md bg-red-50 p-3 text-sm text-brand-red">
          {LINK_INVALID}
        </p>
      ) : null}
      <LoginForm next={safeNext(next)} />
      <p className="mt-6 text-sm text-muted">
        Forgot your password, or not a member yet? Contact a Union officer, or <a href="/join" className="font-semibold text-brand-green underline">apply to join</a>.
      </p>
    </AuthCard>
  );
}
