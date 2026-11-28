"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Shell } from "@/components/shell";
import { useWire, Wire } from "@/components/wire";
import { createDesk, hasStoredDesk, readDesk, resumeDesk } from "@/lib/desk";
import { cleanHandle, nameIssue, readProfile, saveProfile, socialIssue } from "@/lib/profile";
import "./market.css";

const STEPS = ["Wallet", "Nombre", "Redes"] as const;

export function Onboarding() {
  const router = useRouter();
  const wire = useWire();
  const [ready, setReady] = useState(false);
  const [stored, setStored] = useState(false);
  const [step, setStep] = useState(0);
  const [address, setAddress] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [x, setX] = useState("");
  const [instagram, setInstagram] = useState("");
  const [tiktok, setTiktok] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setStored(hasStoredDesk());
    setAddress(readDesk()?.publicKey.toBase58() ?? null);
    const profile = readProfile();
    if (profile) {
      setDisplayName(profile.displayName);
      setX(profile.x);
      setInstagram(profile.instagram);
      setTiktok(profile.tiktok);
    }
    setReady(true);
  }, []);

  function back() {
    setError("");
    setStep((current) => Math.max(0, current - 1));
  }

  function goTo(index: number) {
    if (index >= step) return;
    setError("");
    setStep(index);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (step === 0) {
      const existing = readDesk() ?? (hasStoredDesk() ? resumeDesk() : null);
      if (!existing) {
        const desk = createDesk();
        setAddress(desk.publicKey.toBase58());
        setStored(true);
        return;
      }
      setAddress(existing.publicKey.toBase58());
      setStep(1);
      return;
    }
    if (step === 1) {
      const issue = nameIssue(displayName);
      if (issue) {
        setError(issue);
        return;
      }
      setDisplayName(displayName.trim());
      setStep(2);
      return;
    }
    if (!readDesk()) {
      setError("Primero crea la wallet.");
      setStep(0);
      return;
    }
    const issue = socialIssue({ x, instagram, tiktok }) ?? nameIssue(displayName);
    if (issue) {
      setError(issue);
      return;
    }
    const saved = saveProfile({ displayName, x, instagram, tiktok });
    if (!saved) {
      setError("Revisa el nombre y los tres usuarios.");
      return;
    }
    router.push("/mercados");
  }

  const submitLabel = step === 0 && !address ? (stored ? "Entrar con tu wallet" : "Crear wallet") : step === 2 ? "Guardar" : "Continuar";

  return (
    <Shell rail={<Wire items={wire} />}>
      <div className="pm pm-account">
        <header>
          <h1 className="pm-title">Entrar</h1>
          <p className="pm-note" style={{ marginTop: 8 }}>
            Crea la wallet, elige un nombre y deja X, Instagram y TikTok. El perfil es solo de este navegador.
          </p>
        </header>
        <div className="pm-seg" style={{ gridTemplateColumns: "1fr 1fr 1fr" }} role="tablist" aria-label="Pasos">
          {STEPS.map((label, index) => (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={step === index}
              disabled={!ready || index > step}
              className={step === index ? "is-on yes" : undefined}
              onClick={() => goTo(index)}
            >
              {index + 1}. {label}
            </button>
          ))}
        </div>
        <form onSubmit={onSubmit}>
          <section className="pm-card">
            {!ready ? <p className="pm-note">Cargando…</p> : null}
            {ready && step === 0 ? (
              address ? (
                <>
                  <p className="pm-kicker">Dirección</p>
                  <p className="pm-address">{address}</p>
                  <p className="pm-note">Wallet de este navegador, en devnet. No es dinero real.</p>
                </>
              ) : (
                <p className="pm-note">Todavía no hay wallet en este navegador. Se crea aquí, solo para devnet.</p>
              )
            ) : null}
            {ready && step === 1 ? (
              <>
                <label>
                  Nombre
                  <input
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    maxLength={24}
                    autoComplete="nickname"
                    placeholder="Cómo te llamas"
                    style={{ textTransform: "none", fontFamily: "var(--font-sans), sans-serif" }}
                  />
                </label>
                <p className="pm-note">De 2 a 24 caracteres. {Array.from(displayName.trim()).length}/24</p>
              </>
            ) : null}
            {ready && step === 2 ? (
              <>
                <label>
                  X
                  <input
                    value={x}
                    onChange={(event) => setX(event.target.value)}
                    onBlur={() => setX((value) => cleanHandle(value))}
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="usuario"
                    maxLength={120}
                    style={{ textTransform: "none" }}
                  />
                </label>
                <label>
                  Instagram
                  <input
                    value={instagram}
                    onChange={(event) => setInstagram(event.target.value)}
                    onBlur={() => setInstagram((value) => cleanHandle(value))}
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="usuario"
                    maxLength={120}
                    style={{ textTransform: "none" }}
                  />
                </label>
                <label>
                  TikTok
                  <input
                    value={tiktok}
                    onChange={(event) => setTiktok(event.target.value)}
                    onBlur={() => setTiktok((value) => cleanHandle(value))}
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="usuario"
                    maxLength={120}
                    style={{ textTransform: "none" }}
                  />
                </label>
                <p className="pm-note">Los tres. Escribe el usuario, sin @ y sin enlace.</p>
              </>
            ) : null}
            {error ? <p className="pm-error" role="alert">{error}</p> : null}
            {ready ? (
              <div className="pm-inline">
                {step > 0 ? (
                  <button className="pm-btn pm-btn-ghost" type="button" onClick={back}>
                    Atrás
                  </button>
                ) : null}
                <button className="pm-btn pm-btn-yes pm-create" type="submit">
                  {submitLabel}
                </button>
              </div>
            ) : null}
          </section>
        </form>
      </div>
    </Shell>
  );
}
