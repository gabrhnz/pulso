import Link from "next/link";
import { Shell } from "@/components/shell";

export default function Page() {
  return (
    <Shell>
      <article className="prose">
        <p className="kicker">Disputas</p>
        <h1>Si el resultado no coincide con la fuente.</h1>
        <p>Una disputa existe cuando el administrador marca un resultado y la fuente publicada dice otra cosa, o cuando resuelve antes de que esa fuente exista.</p>
        <h2>Qué puedes reclamar</h2>
        <p>El mercado, el resultado marcado, el enlace de la fuente y la hora en que esa fuente ya mostraba el otro desenlace.</p>
        <h2>Qué no hace el programa</h2>
        <p>No hay una instrucción de disputa. No se congela el cobro. No hay un jurado on-chain. Si el administrador ya resolvió, <code>redeem</code> paga ese resultado. Corregirlo exige otra decisión del administrador, y hoy el programa solo permite resolver una vez.</p>
        <h2>Mientras no haya oráculo</h2>
        <p>La protección es previa: no se resuelve hasta que la fuente esté publicada, y la ficha del mercado tiene que decir cuál es. Un resultado sin fuente no tiene base.</p>
        <p><Link href="/reglas">Volver a las reglas</Link></p>
      </article>
    </Shell>
  );
}
