export function sol(lamports: bigint): string {
  const whole = lamports / 1_000_000_000n;
  const frac = (lamports % 1_000_000_000n).toString().padStart(9, "0").slice(0, 3);
  return `${whole}.${frac}`;
}

export function cents(probability: number): string {
  return `${Math.round(probability * 100)}¢`;
}

export function shortKey(value: string): string {
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

export function closesIn(closeUnix: number, now = Date.now()): string {
  const delta = closeUnix * 1000 - now;
  if (delta <= 0) return "cerrado";
  const minutes = Math.floor(delta / 60000);
  if (minutes < 60) return `cierra en ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `cierra en ${hours} h`;
  return `cierra en ${Math.floor(hours / 24)} d`;
}

export function outcomeLabel(outcome: number): string {
  if (outcome === 1) return "Resolvió sí";
  if (outcome === 2) return "Resolvió no";
  if (outcome === 3) return "Reembolso";
  return "Abierto";
}
