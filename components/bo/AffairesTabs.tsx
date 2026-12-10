import Link from "next/link";

// Sous-navigation deux couches de la section « Affaires » (v3.1bis,
// maquette « BO Zoho fusionné avec la carte ») : la première couche
// (BoHeader) mène aux sections ; cette seconde couche ouvre les
// écrans du flux affaires :
//   - Tampon Zoho (BOA-2)         → /affaires/tampon
//   - Due Diligence (BOA-4)       → /affaires/due-diligence
//   - Affaires notées (BOA-5)     → /affaires/notees
//   - Affaires à simuler (BOA-6)  → /affaires/a-simuler
//   - Envoi (BOA-7)               → /affaires/envoi
//   - Critères (BOA-8)            → /affaires/criteres
// L'accueil BOA-1 (/affaires) reste un écran de la première couche.
// Composant SERVEUR pur : l'onglet actif est passé en prop par chaque
// page (même contrat que ClubsTabs), style .clb-subtabs réutilisé.

const ONGLETS: { id: string; href: string; label: string }[] = [
  { id: "tampon", href: "/affaires/tampon", label: "Tampon Zoho" },
  {
    id: "diligence",
    href: "/affaires/due-diligence",
    label: "Due Diligence",
  },
  { id: "notees", href: "/affaires/notees", label: "Affaires notées" },
  {
    id: "simuler",
    href: "/affaires/a-simuler",
    label: "Affaires à simuler",
  },
  { id: "envoi", href: "/affaires/envoi", label: "Envoi" },
  { id: "criteres", href: "/affaires/criteres", label: "Critères" },
];

export default function AffairesTabs({ actif }: { actif: string }) {
  return (
    <nav className="clb-subtabs" aria-label="Sections affaires">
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
