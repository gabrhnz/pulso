"use client";

import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { readDesk, signOutDesk } from "@/lib/desk";
import { shortKey } from "@/lib/format";
import { readProfile } from "@/lib/profile";
import { formatUsdc, readUsdcBalance } from "@/lib/usdc";

export const CATEGORIES = ["Tendencia", "Cripto", "Deportes", "Política"] as const;
export type BoardCategory = (typeof CATEGORIES)[number];

type BoardState = {
  query: string;
  setQuery: (value: string) => void;
  category: BoardCategory;
  setCategory: (value: BoardCategory) => void;
};

const BoardContext = createContext<BoardState | null>(null);

export function useBoard(): BoardState {
  const value = useContext(BoardContext);
  if (!value) throw new Error("Pulso necesita el marco de la app.");
  return value;
}

export function Shell({ children, rail }: { children: ReactNode; rail?: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { publicKey, disconnect } = useWallet();
  const [query, setQueryState] = useState("");
  const [category, setCategory] = useState<BoardCategory>("Tendencia");
  const [address, setAddress] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [usdc, setUsdc] = useState<bigint | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search).get("q") ?? "";
    if (params) setQueryState(params);
  }, [path]);

  useEffect(() => {
    const pull = () => {
      const owner = publicKey ?? readDesk()?.publicKey ?? null;
      setAddress(owner?.toBase58() ?? null);
      setName(readProfile()?.displayName ?? null);
      if (!owner) {
        setUsdc(null);
        return;
      }
      readUsdcBalance(owner).then(setUsdc).catch(() => setUsdc(null));
    };
    pull();
    window.addEventListener("focus", pull);
    window.addEventListener("pulso-desk", pull);
    const timer = window.setInterval(pull, 10_000);
    return () => {
      window.removeEventListener("focus", pull);
      window.removeEventListener("pulso-desk", pull);
      window.clearInterval(timer);
    };
  }, [path, publicKey]);

  function setQuery(value: string) {
    setQueryState(value);
    if (path !== "/mercados" || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const trimmed = value.trim();
    if (trimmed) url.searchParams.set("q", trimmed);
    else url.searchParams.delete("q");
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }

  function onSearch(event: FormEvent) {
    event.preventDefault();
    if (path === "/mercados") return;
    const trimmed = query.trim();
    router.push(trimmed ? `/mercados?q=${encodeURIComponent(trimmed)}` : "/mercados");
  }

  return (
    <BoardContext.Provider value={{ query, setQuery, category, setCategory }}>
      <div className="app">
        <div className="top-wrap">
          <div className="top-inner">
            <header className="topbar">
              <div className="top-left">
                <Link className="logo" href="/">
                  <span className="logo-dot" aria-hidden="true" />
                  pulso
                </Link>
                <nav className="top-links" aria-label="Pulso">
                  <Link href="/mercados" aria-current={path === "/mercados" ? "page" : undefined}>Mercados</Link>
                  <button type="button" className="text-link" onClick={() => window.dispatchEvent(new Event("pulso-onboard"))}>Entrar</button>
                </nav>
              </div>
              <form className="top-search" role="search" onSubmit={onSearch}>
                <span aria-hidden="true">⌕</span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Buscar mercados"
                  aria-label="Buscar mercados"
                  enterKeyHint="search"
                  autoComplete="off"
                />
              </form>
              <div className="top-right">
                {address ? <span className="usdc-pill">{usdc === null ? "USDC …" : `${formatUsdc(usdc)} USDC`}</span> : null}
                {address ? (
                  <div className="wallet-menu">
                    <button
                      className="account-link"
                      type="button"
                      aria-expanded={menu}
                      onClick={() => setMenu((open) => !open)}
                    >
                      {name ?? shortKey(address)}
                    </button>
                    {menu ? (
                      <div className="wallet-pop" role="menu">
                        <p>{name ?? "Wallet"}</p>
                        <p className="note">{shortKey(address)}</p>
                        <button type="button" onClick={() => { navigator.clipboard.writeText(address); setMenu(false); }}>Copiar dirección</button>
                        <Link href="/cuenta" onClick={() => setMenu(false)}>Tu cuenta</Link>
                        <Link href="/mercados" onClick={() => setMenu(false)}>Mercados</Link>
                        <Link href="/entrar" onClick={() => setMenu(false)}>Editar perfil</Link>
                        <a href="https://faucet.circle.com" target="_blank" rel="noreferrer">Pedir USDC de devnet</a>
                        <button type="button" onClick={() => { signOutDesk(); disconnect().catch(() => undefined); setMenu(false); }}>Cerrar sesión</button>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <Link className="account-link" href="/entrar">Entrar</Link>
                )}
              </div>
            </header>
            {path === "/mercados" ? (
              <div className="chip-row" role="tablist" aria-label="Categorías">
                {CATEGORIES.map((item) => (
                  <button
                    key={item}
                    type="button"
                    role="tab"
                    className="chip"
                    aria-selected={category === item}
                    onClick={() => setCategory(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
        <div className="dash">
          <aside className="dash-side">
            <Link href="/" className={path === "/" ? "is-on" : ""}>Inicio</Link>
            <Link href="/mercados" className={path === "/mercados" ? "is-on" : ""}>Mercados</Link>
            <Link href="/cuenta" className={path === "/cuenta" ? "is-on" : ""}>Mis apuestas</Link>
            <Link href="/reglas">Reglas</Link>
            <Link href="/disputas">Disputas</Link>
          </aside>
          <div className={rail ? "frame has-rail" : "frame"}>
          <div className="stage">{children}</div>
          {rail ? <aside className="rail">{rail}</aside> : null}
          </div>
        </div>
        <SiteFooter />
      </div>
    </BoardContext.Provider>
  );
}
