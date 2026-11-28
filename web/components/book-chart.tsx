import type { OrderAccount } from "@/lib/pulso";

export function PriceChart({ samples, label, markBook = false }: { samples: number[]; label: string; markBook?: boolean }) {
  const width = 640;
  const height = markBook ? 300 : 160;
  const padX = 8;
  const padY = markBook ? 26 : 16;
  const series = samples.length > 0 ? samples : [];
  if (series.length === 0) {
    return <p className="note">El gráfico espera la primera lectura del libro.</p>;
  }
  const plotted = series.length === 1 ? [series[0], series[0]] : series;
  const coords = plotted.map((value, index) => {
    const clamped = Math.max(0, Math.min(100, value));
    const x = padX + (index / (plotted.length - 1)) * (width - padX * 2);
    const y = padY + (1 - clamped / 100) * (height - padY * 2);
    return [x, y] as const;
  });
  const line = coords.map(([x, y], index) => `${index === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const last = coords[coords.length - 1];
  const first = coords[0];
  const baseline = height - padY;
  const area = `${line} L ${last[0].toFixed(1)} ${baseline} L ${first[0].toFixed(1)} ${baseline} Z`;
  const priceY = last[1];
  const labelY = priceY < 36 ? priceY + 16 : priceY - 8;
  return (
    <figure className="spark">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
        {[25, 50, 75].map((mark) => {
          const y = padY + (1 - mark / 100) * (height - padY * 2);
          return <line key={mark} x1={padX} x2={width - padX} y1={y} y2={y} stroke="#2a3140" strokeDasharray="3 6" />;
        })}
        <path d={area} fill="rgba(61, 204, 122, 0.16)" />
        {markBook ? (
          <>
            <line x1={padX} x2={width - padX} y1={priceY} y2={priceY} stroke="#9aa8bb" strokeDasharray="5 4" strokeWidth="1.25" />
            <rect x={padX} y={labelY - 12} width={126} height={16} fill="#161b22" />
            <text x={padX + 4} y={labelY} fill="#d5dde8" fontSize="12" fontFamily="ui-sans-serif, system-ui, sans-serif">
              precio del libro
            </text>
          </>
        ) : null}
        <path className="pulse-line" d={line} fill="none" stroke="#3dcc7a" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        <circle className="pulse-dot" cx={last[0]} cy={last[1]} r="5" fill="#3dcc7a" />
      </svg>
      <figcaption>{label} · {series[series.length - 1]}¢</figcaption>
    </figure>
  );
}

export function DepthChart({ orders, side }: { orders: OrderAccount[]; side: number }) {
  const width = 640;
  const height = 120;
  const pad = 8;
  const live = orders.filter((order) => order.side === side && order.sharesRemaining > 0n);
  const bids = cumulative(live.filter((order) => order.isBid), "bid");
  const asks = cumulative(live.filter((order) => !order.isBid), "ask");
  const max = Math.max(1, ...bids.map((level) => level.size), ...asks.map((level) => level.size));
  const xOf = (price: number) => pad + ((price - 1) / 98) * (width - pad * 2);
  const yOf = (size: number) => height - pad - (size / max) * (height - pad * 2);
  return (
    <figure className="spark">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Profundidad del libro">
        <path d={areaPath(bids, xOf, yOf, height - pad)} fill="rgba(61, 204, 122, 0.28)" />
        <path d={linePath(bids, xOf, yOf)} fill="none" stroke="#3dcc7a" strokeWidth="2" />
        <path d={areaPath(asks, xOf, yOf, height - pad)} fill="rgba(255, 92, 106, 0.22)" />
        <path d={linePath(asks, xOf, yOf)} fill="none" stroke="#ff5c6a" strokeWidth="2" />
      </svg>
      <figcaption>Profundidad del libro · verde compras, rojo ventas</figcaption>
    </figure>
  );
}

function cumulative(orders: OrderAccount[], kind: "bid" | "ask"): { price: number; size: number }[] {
  const totals = new Map<number, number>();
  for (const order of orders) {
    totals.set(order.priceCents, (totals.get(order.priceCents) ?? 0) + Number(order.sharesRemaining));
  }
  const prices = [...totals.keys()].sort((a, b) => kind === "bid" ? b - a : a - b);
  let running = 0;
  return prices.map((price) => {
    running += totals.get(price) ?? 0;
    return { price, size: running };
  });
}

function linePath(levels: { price: number; size: number }[], xOf: (price: number) => number, yOf: (size: number) => number): string {
  if (levels.length === 0) return "";
  return levels.map((level, index) => `${index === 0 ? "M" : "L"} ${xOf(level.price).toFixed(1)} ${yOf(level.size).toFixed(1)}`).join(" ");
}

function areaPath(
  levels: { price: number; size: number }[],
  xOf: (price: number) => number,
  yOf: (size: number) => number,
  baseline: number,
): string {
  if (levels.length === 0) return "";
  const line = linePath(levels, xOf, yOf);
  const last = levels[levels.length - 1];
  const first = levels[0];
  return `${line} L ${xOf(last.price).toFixed(1)} ${baseline} L ${xOf(first.price).toFixed(1)} ${baseline} Z`;
}
