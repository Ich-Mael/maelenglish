/*
 * A picture behind a whole page, blurred and softened (My Courses, Story Mode episodes). One fixed
 * layer painted once — scrolling doesn't redraw it — so it stays light on low-end phones. The
 * page's root must be `relative z-10` (the layer sits just behind it). No hooks: server or client.
 */
export function PageBackdrop({ src }: { src: string }) {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized picture (or signed storage URL), shown blurred */}
      <img src={src} alt="" className="size-full scale-110 object-cover blur-xl" />
      <span className="absolute inset-0 bg-gradient-to-b from-white/45 via-white/60 to-brand-soft/80" />
    </div>
  );
}

/**
 * The brand background of the learner pages (My Courses): light blue, two soft glows (logo blue at the
 * top, logo red at the bottom) and a faint dot grid. CSS gradients only — no picture, no blur — so it
 * costs nothing on low-end phones and keeps text crisp.
 */
export function BrandBackdrop() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#f4f6fd]">
      <span className="absolute inset-0 bg-[radial-gradient(60rem_32rem_at_10%_-10%,rgb(54_79_171/0.16),transparent_70%),radial-gradient(44rem_28rem_at_100%_0%,rgb(54_79_171/0.08),transparent_70%),radial-gradient(40rem_26rem_at_95%_110%,rgb(255_87_87/0.12),transparent_70%)]" />
      <span className="absolute inset-0 bg-[radial-gradient(rgb(54_79_171/0.09)_1px,transparent_1px)] [mask-image:linear-gradient(to_bottom,black,transparent_70%)] bg-[size:22px_22px]" />
    </div>
  );
}
