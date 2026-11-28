"use client";

import { Keypair } from "@solana/web3.js";

const STORAGE_KEY = "pulso.desk.v1";
const SESSION_KEY = "pulso.session";

function storedDesk(): Keypair | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw) as number[]));
  } catch {
    return null;
  }
}

export function readDesk(): Keypair | null {
  if (typeof window === "undefined") return null;
  if (window.localStorage.getItem(SESSION_KEY) === "out") return null;
  return storedDesk();
}

export function hasStoredDesk(): boolean {
  return storedDesk() !== null;
}

export function createDesk(): Keypair {
  const keypair = Keypair.generate();
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(keypair.secretKey)));
  window.localStorage.removeItem(SESSION_KEY);
  window.dispatchEvent(new Event("pulso-desk"));
  return keypair;
}

export function resumeDesk(): Keypair | null {
  window.localStorage.removeItem(SESSION_KEY);
  window.dispatchEvent(new Event("pulso-desk"));
  return storedDesk();
}

export function signOutDesk() {
  window.localStorage.setItem(SESSION_KEY, "out");
  window.dispatchEvent(new Event("pulso-desk"));
}
