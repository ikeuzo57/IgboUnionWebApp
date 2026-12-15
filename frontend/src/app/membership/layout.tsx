import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export default function MembershipLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader current="Membership" />
      {children}
      <SiteFooter />
    </>
  );
}
