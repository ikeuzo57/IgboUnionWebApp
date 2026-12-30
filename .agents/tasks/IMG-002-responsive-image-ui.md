# IMG-002 — Responsive image components and public display
## ROLE
Senior Next.js/React UI engineer using image-management, nextjs and testing skills.
## TASK
As a visitor, I can see crisp photos in the approved layout without unnecessary download size, and as an authorized editor I can preview an upload with size, focal point and alt text guidance.
## CONTEXT
Blueprint v3.6 §33; original approved UI screens; docs/architecture/image-management.md; depends on IMG-001 and public event proof slice. Initially use existing curated public sample/hero and approved published media; wire published manifest when owner publish workflow exists.
## CONSTRAINTS
Do not change approved layouts or substitute photos; preserve aspect and focal point; static Next.js Image, existing pre-generated public srcSet variants without double optimization; private same-origin no-store proxy, no shared optimizer. Role/owner access server-side only. No new public upload form.
## UNCERTAINTY
Measure actual slot size and approved crop; if source insufficient, warn rather than upscale; don't use unauthorised real people's photos.
## INPUT
Hero, event/newsletter card, gallery (grid/lightbox), board portrait, avatar and sponsor slots; approved reference; IMG-001 manifest.
## OUTPUT
Reusable ResponsiveImage and upload/preview components, typed client integration, responsive widths, fallback and a11y, Playwright visual/network evidence.
## ACCEPTANCE CRITERIA
- [ ] At 375/768/1440/1920 px approved design remains unchanged; hero/people/Arch remain legible; no stretch; logos contained.
- [ ] Correct selected srcSet variant and reserved geometry, only visible LCP hero eager/preloaded; below-fold images lazy.
- [ ] Gallery full aspect viewer and keyboard control; missing image fallback; descriptive alt or explicitly decorative.
- [ ] Private images show only for eligible viewer, proxy no-store and not via shared optimizer; errors and progress tested.
- [ ] Lint/typecheck/unit/build and visual/network checks pass.
