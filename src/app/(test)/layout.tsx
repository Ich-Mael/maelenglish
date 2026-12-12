import Image from "next/image";
import Link from "next/link";
import { X } from "lucide-react";

/** Full-screen pages (the placement test): no site menu or footer, only the logo and a way out. */
export default function FocusLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col bg-[#F0F4FB]">
      <header className="no-print sticky top-0 z-30 border-b-2 border-primary bg-white">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between gap-3 px-4">
          <Link href="/" aria-label="MaelEnglish, accueil">
            <Image src="/images/maelenglish-logo.webp" alt="MaelEnglish" width={150} height={36} className="h-8 w-auto" priority />
          </Link>
          <Link href="/test-de-niveau" className="flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold text-muted-foreground hover:bg-muted">
            <X className="size-4" aria-hidden /> Quitter le test
          </Link>
        </div>
      </header>
      <main id="contenu-principal" className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:py-10">
        {children}
      </main>
    </div>
  );
}
