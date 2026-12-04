"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";

export default function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const form = new FormData(e.currentTarget);
    const res = await signIn("credentials", {
      username: String(form.get("username") ?? ""),
      password: String(form.get("password") ?? ""),
      redirect: false,
    });
    setLoading(false);
    if (res?.error) {
      setError("Identifiant ou mot de passe incorrect.");
      return;
    }
    router.push("/affaires");
    router.refresh();
  }

  return (
    <div className="login-wrap">
      <div className="login-box">
        <h1>Gestion des affaires</h1>
        <p>SylvaGreen Capital — accès administrateur</p>
        {error && <div className="login-error">{error}</div>}
        <form onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="username">Identifiant</label>
            <input id="username" name="username" defaultValue="administrateur" autoComplete="username" />
          </div>
          <div className="field">
            <label htmlFor="password">Mot de passe</label>
            <input id="password" name="password" type="password" autoComplete="current-password" />
          </div>
          <button className="btn solid" type="submit" disabled={loading} style={{ width: "100%" }}>
            {loading ? "Connexion…" : "Se connecter"}
          </button>
        </form>
        <p className="login-hint">Aucune inscription publique. Back-office réservé, écran PC.</p>
      </div>
    </div>
  );
}
