import Link from "next/link";

// Sous-navigation 2 couches des onglets « Clubs » (v3.1bis) : la première
// couche (BO Header) mène à /clubs ; cette seconde couche ouvre les
// écrans de pilotage des clubs investisseurs :
//   - Carte (CLB-1)        → /clubs
//   - Tampon joueurs (CLB-4) → /clubs/joueurs
//   - Console (CLB-6)     → /clubs/console
// Les fiches CLB-2/3/5 sont des détours depuis ces écrans et ne portent
// pas d'onglet. Composant SERVEUR pur : l'onglet actif est passé en
// prop par chaque page (pas de usePathname, pas de JS client).
// L'onglet « ADM » (animateurs) et la vitrine régionale arriveront avec
// les briques C7/C8.

const ONGLETS: { id: string; href: string; label: string }[] = [
  { id: "carte", href: "/clubs", label: "Carte" },
  { id: "joueurs", href: "/clubs/joueurs", label: "Tampon joueurs" },
  { id: "console", href: "/clubs/console", label: "Console" },
];

export default function ClubsTabs({ actif }: { actif: string }) {
  return (
    <nav className="clb-subtabs" aria-label="Sections clubs">
      {ONGLETS.map((o) => (
        <Link
          key={o.id}
          href={o.href}
          className={o.id === actif ? "actif" : undefined}
        >
          {o.label}
        </Link>
      ))}
    </nav>
  );
}
