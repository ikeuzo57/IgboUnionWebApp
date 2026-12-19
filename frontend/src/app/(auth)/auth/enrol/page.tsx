import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AuthCard } from "@/components/auth/AuthCard";
import { Unavailable } from "@/components/auth/Unavailable";
import { EnrolForm } from "@/components/auth/EnrolForm";
import { safeNext } from "@/lib/safe-next";
import { codeUrl } from "@/lib/second-step";
import { readSecondStep } from "@/lib/supabase/factors";
import { createSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Set Up Your Second Step | Igbo Union of Saint Louis" };

export default async function EnrolPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  const supabase = await createSupabase();
  const step = supabase ? await readSecondStep(supabase).catch(() => undefined) : null;
  if (step === undefined) return <Unavailable title="Set Up Your Second Step" />;
  if (!step) redirect("/login");
  // Someone who already has an authenticator proves it before adding another.
  if (step.verified.length > 0 && !step.passed) redirect(codeUrl("/account"));
  return (
    <AuthCard title="Set Up Your Second Step" intro="A code from your phone, as well as your password, protects the Union's records.">
      <EnrolForm next={next} />
    </AuthCard>
  );
}
