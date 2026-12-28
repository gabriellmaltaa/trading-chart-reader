const TF_SECONDS = {
  '15m': 15 * 60,
  '1h': 60 * 60,
  '4h': 4 * 60 * 60,
  '1d': 24 * 60 * 60,
};

const DEMO_CONFIG = {
  'DEMO:IBOV': { name: 'IBOV (Índice)', base: 128400, vol: 0.006, trend: 0.0004 },
  'DEMO:PETR4': { name: 'PETR4 (B3)', base: 38.4, vol: 0.012, trend: 0.0006 },
  'DEMO:AAPL': { name: 'AAPL (NASDAQ)', base: 234.5, vol: 0.009, trend: 0.0005 },
  'DEMO:EURUSD': { name: 'EUR / USD', base: 1.084, vol: 0.0025, trend: -0.0001 },
  'DEMO:XAUUSD': { name: 'XAU / USD (Ouro)', base: 2650, vol: 0.005, trend: 0.0004 },
};

function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function generateDemoCandles(marketKey, interval = '1h', count = 120) {
  const cfg = DEMO_CONFIG[marketKey] || { name: marketKey, base: 100, vol: 0.01, trend: 0.0003 };
  const step = TF_SECONDS[interval] || 3600;
  const now = Math.floor(Date.now() / 1000);
  const alignedNow = now - (now % step);

  let seed = 0;
  for (const ch of `${marketKey}:${interval}`) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rand = seededRandom(seed);

  const candles = [];
  let price = cfg.base;

  for (let i = count - 1; i >= 0; i--) {
    const time = alignedNow - i * step;
    const wave = Math.sin(i / 9) * cfg.vol * 0.4;
    const change = (rand() - 0.48 + cfg.trend * 10 + wave) * cfg.vol;
    const open = price;
    const close = Math.max(open * (1 + change), 0.0001);
    const wickUp = Math.abs(rand() * cfg.vol * 0.6) * open;
    const wickDown = Math.abs(rand() * cfg.vol * 0.6) * open;
    const high = Math.max(open, close) + wickUp;
    const low = Math.max(Math.min(open, close) - wickDown, 0.0001);
    const volume = Math.round((0.5 + rand() * 1.8) * 1000);

    candles.push({
      time,
      open: Number(open.toFixed(4)),
      high: Number(high.toFixed(4)),
      low: Number(low.toFixed(4)),
      close: Number(close.toFixed(4)),
      volume,
    });
    price = close;
  }

  return {
    name: cfg.name,
    source: 'Referência Simulada',
    candles,
  };
}

export async function fetchMarketCandles(marketKey, interval = '1h') {
  if (marketKey.startsWith('DEMO:')) {
    return generateDemoCandles(marketKey, interval);
  }

  const symbol = marketKey.replace('BINANCE:', '');
  try {
    const res = await fetch(`/api/market?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}`);
    if (!res.ok) throw new Error('Falha ao buscar dados');
    const data = await res.json();
    if (!Array.isArray(data.candles) || !data.candles.length) {
      throw new Error('Sem candles');
    }
    return {
      name: `${symbol.replace('USDT', '')} / USDT`,
      source: data.source || 'Binance Ao Vivo',
      candles: data.candles,
    };
  } catch {
    return {
      ...generateDemoCandles(marketKey, interval),
      name: `${symbol.replace('USDT', '')} / USDT`,
      source: 'Offline (Simulado)',
    };
  }
}

export function parseCSV(text) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) throw new Error('CSV precisa de cabeçalho e ao menos uma linha.');

  const sep = lines[0].includes(';') ? ';' : ',';
  const headers = lines[0].split(sep).map((h) => h.trim().toLowerCase());

  const idx = {
    time: headers.findIndex((h) => ['time', 'date', 'data', 'timestamp'].includes(h)),
    open: headers.findIndex((h) => ['open', 'abertura', 'o'].includes(h)),
    high: headers.findIndex((h) => ['high', 'maxima', 'máxima', 'h'].includes(h)),
    low: headers.findIndex((h) => ['low', 'minima', 'mínima', 'l'].includes(h)),
    close: headers.findIndex((h) => ['close', 'fechamento', 'c'].includes(h)),
    volume: headers.findIndex((h) => ['volume', 'vol', 'v'].includes(h)),
  };

  if ([idx.open, idx.high, idx.low, idx.close].some((i) => i === -1)) {
    throw new Error('CSV deve conter colunas open, high, low e close.');
  }

  const candles = [];
  const baseTime = Math.floor(Date.now() / 1000) - lines.length * 3600;

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(sep).map((c) => c.trim());
    const open = Number(cols[idx.open]?.replace(',', '.'));
    const high = Number(cols[idx.high]?.replace(',', '.'));
    const low = Number(cols[idx.low]?.replace(',', '.'));
    const close = Number(cols[idx.close]?.replace(',', '.'));
    if ([open, high, low, close].some(Number.isNaN)) continue;

    let time = baseTime + i * 3600;
    if (idx.time !== -1 && cols[idx.time]) {
      const raw = cols[idx.time];
      const num = Number(raw);
      if (!Number.isNaN(num)) {
        time = num > 1e12 ? Math.floor(num / 1000) : Math.floor(num);
      } else {
        const parsed = Date.parse(raw);
        if (!Number.isNaN(parsed)) time = Math.floor(parsed / 1000);
      }
    }

    const volume =
      idx.volume !== -1 && !Number.isNaN(Number(cols[idx.volume]))
        ? Number(cols[idx.volume])
        : 1000;

    candles.push({ time, open, high, low, close, volume });
  }

  if (!candles.length) throw new Error('Nenhum candle válido encontrado no CSV.');
  candles.sort((a, b) => a.time - b.time);
  return candles;
}
