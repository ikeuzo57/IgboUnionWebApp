import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AuthCard } from "@/components/auth/AuthCard";
import { SetPasswordForm } from "@/components/auth/SetPasswordForm";
import { createSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Choose a Password | Igbo Union of Saint Louis" };

export default async function SetPasswordPage() {
  const supabase = await createSupabase();
  const claims = supabase ? (await supabase.auth.getClaims()).data?.claims : null;
  // The invitation link signs the person in; without that there is nothing to set a password for.
  if (!claims) redirect("/login");
  // Naming the account lets the person notice if a link took them to someone else's.
  const email = typeof claims.email === "string" ? claims.email : null;
  return (
    <AuthCard title="Choose a Password" intro={email ? `Setting the password for ${email}. You will use it, with that address, to sign in.` : "You will use it, with your email address, to sign in."}>
      <SetPasswordForm />
    </AuthCard>
  );
}
