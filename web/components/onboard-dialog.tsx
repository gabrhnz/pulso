"use client";

import { useEffect, useState, type FormEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { enterWithEmail, supabaseReady } from "@/lib/auth";
import { createDesk, hasStoredDesk, readDesk, resumeDesk } from "@/lib/desk";
import { nameIssue, readProfile, saveProfile, socialIssue } from "@/lib/profile";

export function OnboardRoot() {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [x, setX] = useState("");
  const [instagram, setInstagram] = useState("");
  const [tiktok, setTiktok] = useState("");
  const [address, setAddress] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const show = () => {
      const profile = readProfile();
      if (profile) {
        setName(profile.displayName);
        setX(profile.x);
        setInstagram(profile.instagram);
        setTiktok(profile.tiktok);
      }
      setAddress(readDesk()?.publicKey.toBase58() ?? null);
      setOpen(true);
    };
    if (path === "/entrar") show();
    window.addEventListener("pulso-onboard", show);
    return () => window.removeEventListener("pulso-onboard", show);
  }, [path]);

  if (!open) return null;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (step === 0) {
      const issue = nameIssue(name);
      if (issue) {
        setError(issue);
        return;
      }
      setName(name.trim());
      setStep(1);
      return;
    }
    if (step === 1) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || password.length < 6) {
        setError("Correo válido y una contraseña de al menos 6 caracteres.");
        return;
      }
      setPending(true);
      const issue = await enterWithEmail(email.trim(), password);
      setPending(false);
      if (issue && supabaseReady()) {
        setError(issue);
        return;
      }
      if (issue) setError(issue);
      setStep(2);
      return;
    }
    const social = socialIssue({ x, instagram, tiktok });
    if (social) {
      setError(social);
      return;
    }
    const desk = readDesk() ?? (hasStoredDesk() ? resumeDesk() : null) ?? createDesk();
    setAddress(desk.publicKey.toBase58());
    const saved = saveProfile({ displayName: name, x, instagram, tiktok });
    if (!saved) {
      setError("Revisa el nombre y las tres redes.");
      return;
    }
    setOpen(false);
    if (path === "/entrar" || path === "/") router.push("/mercados");
  }

  return (
    <div className="onboard-layer" role="presentation">
      <form className="onboard-card" role="dialog" aria-modal="true" aria-labelledby="onboard-title" onSubmit={onSubmit}>
        <p className="kicker">Paso {step + 1} de 3</p>
        <h2 id="onboard-title">{step === 0 ? "¿Cómo te llamas?" : step === 1 ? "Entra con tu correo" : "Tu wallet y tus redes"}</h2>
        {step === 0 ? (
          <label>
            Nombre
            <input value={name} onChange={(event) => setName(event.target.value)} autoFocus required />
          </label>
        ) : null}
        {step === 1 ? (
          <>
            <label>
              Correo
              <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoFocus required />
            </label>
            <label>
              Contraseña
              <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required />
            </label>
            <p className="note">{supabaseReady() ? "Si ya tienes cuenta, usa la misma contraseña." : "Este deploy todavía no tiene las claves de Supabase. El correo queda para cuando estén."}</p>
          </>
        ) : null}
        {step === 2 ? (
          <>
            <p className="note">{address ? `Wallet ${address.slice(0, 4)}…${address.slice(-4)}` : "Al guardar se crea tu wallet de devnet."}</p>
            <label>X<input value={x} onChange={(event) => setX(event.target.value)} placeholder="usuario" required /></label>
            <label>Instagram<input value={instagram} onChange={(event) => setInstagram(event.target.value)} placeholder="usuario" required /></label>
            <label>TikTok<input value={tiktok} onChange={(event) => setTiktok(event.target.value)} placeholder="usuario" required /></label>
          </>
        ) : null}
        {error ? <p className="error">{error}</p> : null}
        <div className="onboard-actions">
          {step > 0 ? <button type="button" className="land-ghost" onClick={() => { setError(""); setStep((value) => value - 1); }}>Atrás</button> : <button type="button" className="land-ghost" onClick={() => setOpen(false)}>Ahora no</button>}
          <button className="land-cta" disabled={pending} type="submit">{pending ? "Entrando…" : step === 2 ? "Listo" : "Seguir"}</button>
        </div>
      </form>
    </div>
  );
}
