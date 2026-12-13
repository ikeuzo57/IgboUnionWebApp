import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export default function AboutLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader current="About Us" />
      {children}
      <SiteFooter />
    </>
  );
}
