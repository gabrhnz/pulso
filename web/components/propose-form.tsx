"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { useEffect, useState, type FormEvent } from "react";
import { saveFace, type MarketCategory } from "@/lib/catalog";
import { readDesk } from "@/lib/desk";
import { shortKey } from "@/lib/format";
import {
  PROGRAM_ID,
  fetchAdmin,
  fetchProposals,
  listMarketIx,
  proposeIx,
  sendIx,
  sendKeypair,
  type ProposalAccount,
} from "@/lib/pulso";

export function ProposeForm() {
  const wallet = useWallet();
  const [admin, setAdmin] = useState<string | null>(null);
  const [deskOn, setDeskOn] = useState<string | null>(null);
  const [proposals, setProposals] = useState<ProposalAccount[]>([]);
  const [question, setQuestion] = useState("");
  const [yesName, setYesName] = useState("");
  const [noName, setNoName] = useState("");
  const [topic, setTopic] = useState<MarketCategory>("Deportes");
  const [rule, setRule] = useState("");
  const [source, setSource] = useState("");
  const [minutes, setMinutes] = useState(120);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);

  async function refresh() {
    const [nextAdmin, nextProposals] = await Promise.all([fetchAdmin(), fetchProposals()]);
    setAdmin(nextAdmin);
    setProposals(nextProposals.filter((item) => item.status === 0));
  }

  useEffect(() => {
    setDeskOn(readDesk()?.publicKey.toBase58() ?? null);
    refresh().catch(() => undefined);
  }, []);

  async function onPropose(event: FormEvent) {
    event.preventDefault();
    const desk = readDesk();
    if (!desk && !wallet.publicKey) {
      setError("Entra con tu wallet antes de proponer.");
      return;
    }
    const bytes = new TextEncoder().encode(question).length;
    if (bytes < 8 || bytes > 140) {
      setError("La pregunta tiene que medir entre 8 y 140 bytes.");
      return;
    }
    if (yesName.trim().length < 2 || noName.trim().length < 2 || rule.trim().length < 12 || source.trim().length < 3) {
      setError("Faltan las opciones, la regla o la fuente.");
      return;
    }
    setPending(true);
    setError("");
    try {
      const closeUnix = Math.floor(Date.now() / 1000) + minutes * 60;
      if (desk) await sendKeypair(desk, proposeIx(desk.publicKey, question, closeUnix));
      else await sendIx(wallet, proposeIx(wallet.publicKey!, question, closeUnix));
      saveFace(question, { category: topic, yes: yesName, no: noName, rule, source });
      setQuestion("");
      setYesName("");
      setNoName("");
      setRule("");
      setSource("");
      setSent(true);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo enviar.");
    } finally {
      setPending(false);
    }
  }

  async function list(proposal: string) {
    const desk = readDesk();
    const adminKey = desk?.publicKey.toBase58() ?? wallet.publicKey?.toBase58();
    if (!admin || adminKey !== admin) return;
    setPending(true);
    try {
      const ix = listMarketIx(new PublicKey(adminKey), new PublicKey(proposal));
      if (desk) await sendKeypair(desk, ix);
      else await sendIx(wallet, ix);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo listar.");
    } finally {
      setPending(false);
    }
  }

  const isAdmin = !!admin && (deskOn ?? wallet.publicKey?.toBase58()) === admin;

  return (
    <div className="propose-page">
      <header className="rise">
        <p className="kicker">Proponer</p>
        <h1>Una pregunta no abre el mercado sola.</h1>
        <p className="note">Queda en revisión hasta que alguien la liste. Hace falta regla y fuente.</p>
      </header>
      <div className="propose">
        <form className="card rise" onSubmit={onPropose}>
          {sent ? <p className="note">Propuesta enviada. Sigue en revisión.</p> : null}
          <label>
            Pregunta
            <input value={question} onChange={(event) => setQuestion(event.target.value)} required />
          </label>
          <div className="propose-row">
            <label>
              Opción sí
              <input value={yesName} onChange={(event) => setYesName(event.target.value)} placeholder="Falcons" required />
            </label>
            <label>
              Opción no
              <input value={noName} onChange={(event) => setNoName(event.target.value)} placeholder="Vikings" required />
            </label>
          </div>
          <label>
            Categoría
            <select value={topic} onChange={(event) => setTopic(event.target.value as MarketCategory)}>
              <option>Deportes</option>
              <option>Cripto</option>
              <option>Política</option>
            </select>
          </label>
          <label>
            Regla de resolución
            <input value={rule} onChange={(event) => setRule(event.target.value)} placeholder="Sí si el marcador oficial da ganador a…" required />
          </label>
          <label>
            Fuente
            <input value={source} onChange={(event) => setSource(event.target.value)} placeholder="NFL.com" required />
          </label>
          <div className="propose-row">
            <label>
              Minutos
              <input type="number" min={1} max={20000} value={minutes} onChange={(event) => setMinutes(Number(event.target.value))} />
            </label>
            <button className="btn lime" disabled={pending} type="submit">{pending ? "Enviando…" : "Enviar propuesta"}</button>
          </div>
          {error ? <p className="error">{error}</p> : null}
          <p className="note">Programa {shortKey(PROGRAM_ID.toBase58())}</p>
        </form>
        <section className="card rise">
          <h2>En revisión</h2>
          {proposals.length === 0 ? <p className="note">No hay propuestas nuevas.</p> : null}
          <div className="proposal-list">
            {proposals.map((proposal) => (
              <div className="proposal" key={proposal.address}>
                <div>
                  <strong>{proposal.question}</strong>
                  <p className="note">{shortKey(proposal.proposer)}</p>
                </div>
                {isAdmin ? (
                  <button className="btn blue" disabled={pending} onClick={() => list(proposal.address)} type="button">Listar</button>
                ) : (
                  <span className="pill soft">en revisión</span>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
