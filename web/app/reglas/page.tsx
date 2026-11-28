import Link from "next/link";
import { Shell } from "@/components/shell";

export default function Page() {
  return (
    <Shell>
      <article className="prose">
        <p className="kicker">Reglas</p>
        <h1>Cómo se juega y cómo se cierra.</h1>
        <h2>El libro</h2>
        <p>Cada mercado es sí o no. Una orden de compra bloquea SOL. Una orden de venta usa contratos que ya tienes. El precio del gráfico es el punto medio entre la mejor compra y la mejor venta de ese lado.</p>
        <h2>Quién puede resolver</h2>
        <p>Solo la wallet administradora del programa puede llamar a <code>resolve</code>, y solo después de la hora de cierre. No hay un segundo firmante ni un voto.</p>
        <h2>Oráculo</h2>
        <p>Pulso no está conectado a un oráculo. Ni Pyth, ni Switchboard, ni UMA leen la fuente ni firman el resultado. El administrador lo escribe a mano. La fuente publicada en cada mercado es la regla que debe seguir, pero el programa no la comprueba.</p>
        <h2>Qué paga</h2>
        <p>Un contrato ganador paga 0.001 SOL. El perdedor no paga. Eso sale del colateral depositado al emitir los pares, no de un premio externo.</p>
        <p><Link href="/disputas">Cómo abrir una disputa</Link></p>
      </article>
    </Shell>
  );
}
