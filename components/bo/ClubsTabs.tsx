import Link from "next/link";

// Sous-navigation 2 couches des onglets « Clubs » (v3.1bis) : la première
// couche (BO Header) mène à /clubs ; cette seconde couche ouvre les
// écrans de pilotage des clubs investisseurs :
//   - Tampon joueurs (CLB-4) → /clubs/joueurs
//   - Animateurs (ADM-1)   → /clubs/animateurs
//   - Console (CLB-6)     → /clubs/console
// La carte des clubs (CLB-1) vit depuis la fusion v3.1 sur l'écran
// d'accueil (/affaires) : /clubs redirige vers /clubs/joueurs.
// Les fiches CLB-2/3/5 et ADM-2 sont des détours depuis ces écrans et ne
// portent pas d'onglet. Composant SERVEUR pur : l'onglet actif est passé en
// prop par chaque page (pas de usePathname, pas de JS client).
// L'onglet « Animateurs » (ADM-1) est arrivé avec la brique C7 ; la
// vitrine régionale (CLB-V) a été livrée en C8 côté jeu (page Vitrine
// du front-office) : le BO n'en porte pas d'écran, il lit les mêmes
// données.

const ONGLETS: { id: string; href: string; label: string }[] = [
  { id: "joueurs", href: "/clubs/joueurs", label: "Tampon joueurs" },
  { id: "animateurs", href: "/clubs/animateurs", label: "Animateurs" },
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
