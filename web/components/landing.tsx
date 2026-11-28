import Link from "next/link";
import { OpenOnboard } from "@/components/open-onboard";
import { SiteFooter } from "@/components/site-footer";

const markets = [
  { href: "/market/HTcWUEpcMKxxo3mrjirpxxk2UsmdZNvw1w7VSH8GrHw4", image: "https://upload.wikimedia.org/wikipedia/commons/d/d6/Vikings_vs._Falcons_2020.png", kicker: "Deportes", title: "Falcons o Vikings", yes: "Falcons", no: "Vikings" },
  { href: "/market/Ppw4TGoB2ee54XxJQpQxhFwcCMbGga8ZwPvhmFP1dKq", image: "/markets/madrid.svg", kicker: "Deportes", title: "Madrid o Alavés", yes: "Madrid", no: "Alavés" },
  { href: "/market/2ejMzw3BhVJgWXfH1QzfqzP8b2qFLQNHXozNAHmQWs3x", image: "/markets/saints.svg", kicker: "Deportes", title: "Saints o Bengals", yes: "Saints", no: "Bengals" },
  { href: "/market/HpV1GZDnJooMB84JbwHUhCTD6VkvriF1saga3bG1kfhA", image: "https://upload.wikimedia.org/wikipedia/commons/4/46/Bitcoin.svg", kicker: "Cripto", title: "BTC sobre 95.000", yes: "Arriba", no: "Abajo" },
  { href: "/market/8o5Qkt2NecM9zKVuEqJM4FAxGZ3k2wdeYfYMhwrMvpci", image: "https://upload.wikimedia.org/wikipedia/commons/5/57/ALBERTO_N%C3%9A%C3%91EZ_FEIJ%C3%93O.jpg", kicker: "Política", title: "Feijóo, presidente", yes: "Feijóo", no: "Otro" },
  { href: "/market/Ad5BGJze5UpXbx8KHkxqvE9qJX8hF3bku4C6VM6YCyNS", image: "/markets/taipei.svg", kicker: "Política", title: "Alcaldía de Taipéi", yes: "Chiang", no: "Otro" },
];

export function Landing() {
  return (
    <div className="land">
      <header className="land-nav">
        <Link className="logo" href="/">
          <span className="logo-dot" aria-hidden="true" />
          pulso
        </Link>
        <nav>
          <Link href="/mercados">Mercados</Link>
          <OpenOnboard className="land-link">Entrar</OpenOnboard>
        </nav>
        <Link className="land-cta" href="/mercados">Abrir mercados</Link>
      </header>
      <div className="ticker" aria-hidden="true">
        <p>Falcons · Madrid · BTC 95.000 · Feijóo · Saints · Taipéi · Falcons · Madrid · BTC 95.000 · Feijóo · Saints · Taipéi ·</p>
      </div>
      <section className="land-hero">
        <p className="kicker"><span className="logo-dot" /> Solana devnet · USDC</p>
        <h1>Predice el futuro.</h1>
        <p>
          Escribe cuántos USDC quieres usar. Compra o vende, a mercado o con límite.
          Cada evento trae su fuente. El resultado lo marca un administrador.
        </p>
        <div className="land-actions">
          <Link className="land-cta" href="/mercados">Ver los mercados</Link>
          <OpenOnboard className="land-ghost">Entrar</OpenOnboard>
        </div>
      </section>
      <section className="land-grid">
        {markets.map((market) => (
          <Link className="land-card" key={market.href} href={market.href}>
            <img src={market.image} alt="" />
            <p>{market.kicker}</p>
            <h2>{market.title}</h2>
            <div>
              <span>{market.yes}</span>
              <span>{market.no}</span>
            </div>
          </Link>
        ))}
      </section>
      <section className="land-points">
        <article>
          <h2>USDC de devnet</h2>
          <p>El contrato cobra el USDC de Circle en devnet. El precio del contrato no sale en SOL.</p>
        </article>
        <article>
          <h2>Libro de órdenes</h2>
          <p>Compra o venta, a mercado o con límite. El gráfico sale del libro, no de un precio inventado.</p>
        </article>
        <article>
          <h2>Resolución a mano</h2>
          <p>La fuente está en la ficha. No hay oráculo. El administrador marca el resultado una vez.</p>
        </article>
      </section>
      <SiteFooter />
    </div>
  );
}
