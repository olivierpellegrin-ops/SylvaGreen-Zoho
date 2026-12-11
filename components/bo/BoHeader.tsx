"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";

// Navigation deux couches (v3.1bis, maquette « BO Zoho fusionné avec la
// carte ») : la PREMIÈRE couche ci-dessous mène aux sections du
// back-office — Accueil (la carte des clubs CLB-1), Affaires (le flux
// complet, détaillé par la seconde couche AffairesTabs : Tampon Zoho,
// Due Diligence, Affaires notées, Affaires à simuler, Envoi,
// Critères), Clubs (détaillé par ClubsTabs) et Administrateur (écran à
// venir). « Accueil » n'est actif que sur l'écran /affaires exact ;
// « Affaires » couvre toutes les pages /affaires/* ; « Clubs » couvre
// /clubs* ; « Administrateur » couvre /administrateur*.
const TABS: { href: string; label: string; actif: (p: string) => boolean }[] = [
  { href: "/affaires", label: "Accueil", actif: (p) => p === "/affaires" },
  {
    href: "/affaires/tampon",
    label: "Affaires",
    actif: (p) => p.startsWith("/affaires/"),
  },
  { href: "/clubs", label: "Clubs", actif: (p) => p.startsWith("/clubs") },
  {
    href: "/administrateur",
    label: "Administrateur",
    actif: (p) => p.startsWith("/administrateur"),
  },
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
      {/* Finitions C9 : le libellé de session ne s'affiche que s'il
          y a un nom réel — le fallback « Administrateur » doublonnait
          l'onglet Administrateur juste à côté (retour d'Olivier). */}
      {who && who !== "Administrateur" && <span className="who">{who}</span>}
      <button className="logout" onClick={() => signOut({ redirectTo: "/login" })}>
        Déconnexion
      </button>
    </header>
  );
}
