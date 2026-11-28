"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { connection } from "@/lib/pulso";
import { readDesk } from "@/lib/desk";
import { sol } from "@/lib/format";

const links = [
  { href: "/", label: "Calientes" },
  { href: "/cuenta", label: "Tu cuenta" },
];

export function Shell({ children, rail }: { children: ReactNode; rail?: ReactNode }) {
  const path = usePathname();
  const [balance, setBalance] = useState<bigint | null>(null);
  const [address, setAddress] = useState<string | null>(null);

  useEffect(() => {
    const desk = readDesk();
    if (!desk) return;
    setAddress(desk.publicKey.toBase58());
    const pull = () => {
      connection.getBalance(desk.publicKey).then((lamports) => setBalance(BigInt(lamports))).catch(() => undefined);
    };
    pull();
    const timer = setInterval(pull, 8000);
    return () => clearInterval(timer);
  }, [path]);

  return (
    <div className="app">
      <aside className="side">
        <Link className="logo" href="/">
          <span className="logo-mark" aria-hidden="true">✶</span>
          pulso
        </Link>
        <nav className="side-nav" aria-label="Pulso">
          {links.map((link) => (
            <Link key={link.href} href={link.href} aria-current={path === link.href ? "page" : undefined}>
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="side-wallet">
          {address ? (
            <>
              <p className="note">Tu wallet</p>
              <strong>{address.slice(0, 4)}…{address.slice(-4)}</strong>
              <p>{balance === null ? "…" : `${sol(balance)} SOL`}</p>
            </>
          ) : (
            <Link href="/cuenta">Crear wallet</Link>
          )}
        </div>
      </aside>
      <div className="stage">{children}</div>
      {rail ? <aside className="rail">{rail}</aside> : <aside className="rail" />}
    </div>
  );
}
