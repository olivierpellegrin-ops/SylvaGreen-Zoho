import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";

// Login unique « administrateur » (spécification v1.1 §1) : credentials posés
// dans l'environnement, aucune inscription publique, aucun autre rôle.
export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      credentials: {
        username: { label: "Identifiant", type: "text" },
        password: { label: "Mot de passe", type: "password" },
      },
      async authorize(credentials) {
        const username = String(credentials?.username ?? "").trim();
        const password = String(credentials?.password ?? "");
        const expectedUser = process.env.ADMIN_USER ?? "administrateur";
        const expectedPassword = process.env.ADMIN_PASSWORD ?? "";
        if (!expectedPassword) return null;
        if (username !== expectedUser || password !== expectedPassword) return null;
        return { id: "admin", name: "Administrateur" };
      },
    }),
  ],
});
