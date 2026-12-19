import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AuthCard } from "@/components/auth/AuthCard";
import { Unavailable } from "@/components/auth/Unavailable";
import { VerifyCodeForm } from "@/components/auth/VerifyCodeForm";
import { safeNext } from "@/lib/safe-next";
import { enrolUrl } from "@/lib/second-step";
import { readSecondStep } from "@/lib/supabase/factors";
import { createSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Enter Your Code | Igbo Union of Saint Louis" };

export default async function VerifyCodePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  const supabase = await createSupabase();
  const step = supabase ? await readSecondStep(supabase).catch(() => undefined) : null;
  if (step === undefined) return <Unavailable title="Enter Your Code" />;
  if (!step) redirect("/login");
  if (step.verified.length === 0) redirect(enrolUrl(next));
  return (
    <AuthCard title="Enter Your Code" intro="Open your authenticator app and enter the code for the Igbo Union.">
      <VerifyCodeForm authenticators={step.verified} next={next} />
      <p className="mt-5 text-sm text-muted">Lost your phone? Ask a Union officer to help you set it up again.</p>
    </AuthCard>
  );
}
