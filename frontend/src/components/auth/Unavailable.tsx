import { AUTH_UNAVAILABLE } from "@/content/auth";

import { AuthCard } from "./AuthCard";

export function Unavailable({ title }: { title: string }) {
  return (
    <AuthCard title={title}>
      <p role="alert" className="text-sm text-brand-red">
        {AUTH_UNAVAILABLE}
      </p>
    </AuthCard>
  );
}
