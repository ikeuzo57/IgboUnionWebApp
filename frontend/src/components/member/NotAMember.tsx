import Link from "next/link";

import { NOT_A_MEMBER_TEXT, NOT_A_MEMBER_TITLE } from "@/content/member";

export function NotAMember() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-20 text-center">
      <h1 className="font-serif text-3xl font-bold">{NOT_A_MEMBER_TITLE}</h1>
      <p className="mt-3 text-muted">{NOT_A_MEMBER_TEXT}</p>
      <Link href="/account" prefetch={false} className="mt-6 inline-block font-semibold text-brand-green underline">
        Your account
      </Link>
    </main>
  );
}
