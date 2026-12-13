import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export default function GalleryLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader current="Gallery" />
      {children}
      <SiteFooter />
    </>
  );
}
