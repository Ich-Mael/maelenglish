import { Suspense } from "react";
import { connection } from "next/server";
import Image from "next/image";
import Link from "next/link";
import { BookOpen, LayoutGrid, MessagesSquare } from "lucide-react";
import { StatsBar, StatsBarFallback } from "@/components/gamify/stats-bar";
import { SoundToggle } from "@/components/gamify/sound-toggle";
import { RewardCenter } from "@/components/gamify/reward-center";
import { OfflineSync } from "@/components/pwa/pwa-client";
import { LogoutButton } from "@/components/pwa/logout-button";
import { UserChip } from "@/components/account/user-chip";
import { ScrollHeader } from "@/components/site/scroll-header";
import { WordLookup } from "@/components/learn/word-lookup";
import { getCurrentUser } from "@/lib/auth/dal";
import { featureStates } from "@/lib/features";

/* Three links only (owner decision 2026-11-22): the rest — challenges, progress, notebook, dictionary, account — is on « My Learning Space ». */
const NAV = [
  { href: "/mes-cours", label: "My Courses", short: "Courses", icon: BookOpen },
  { href: "/partenaire", label: "Talk with Team Ish", short: "Team Ish", icon: MessagesSquare, brand: true, feature: "talk" },
  { href: "/mon-espace", label: "My Learning Space", short: "My Space", icon: LayoutGrid },
] as const;
/** Shown while the launch switches load: only the links that are always on (no flash of a hidden feature). */
const ALWAYS = NAV.filter((l) => !("feature" in l));

/** Signed-in shell: top bar (stats) + bottom tab bar on phones; celebrations live here so they survive navigation. */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    // English UI (owner decision 2026-11-22); French content inside is marked lang="fr".
    <div lang="en" className="flex flex-1 flex-col pb-16 md:pb-0">
      <a href="#contenu-app" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-xl focus:bg-card focus:px-4 focus:py-2 focus:shadow-lg">
        Skip to content
      </a>
      {/* Turns navy once the page is scrolled (same as the public site header). */}
      <ScrollHeader>
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-3 sm:gap-4 sm:px-4">
          <Link href="/" aria-label="MaelEnglish — home" className="relative shrink-0">
            <Image src="/images/maelenglish-logo.webp" alt="MaelEnglish" width={800} height={175} className="h-auto w-24 transition-opacity duration-300 group-data-[scrolled=true]/hdr:opacity-0 sm:w-32" />
            {/* Light wordmark on the navy (scrolled) bar. */}
            <Image src="/images/maelenglish-mark-light.webp" alt="" width={800} height={175} className="absolute inset-0 h-auto w-24 opacity-0 transition-opacity duration-300 group-data-[scrolled=true]/hdr:opacity-100 sm:w-32" />
          </Link>
          <Suspense fallback={<DesktopNav links={ALWAYS} />}>
            <Nav variant="desktop" />
          </Suspense>
          <div className="ml-auto flex min-w-0 items-center gap-1">
            <Suspense fallback={<StatsBarFallback />}>
              <StatsBar />
            </Suspense>
            <SoundToggle />
            <Suspense>
              <UserChip className="max-w-28 transition-colors sm:max-w-44 md:shrink-0 group-data-[scrolled=true]/hdr:text-white group-data-[scrolled=true]/hdr:hover:bg-white/10" />
            </Suspense>
            {/* Phones: sign out from « Account » (bottom tab bar), so the username always fits. */}
            <LogoutButton variant="compact" className="hidden md:inline-flex" />
          </div>
        </div>
      </ScrollHeader>
      <OfflineSync />
      <main id="contenu-app" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-8">{children}</main>
      <Suspense fallback={<PhoneNav links={ALWAYS} />}>
        <Nav variant="phone" />
      </Suspense>
      <RewardCenter />
      {/* « Tap a word »: long-press / double-click an English word → its dictionary card. */}
      <Suspense>
        <Lookup />
      </Suspense>
    </div>
  );
}

type NavLink = (typeof NAV)[number];

/** Links of features not launched yet are left out for learners (Admin → Features). */
async function Nav({ variant }: { variant: "desktop" | "phone" }) {
  await connection();
  const [me, states] = await Promise.all([getCurrentUser(), featureStates()]);
  const links = NAV.filter((n) => !("feature" in n) || me?.isStaff || states[n.feature]);
  return variant === "desktop" ? <DesktopNav links={links} /> : <PhoneNav links={links} />;
}

function DesktopNav({ links }: { links: readonly NavLink[] }) {
  return (
    <nav aria-label="Navigation" className="hidden gap-1 md:flex">
      {links.map((n) => (
        <Link key={n.href} href={n.href} title={n.label} className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-sm font-semibold whitespace-nowrap lg:px-3 text-ink/80 transition-colors hover:bg-brand-soft hover:text-brand-deep group-data-[scrolled=true]/hdr:text-white/85 group-data-[scrolled=true]/hdr:hover:bg-white/10 group-data-[scrolled=true]/hdr:hover:text-white">
          <n.icon className="size-4.5" aria-hidden />
          {/* Short labels on small desktops, full labels from lg. */}
          {"brand" in n ? (
            // Brand colours: « Talk with » red, « Team Ish » blue (white on the scrolled navy bar).
            <span>
              <span className="hidden text-coral-dark lg:inline group-data-[scrolled=true]/hdr:text-coral">Talk with </span>
              <span className="text-primary group-data-[scrolled=true]/hdr:text-white">Team Ish</span>
            </span>
          ) : (
            <>
              <span className="lg:hidden">{n.short}</span>
              <span className="hidden lg:inline">{n.label}</span>
            </>
          )}
        </Link>
      ))}
    </nav>
  );
}

function PhoneNav({ links }: { links: readonly NavLink[] }) {
  return (
    <nav aria-label="Navigation" className="fixed inset-x-0 bottom-0 z-30 grid border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden" style={{ gridTemplateColumns: `repeat(${links.length}, minmax(0, 1fr))` }}>
      {links.map((n) => (
        <Link key={n.href} href={n.href} className="flex min-w-0 flex-col items-center gap-0.5 py-2 text-xs font-semibold text-ink/75">
          <n.icon className={"brand" in n ? "size-5.5 text-coral" : "size-5.5"} aria-hidden /> <span className={"brand" in n ? "text-primary" : undefined}>{n.short}</span>
        </Link>
      ))}
    </nav>
  );
}

/** « Tap a word » once Dictionary & My Notebook is launched (staff always). */
async function Lookup() {
  await connection();
  const [me, states] = await Promise.all([getCurrentUser(), featureStates()]);
  return me?.isStaff || states.dictionary ? <WordLookup /> : null;
}
