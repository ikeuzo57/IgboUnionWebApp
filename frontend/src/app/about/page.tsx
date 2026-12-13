import type { Metadata } from "next";
import Image from "next/image";

import { DocumentIcon, GlobeIcon, GraduationIcon, HeartHandIcon, LeafIcon } from "@/components/icons";
import { PageBanner } from "@/components/PageBanner";
import { ABOUT_STRAPLINE, PILLARS, QUOTE, STORY, VISION } from "@/content/about";

export const metadata: Metadata = {
  title: "About Us | Igbo Union of Saint Louis",
  description: "Who the Igbo Union of Saint Louis is and what it stands for.",
};

// The section menu lists only sections that have approved text (see content/about.ts).
const SECTIONS = [
  { id: "our-story", label: "Our Story", icon: DocumentIcon },
  { id: "our-vision", label: "Our Vision", icon: GlobeIcon },
];

const PILLAR_ICONS = { leaf: LeafIcon, heart: HeartHandIcon, graduation: GraduationIcon, globe: GlobeIcon };

export default function AboutPage() {
  return (
    <main>
      <PageBanner title="About Us" strapline={ABOUT_STRAPLINE} />

      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[16rem_1fr] lg:gap-12">
        <nav aria-label="About sections">
          <ul className="flex flex-wrap gap-2 lg:flex-col">
            {SECTIONS.map(({ id, label, icon: Icon }, index) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className={`flex items-center gap-3 rounded-lg px-4 py-3 text-sm font-semibold ${
                    index === 0 ? "bg-brand-green text-white" : "hover:bg-brand-green-soft"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 space-y-14">
          <section id="our-story" aria-labelledby="our-story-heading" className="scroll-mt-6">
            <h2 id="our-story-heading" className="font-serif text-3xl font-bold">
              Our Story
            </h2>
            {STORY.map((paragraph) => (
              <p key={paragraph} className="mt-4 max-w-3xl leading-relaxed text-muted">
                {paragraph}
              </p>
            ))}

            <figure className="mx-auto mt-10 max-w-2xl text-center">
              <blockquote className="font-serif text-xl italic">&ldquo;{QUOTE.text}&rdquo;</blockquote>
              <figcaption className="mt-3 text-sm text-muted">&mdash; {QUOTE.by}</figcaption>
            </figure>

            <ul className="mt-10 grid grid-cols-2 gap-6 text-center md:grid-cols-4">
              {PILLARS.map(({ title, text, icon }, index) => {
                const Icon = PILLAR_ICONS[icon];
                return (
                  <li key={title}>
                    <span
                      className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full text-white ${
                        index % 2 === 0 ? "bg-brand-green" : "bg-brand-gold-dark"
                      }`}
                    >
                      <Icon className="h-7 w-7" />
                    </span>
                    <h3 className="mt-3 font-bold">{title}</h3>
                    <p className="mt-1 text-sm text-muted">{text}</p>
                  </li>
                );
              })}
            </ul>
          </section>

          <section id="our-vision" aria-labelledby="our-vision-heading" className="scroll-mt-6">
            <div className="grid items-center gap-6 md:grid-cols-[1fr_20rem]">
              <div>
                <h2 id="our-vision-heading" className="font-serif text-3xl font-bold">
                  Our Vision
                </h2>
                <p className="mt-4 leading-relaxed text-muted">{VISION}</p>
              </div>
              <Image
                src="/images/hero/hero.webp"
                alt=""
                width={1800}
                height={720}
                unoptimized
                className="h-44 w-full rounded-xl object-cover object-[62%_center]"
              />
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
