export type MarketCategory = "Cripto" | "Deportes" | "Política";

export type MarketFace = {
  category: MarketCategory;
  yes: string;
  no: string;
  rule: string;
  source: string;
  image: string;
};

const OFFICIAL: { test: (q: string) => boolean; face: MarketFace }[] = [
  {
    test: (q) => q.includes("feijoo"),
    face: {
      category: "Política",
      yes: "Feijóo",
      no: "Otro",
      image: "https://upload.wikimedia.org/wikipedia/commons/5/57/ALBERTO_N%C3%9A%C3%91EZ_FEIJ%C3%93O.jpg",
      rule: "Sí si el Congreso lo inviste presidente del Gobierno tras las próximas elecciones generales.",
      source: "Boletín Oficial del Estado y la votación publicada por el Congreso de los Diputados.",
    },
  },
  {
    test: (q) => q.includes("btc") || q.includes("95000"),
    face: {
      category: "Cripto",
      yes: "Arriba",
      no: "Abajo",
      image: "https://upload.wikimedia.org/wikipedia/commons/4/46/Bitcoin.svg",
      rule: "Sí si el cierre BTC-USD del domingo a las 23:59 UTC queda por encima de 95.000.",
      source: "Vela diaria de Coinbase Exchange, par BTC-USD.",
    },
  },
  {
    test: (q) => q.includes("falcons") || q.includes("vikings"),
    face: {
      category: "Deportes",
      yes: "Falcons",
      no: "Vikings",
      image: "https://upload.wikimedia.org/wikipedia/commons/d/d6/Vikings_vs._Falcons_2020.png",
      rule: "Sí si Atlanta gana el partido de NFL contra Minnesota en el marcador final, prórroga incluida.",
      source: "Marcador oficial de NFL.com.",
    },
  },
  {
    test: (q) => q.includes("madrid") || q.includes("alaves"),
    face: {
      category: "Deportes",
      yes: "Madrid",
      no: "Alavés",
      image: "/markets/madrid.svg",
      rule: "Sí si el Real Madrid gana en los 90 minutos más el descuento. Una prórroga o penaltis no cambian el resultado del partido de liga.",
      source: "Acta oficial de LaLiga.",
    },
  },
  {
    test: (q) => q.includes("saints") || q.includes("bengals"),
    face: {
      category: "Deportes",
      yes: "Saints",
      no: "Bengals",
      image: "/markets/saints.svg",
      rule: "Sí si New Orleans gana el partido de NFL contra Cincinnati en el marcador final, prórroga incluida.",
      source: "Marcador oficial de NFL.com.",
    },
  },
  {
    test: (q) => q.includes("sol ") || q.includes("solana") || q.includes("firedancer"),
    face: {
      category: "Cripto",
      yes: "Sí",
      no: "No",
      image: "/markets/sol.svg",
      rule: "Sí si el hecho de Solana que nombra la pregunta está publicado por la fundación, el cliente Firedancer o la SEC, según corresponda, en la fecha de cierre.",
      source: "Anuncio oficial de Solana o Firedancer, o el registro de la SEC.",
    },
  },
  {
    test: (q) => q.includes("taipei") || q.includes("chiang"),
    face: {
      category: "Política",
      yes: "Chiang",
      no: "Otro",
      image: "/markets/taipei.svg",
      rule: "Sí si la autoridad electoral lo declara alcalde electo de Taipéi en esa elección.",
      source: "Comisión Electoral Central de Taiwán.",
    },
  },
];

const STORAGE_KEY = "pulso.market-meta.v1";

export type SavedFace = MarketFace & { question: string };

function fold(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

export function faceFor(question: string): MarketFace {
  const key = fold(question);
  const saved = readSaved().find((item) => fold(item.question) === key);
  if (saved) return saved;
  return OFFICIAL.find((item) => item.test(key))?.face ?? {
    category: "Política",
    yes: "Sí",
    no: "No",
    image: "/markets/taipei.svg",
    rule: "Este mercado todavía no publica un criterio. Sin una fuente, no tiene base para resolverse.",
    source: "Sin fuente.",
  };
}

export function saveFace(question: string, face: Omit<MarketFace, "image"> & { image?: string }) {
  const next: SavedFace = {
    question: question.trim(),
    category: face.category,
    yes: face.yes.trim(),
    no: face.no.trim(),
    rule: face.rule.trim(),
    source: face.source.trim(),
    image: face.image ?? (face.category === "Cripto" ? "/markets/btc.svg" : face.category === "Deportes" ? "/markets/falcons.svg" : "/markets/feijoo.svg"),
  };
  const rest = readSaved().filter((item) => fold(item.question) !== fold(question));
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify([next, ...rest]));
}

function readSaved(): SavedFace[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]") as SavedFace[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
