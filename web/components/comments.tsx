"use client";

import { useEffect, useState, type FormEvent } from "react";
import { readDesk } from "@/lib/desk";
import { readProfile } from "@/lib/profile";

type Note = { id: string; name: string; text: string; at: number };

export function Comments({ market }: { market: string }) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [text, setText] = useState("");

  useEffect(() => {
    setNotes(read(market));
  }, [market]);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const clean = text.trim();
    if (clean.length < 2) return;
    const desk = readDesk();
    const profile = readProfile();
    const note: Note = {
      id: `${Date.now()}`,
      name: profile?.displayName ?? (desk ? `${desk.publicKey.toBase58().slice(0, 4)}…` : "Anónimo"),
      text: clean.slice(0, 280),
      at: Date.now(),
    };
    const next = [note, ...read(market)].slice(0, 40);
    window.localStorage.setItem(key(market), JSON.stringify(next));
    setNotes(next);
    setText("");
  }

  return (
    <section className="pm-comments">
      <h2>Comentarios</h2>
      <form onSubmit={onSubmit}>
        <input value={text} onChange={(event) => setText(event.target.value)} placeholder="Qué ves en este libro" maxLength={280} />
        <button type="submit">Publicar</button>
      </form>
      {notes.length === 0 ? <p>Nadie ha escrito todavía.</p> : null}
      <ul>
        {notes.map((note) => (
          <li key={note.id}>
            <strong>{note.name}</strong>
            <span>{new Date(note.at).toLocaleString("es")}</span>
            <p>{note.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function key(market: string): string {
  return `pulso.comments.${market}`;
}

function read(market: string): Note[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key(market)) ?? "[]") as Note[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
