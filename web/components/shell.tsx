"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { readDesk } from "@/lib/desk";
import { shortKey } from "@/lib/format";
import { readProfile } from "@/lib/profile";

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
  const [query, setQueryState] = useState("");
  const [category, setCategory] = useState<BoardCategory>("Tendencia");
  const [address, setAddress] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search).get("q") ?? "";
    if (params) setQueryState(params);
  }, [path]);

  useEffect(() => {
    const pull = () => {
      setAddress(readDesk()?.publicKey.toBase58() ?? null);
      setName(readProfile()?.displayName ?? null);
    };
    pull();
    window.addEventListener("focus", pull);
    const timer = window.setInterval(pull, 2000);
    return () => {
      window.removeEventListener("focus", pull);
      window.clearInterval(timer);
    };
  }, [path]);

  function setQuery(value: string) {
    setQueryState(value);
    if (path !== "/" || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const trimmed = value.trim();
    if (trimmed) url.searchParams.set("q", trimmed);
    else url.searchParams.delete("q");
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }

  function onSearch(event: FormEvent) {
    event.preventDefault();
    if (path === "/") return;
    const trimmed = query.trim();
    router.push(trimmed ? `/?q=${encodeURIComponent(trimmed)}` : "/");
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
                  <Link href="/" aria-current={path === "/" ? "page" : undefined}>Mercados</Link>
                  <Link href="/entrar" aria-current={path === "/entrar" ? "page" : undefined}>Entrar</Link>
                  <Link href="/cuenta" aria-current={path === "/cuenta" ? "page" : undefined}>Tu cuenta</Link>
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
                <Link
                  className="account-link"
                  href="/cuenta"
                  data-on={address ? "true" : "false"}
                  style={name ? { fontFamily: "var(--font-sans), sans-serif", fontWeight: 600 } : undefined}
                  title={name ? address ?? undefined : undefined}
                >
                  {name ?? (address ? shortKey(address) : "Tu cuenta")}
                </Link>
              </div>
            </header>
            {path === "/" ? (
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
        <div className={rail ? "frame has-rail" : "frame"}>
          <div className="stage">{children}</div>
          {rail ? <aside className="rail">{rail}</aside> : null}
        </div>
      </div>
    </BoardContext.Provider>
  );
}
