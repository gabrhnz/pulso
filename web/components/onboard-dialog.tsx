"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { createDesk, hasStoredDesk, readDesk, resumeDesk } from "@/lib/desk";

export function OnboardRoot() {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState<string | null>(null);
  const [stored, setStored] = useState(false);

  useEffect(() => {
    const show = () => {
      setStored(hasStoredDesk());
      setAddress(readDesk()?.publicKey.toBase58() ?? null);
      setOpen(true);
    };
    if (path === "/entrar") show();
    window.addEventListener("pulso-onboard", show);
    return () => window.removeEventListener("pulso-onboard", show);
  }, [path]);

  if (!open) return null;

  function enter() {
    const desk = readDesk() ?? (hasStoredDesk() ? resumeDesk() : null) ?? createDesk();
    setAddress(desk.publicKey.toBase58());
    setOpen(false);
    if (path === "/entrar" || path === "/") router.push("/mercados");
  }

  return (
    <div className="onboard-layer" role="presentation">
      <div className="onboard-card" role="dialog" aria-modal="true" aria-labelledby="onboard-title">
        <p className="kicker">Entrar</p>
        <h2 id="onboard-title">Conecta tu wallet y listo.</h2>
        <p className="note">
          {address
            ? `Sigues con ${address.slice(0, 4)}…${address.slice(-4)}.`
            : stored
              ? "Tu wallet ya está en este navegador. Entras con esa."
              : "Se crea una wallet de devnet en este navegador. El nombre y las redes los agregas después, si quieres."}
        </p>
        <div className="onboard-actions">
          <button type="button" className="land-ghost" onClick={() => setOpen(false)}>Ahora no</button>
          <button type="button" className="land-cta" onClick={enter}>{stored || address ? "Entrar" : "Crear wallet"}</button>
        </div>
        <Link href="/cuenta" onClick={() => setOpen(false)}>Agregar nombre y redes después</Link>
      </div>
    </div>
  );
}
