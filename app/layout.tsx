import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Gestion des affaires — SylvaGreen Capital",
  description: "Back-office Zoho CRM : tampon, due diligence notée /20, envoi au jeu SylvaGreen Club.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
