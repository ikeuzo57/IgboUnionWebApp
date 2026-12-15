import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader current="Contact" />
      {children}
      <SiteFooter />
    </>
  );
}
