import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div>
        <strong>pulso</strong>
        <p>Mercado de predicción en Solana devnet.</p>
      </div>
      <nav>
        <Link href="/mercados">Mercados</Link>
        <Link href="/proponer">Proponer un mercado</Link>
        <Link href="/reglas">Reglas</Link>
        <Link href="/disputas">Disputas</Link>
        <Link href="/cuenta">Tu cuenta</Link>
      </nav>
    </footer>
  );
}
