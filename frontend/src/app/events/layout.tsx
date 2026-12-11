import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

// Header and footer move to a shared public layout when the other public pages are built.
export default function EventsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader current="Programs & Events" />
      {children}
      <SiteFooter />
    </>
  );
}
