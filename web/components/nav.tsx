"use client";

import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import Link from "next/link";

export function Nav() {
  return (
    <header className="nav">
      <Link className="logo" href="/">
        <span className="logo-mark" aria-hidden="true">✶</span>
        pulso
      </Link>
      <nav className="nav-links" aria-label="Secciones">
        <a href="/#mercados">Mercados</a>
        <a href="/#libro">Libro</a>
        <a href="/#proponer">Proponer</a>
      </nav>
      <WalletMultiButton />
    </header>
  );
}
