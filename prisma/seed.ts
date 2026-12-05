import { PrismaClient } from "@prisma/client";
import { POIDS, SEED_AFFAIRES } from "../lib/demo";

// Seed idempotent brique A1 : 3 affaires de démonstration (Lesbats, BGI,
// Gonnachon), la config des 8 critères, et un jeu d'audit.
const prisma = new PrismaClient();

async function main() {
  // Config des critères (créée une fois, jamais écrasée si modifiée en GUI)
  const cfg = await prisma.criteriaConfig.findFirst();
  if (!cfg) await prisma.criteriaConfig.create({ data: { weights: POIDS } });

  for (const s of SEED_AFFAIRES) {
    const existing = await prisma.affaire.findUnique({ where: { zohoDealId: s.zohoDealId } });
    if (existing) continue;
    const { postes, note, status, analysisObsolete, ...rest } = s;
    const affaire = await prisma.affaire.create({
      data: {
        ...rest,
        status,
        analysisObsolete,
        zohoUpdatedAt: analysisObsolete ? new Date() : new Date(),
      },
    });
    if (note !== null && postes) {
      await prisma.dueDiligence.create({
        data: {
          affaireId: affaire.id,
          note,
          report: { postes },
          criteriaSet: { poids: POIDS },
          obsolete: analysisObsolete,
        },
      });
    }
    console.log(`Seed : ${affaire.name} (${status})`);
  }
  console.log("Seed terminé (idempotent).");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
