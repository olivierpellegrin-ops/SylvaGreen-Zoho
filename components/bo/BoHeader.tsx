"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";

const TABS: { href: string; label: string }[] = [
  { href: "/affaires", label: "Accueil" },
  { href: "/affaires/tampon", label: "Tampon Zoho" },
  { href: "/affaires/due-diligence", label: "Due diligence" },
  { href: "/affaires/notees", label: "Affaires notées" },
  { href: "/affaires/a-simuler", label: "Affaires à simuler" },
  { href: "/affaires/envoi", label: "Envoi" },
  { href: "/affaires/criteres", label: "Critères" },
  { href: "/clubs", label: "Clubs" },
];

// Header + navigation transposés de la maquette (header.maq + nav.tabs).
export default function BoHeader({ who }: { who: string }) {
  const pathname = usePathname();
  return (
    <header className="maq">
      <div className="logo">
        SYLVAGREEN CAPITAL <em>· Gestion des affaires</em>
      </div>
      <nav className="tabs">
        {TABS.map((t) => {
          const on = pathname === t.href;
          return (
            <Link key={t.href} href={t.href} className={on ? "on" : ""}>
              {t.label}
            </Link>
          );
        })}
      </nav>
      <span className="who">{who}</span>
      <button className="logout" onClick={() => signOut({ redirectTo: "/login" })}>
        Déconnexion
      </button>
    </header>
  );
}
