import { PrismaClient } from "../../generated/jeu";

// Second client Prisma (D-CLB0b, spec clubs v3.1) : la base DU JEU,
// pour le pilotage clubs du BO Zoho. Instantiation PARESSEUSE : la
// variable GAME_DATABASE_URL peut être absente (machine sans la
// stack du jeu) — l'erreur est alors remontée à la page qui l'affiche
// proprement, et non au chargement du module.

const globalForJeu = globalThis as unknown as { prismaJeu?: PrismaClient };

export function prismaJeu(): PrismaClient {
  if (!globalForJeu.prismaJeu) globalForJeu.prismaJeu = new PrismaClient();
  return globalForJeu.prismaJeu;
}
