"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";

export function OnboardRoot() {
  const path = usePathname();
  const router = useRouter();
  const { publicKey } = useWallet();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const show = () => setOpen(true);
    if (path === "/entrar") show();
    window.addEventListener("pulso-onboard", show);
    return () => window.removeEventListener("pulso-onboard", show);
  }, [path]);

  if (!open) return null;

  return (
    <div className="onboard-layer" role="presentation">
      <div className="onboard-card" role="dialog" aria-modal="true" aria-labelledby="onboard-title">
        <h2 id="onboard-title">Entrar</h2>
        <WalletMultiButton />
        <div className="onboard-actions">
          <button type="button" className="land-ghost" onClick={() => setOpen(false)}>Cerrar</button>
          <button
            type="button"
            className="land-cta"
            disabled={!publicKey}
            onClick={() => {
              setOpen(false);
              if (path === "/" || path === "/entrar") router.push("/mercados");
            }}
          >
            Continuar
          </button>
        </div>
      </div>
    </div>
  );
}
