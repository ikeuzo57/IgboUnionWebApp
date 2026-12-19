import type { Metadata } from "next";
import Link from "next/link";

import { AuthCard, PRIMARY_BUTTON } from "@/components/auth/AuthCard";
import { LINK_INVALID } from "@/content/auth";

import { acceptLink } from "./actions";

export const metadata: Metadata = { title: "Accept Invitation | Igbo Union of Saint Louis" };

const TOKEN_SHAPE = /^[A-Za-z0-9._-]{8,300}$/;

// Opening the link only shows this page. The one-time token is used when the person presses the
// button, because email security scanners open every link in a message and would otherwise use
// it up before the person ever sees it.
export default async function CallbackPage({ searchParams }: { searchParams: Promise<{ token_hash?: string; type?: string }> }) {
  const { token_hash: tokenHash = "", type } = await searchParams;
  const valid = TOKEN_SHAPE.test(tokenHash) && (type === "invite" || type === "recovery");
  if (!valid) {
    return (
      <AuthCard title="Link Not Valid">
        <p role="alert" className="text-sm">{LINK_INVALID}</p>
        <Link href="/login" className="mt-4 inline-block font-semibold text-brand-green underline">
          Go to sign in
        </Link>
      </AuthCard>
    );
  }
  const invite = type === "invite";
  return (
    <AuthCard
      title={invite ? "Accept Your Invitation" : "Reset Your Password"}
      intro={invite ? "You have been invited to the Igbo Union of Saint Louis site. Continue to choose your password." : "Continue to choose a new password."}
    >
      <form action={acceptLink}>
        <input type="hidden" name="token_hash" value={tokenHash} />
        <input type="hidden" name="type" value={type} />
        <button type="submit" className={PRIMARY_BUTTON}>
          {invite ? "Accept Invitation" : "Continue"}
        </button>
      </form>
    </AuthCard>
  );
}
