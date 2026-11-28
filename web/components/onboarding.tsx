"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { useRouter } from "next/navigation";
import { Shell } from "@/components/shell";
import "./market.css";

export function Onboarding() {
  const router = useRouter();
  const { publicKey } = useWallet();

  return (
    <Shell>
      <div className="pm pm-account">
        <h1 className="pm-title">Entrar</h1>
        <WalletMultiButton />
        {publicKey ? (
          <button className="pm-btn pm-btn-yes pm-create" type="button" onClick={() => router.push("/mercados")}>
            Continuar
          </button>
        ) : null}
      </div>
    </Shell>
  );
}
