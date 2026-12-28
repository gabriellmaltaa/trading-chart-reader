export function calculateEMA(candles, period) {
  if (!candles.length) return [];
  const k = 2 / (period + 1);
  const result = [];
  let ema = candles[0].close;

  for (let i = 0; i < candles.length; i++) {
    const price = candles[i].close;
    ema = i === 0 ? price : price * k + ema * (1 - k);
    result.push({ time: candles[i].time, value: Number(ema.toFixed(4)) });
  }
  return result;
}

export function calculateRSI(candles, period = 14) {
  if (candles.length <= period) return null;
  let gains = 0;
  let losses = 0;

  for (let i = 1; i <= period; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;

  for (let i = period + 1; i < candles.length; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }

  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return Number((100 - 100 / (1 + rs)).toFixed(1));
}

export function calculateATR(candles, period = 14) {
  if (candles.length <= period) return null;
  const trs = [];
  for (let i = 1; i < candles.length; i++) {
    const curr = candles[i];
    const prevClose = candles[i - 1].close;
    const tr = Math.max(
      curr.high - curr.low,
      Math.abs(curr.high - prevClose),
      Math.abs(curr.low - prevClose)
    );
    trs.push(tr);
  }
  const recent = trs.slice(-period);
  const atr = recent.reduce((acc, v) => acc + v, 0) / recent.length;
  return atr;
}

export function formatPrice(value) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1000) return value.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  if (abs >= 1) return value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  return value.toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 6 });
}

export function findKeyLevels(candles) {
  const recent = candles.slice(-80);
  if (recent.length < 5) return { supports: [], resistances: [] };

  const lastClose = recent[recent.length - 1].close;
  const swingHighs = [];
  const swingLows = [];

  for (let i = 2; i < recent.length - 2; i++) {
    const c = recent[i];
    if (
      c.high >= recent[i - 1].high &&
      c.high >= recent[i - 2].high &&
      c.high >= recent[i + 1].high &&
      c.high >= recent[i + 2].high
    ) {
      swingHighs.push(c.high);
    }
    if (
      c.low <= recent[i - 1].low &&
      c.low <= recent[i - 2].low &&
      c.low <= recent[i + 1].low &&
      c.low <= recent[i + 2].low
    ) {
      swingLows.push(c.low);
    }
  }

  const dedupe = (arr, asc = true) => {
    const sorted = [...arr].sort((a, b) => (asc ? a - b : b - a));
    const out = [];
    for (const val of sorted) {
      if (!out.some((existing) => Math.abs(existing - val) / Math.max(val, 1e-8) < 0.004)) {
        out.push(val);
      }
      if (out.length === 2) break;
    }
    return out;
  };

  let supports = dedupe(
    swingLows.filter((v) => v <= lastClose),
    false
  );
  let resistances = dedupe(
    swingHighs.filter((v) => v >= lastClose),
    true
  );

  if (!supports.length) {
    const minLow = Math.min(...recent.map((c) => c.low));
    supports = [minLow];
  }
  if (!resistances.length) {
    const maxHigh = Math.max(...recent.map((c) => c.high));
    resistances = [maxHigh];
  }

  return { supports, resistances };
}

export function analyzeCandlesLocally(candles, symbol, timeframe) {
  const ema20 = calculateEMA(candles, 20);
  const ema50 = calculateEMA(candles, 50);
  const rsi = calculateRSI(candles, 14);
  const { supports, resistances } = findKeyLevels(candles);

  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2] || last;
  const lastEma20 = ema20[ema20.length - 1]?.value ?? last.close;
  const lastEma50 = ema50[ema50.length - 1]?.value ?? last.close;

  const pctChange = ((last.close - candles[Math.max(0, candles.length - 20)].close) / candles[Math.max(0, candles.length - 20)].close) * 100;

  let trend = 'Lateral';
  let trendTone = 'neutral';
  if (last.close > lastEma20 && lastEma20 > lastEma50) {
    trend = 'Alta';
    trendTone = 'bull';
  } else if (last.close < lastEma20 && lastEma20 < lastEma50) {
    trend = 'Baixa';
    trendTone = 'bear';
  }

  const signals = [];
  if (last.close > lastEma20 && lastEma20 > lastEma50) {
    signals.push('Preço acima das médias EMA 20 e EMA 50, confirmando estrutura compradora.');
  } else if (last.close < lastEma20 && lastEma20 < lastEma50) {
    signals.push('Preço abaixo das médias EMA 20 e EMA 50, indicando pressão vendedora.');
  } else {
    signals.push('Médias EMA 20 e EMA 50 próximas ao preço, sugerindo consolidação ou transição.');
  }

  if (rsi !== null) {
    if (rsi >= 70) signals.push(`RSI (14) em ${rsi}: região de sobrecompra, atenção a realizações.`);
    else if (rsi <= 30) signals.push(`RSI (14) em ${rsi}: região de sobrevenda, possível repique.`);
    else signals.push(`RSI (14) em ${rsi}: momento equilibrado sem extremos.`);
  }

  const body = Math.abs(last.close - last.open);
  const range = Math.max(last.high - last.low, 1e-8);
  if (body / range < 0.2) {
    signals.push('Último candle com corpo pequeno (indecisão / possível ponto de inflexão).');
  } else if (last.close > prev.high) {
    signals.push('Último candle rompeu a máxima do candle anterior com força.');
  } else if (last.close < prev.low) {
    signals.push('Último candle perdeu a mínima do candle anterior.');
  }

  const nearSup = supports[0] ? formatPrice(supports[0]) : '—';
  const nearRes = resistances[0] ? formatPrice(resistances[0]) : '—';

  const summary =
    trend === 'Alta'
      ? `${symbol} (${timeframe.toUpperCase()}) opera em tendência de alta, com variação recente de ${pctChange >= 0 ? '+' : ''}${pctChange.toFixed(2)}% nos últimos 20 candles.`
      : trend === 'Baixa'
      ? `${symbol} (${timeframe.toUpperCase()}) mostra tendência de baixa, acumulando ${pctChange.toFixed(2)}% nos últimos 20 candles.`
      : `${symbol} (${timeframe.toUpperCase()}) está em movimentação lateral, sem direção dominante definida entre suporte e resistência.`;

  const watch =
    trend === 'Alta'
      ? `Observe se o preço sustenta acima de ${nearSup} e ganha volume para testar a resistência em ${nearRes}.`
      : trend === 'Baixa'
      ? `Acompanhe a defesa do suporte em ${nearSup}; uma perda limpa pode acelerar quedas, enquanto a retomada de ${nearRes} alivia a pressão.`
      : `Aguarde um rompimento claro acima de ${nearRes} ou abaixo de ${nearSup} para confirmar a próxima direção.`;

  return {
    trend,
    trendTone,
    summary,
    supports: supports.map(formatPrice),
    resistances: resistances.map(formatPrice),
    signals,
    watch,
    engine: 'Leitura Técnica Local (EMA 20/50 + RSI 14 + Swings)',
  };
}
