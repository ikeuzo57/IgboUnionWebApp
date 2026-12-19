import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AuthCard } from "@/components/auth/AuthCard";
import { Unavailable } from "@/components/auth/Unavailable";
import { SetPasswordForm } from "@/components/auth/SetPasswordForm";
import { codeUrl } from "@/lib/second-step";
import { readSecondStep } from "@/lib/supabase/factors";
import { createSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Choose a Password | Igbo Union of Saint Louis" };

export default async function SetPasswordPage() {
  const supabase = await createSupabase();
  const claims = supabase ? (await supabase.auth.getClaims()).data?.claims : null;
  // The invitation link signs the person in; without that there is nothing to set a password for.
  if (!supabase || !claims) redirect("/login");
  // A reset by someone with an authenticator needs its code first.
  const step = await readSecondStep(supabase).catch(() => undefined);
  if (step === undefined) return <Unavailable title="Choose a Password" />;
  if (step && step.verified.length > 0 && !step.passed) redirect(codeUrl("/auth/set-password"));
  // Naming the account lets the person notice if a link took them to someone else's.
  const email = typeof claims.email === "string" ? claims.email : null;
  return (
    <AuthCard title="Choose a Password" intro={email ? `Setting the password for ${email}. You will use it, with that address, to sign in.` : "You will use it, with your email address, to sign in."}>
      <SetPasswordForm />
    </AuthCard>
  );
}
