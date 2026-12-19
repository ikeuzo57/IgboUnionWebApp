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
  return (
    <AuthCard title="Choose a Password" intro="You will use it, with your email address, to sign in.">
      <SetPasswordForm />
    </AuthCard>
  );
}
