"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";

// Navigation deux couches (v3.1bis, maquette « BO Zoho fusionné avec la
// carte ») : la PREMIÈRE couche ci-dessous mène aux sections du
// back-office — Accueil (BOA-1), Affaires (le flux complet, détaillé
// par la seconde couche AffairesTabs : Tampon Zoho, Due Diligence,
// Affaires notées, Affaires à simuler, Envoi, Critères) et Clubs
// (détaillé par ClubsTabs). « Accueil » n'est actif que sur l'écran
// BOA-1 exact ; « Affaires » couvre toutes les pages /affaires/* ;
// « Clubs » couvre /clubs*.
const TABS: { href: string; label: string; actif: (p: string) => boolean }[] = [
  { href: "/affaires", label: "Accueil", actif: (p) => p === "/affaires" },
  {
    href: "/affaires/tampon",
    label: "Affaires",
    actif: (p) => p.startsWith("/affaires/"),
  },
  { href: "/clubs", label: "Clubs", actif: (p) => p.startsWith("/clubs") },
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
          const on = t.actif(pathname);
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
