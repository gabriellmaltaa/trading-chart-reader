import {
  calculateEMA,
  calculateRSI,
  calculateATR,
  findKeyLevels,
  formatPrice,
} from './indicators.js';

export function evaluateSkills(candles, skills, symbol, timeframe) {
  if (!Array.isArray(candles) || candles.length < 5) {
    return null;
  }

  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const enabledSkills = (skills || []).filter((s) => s.enabled !== false);

  const { supports, resistances } = findKeyLevels(candles);
  const nearestSupport = supports[0] ?? last.low;
  const nearestResistance = resistances[0] ?? last.high;

  const agentResults = [];
  let bullVotes = 0;
  let bearVotes = 0;

  for (const skill of enabledSkills) {
    const p = skill.params || {};
    const g = skill.guidance || {};

    if (skill.id === 'trend-agent') {
      const fast = calculateEMA(candles, Number(p.fastEma) || 20);
      const slow = calculateEMA(candles, Number(p.slowEma) || 50);
      const fVal = fast[fast.length - 1]?.value ?? last.close;
      const sVal = slow[slow.length - 1]?.value ?? last.close;
      const distPct = ((last.close - fVal) / Math.max(fVal, 1e-8)) * 100;

      if (last.close > fVal && fVal > sVal) {
        bullVotes += skill.weight || 1;
        const stretched = Math.abs(distPct) >= (Number(p.stretchPct) || 2.5);
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: stretched ? 'warn' : 'bull',
          statusLabel: stretched ? 'Alta Esticada' : 'Tendência de Alta',
          metric: `EMA ${p.fastEma || 20} > ${p.slowEma || 50} (${distPct >= 0 ? '+' : ''}${distPct.toFixed(1)}%)`,
          guidance: stretched
            ? `${g.bull || ''} Atenção: preço afastado ${distPct.toFixed(1)}% da EMA.`
            : g.bull || '',
          priority: stretched ? 85 : 80,
        });
      } else if (last.close < fVal && fVal < sVal) {
        bearVotes += skill.weight || 1;
        const stretched = Math.abs(distPct) >= (Number(p.stretchPct) || 2.5);
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: stretched ? 'warn' : 'bear',
          statusLabel: stretched ? 'Baixa Esticada' : 'Tendência de Baixa',
          metric: `EMA ${p.fastEma || 20} < ${p.slowEma || 50} (${distPct.toFixed(1)}%)`,
          guidance: g.bear || '',
          priority: stretched ? 85 : 80,
        });
      } else {
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: 'neutral',
          statusLabel: 'Mercado Lateral',
          metric: `Médias cruzadas`,
          guidance: g.neutral || '',
          priority: 65,
        });
      }
    } else if (skill.id === 'sr-agent') {
      const proxThreshold = Number(p.proximityPct) || 0.8;
      const distSupPct = ((last.close - nearestSupport) / Math.max(last.close, 1e-8)) * 100;
      const distResPct = ((nearestResistance - last.close) / Math.max(last.close, 1e-8)) * 100;

      if (distSupPct <= proxThreshold) {
        bullVotes += 0.7;
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: 'bull',
          statusLabel: 'Em Zona de Suporte',
          metric: `Suporte a ${distSupPct.toFixed(2)}%`,
          guidance: g.nearSupport || '',
          priority: 92,
        });
      } else if (distResPct <= proxThreshold) {
        bearVotes += 0.7;
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: 'warn',
          statusLabel: 'Em Zona de Resistência',
          metric: `Resistência a ${distResPct.toFixed(2)}%`,
          guidance: g.nearResistance || '',
          priority: 92,
        });
      } else {
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: 'neutral',
          statusLabel: 'Meio de Canal',
          metric: `Sup ${distSupPct.toFixed(1)}% · Res ${distResPct.toFixed(1)}%`,
          guidance: g.midRange || '',
          priority: 55,
        });
      }
    } else if (skill.id === 'momentum-agent') {
      const rsi = calculateRSI(candles, Number(p.rsiPeriod) || 14);
      const ob = Number(p.overbought) || 70;
      const os = Number(p.oversold) || 30;

      if (rsi !== null && rsi >= ob) {
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: 'warn',
          statusLabel: 'Sobrecompra',
          metric: `RSI (${p.rsiPeriod || 14}): ${rsi}`,
          guidance: g.overbought || '',
          priority: 88,
        });
      } else if (rsi !== null && rsi <= os) {
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: 'warn',
          statusLabel: 'Sobrevenda',
          metric: `RSI (${p.rsiPeriod || 14}): ${rsi}`,
          guidance: g.oversold || '',
          priority: 88,
        });
      } else {
        if (rsi !== null && rsi >= 55) bullVotes += 0.5;
        else if (rsi !== null && rsi <= 45) bearVotes += 0.5;
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: rsi >= 55 ? 'bull' : rsi <= 45 ? 'bear' : 'neutral',
          statusLabel: 'Momentum Equilibrado',
          metric: `RSI (${p.rsiPeriod || 14}): ${rsi ?? '—'}`,
          guidance: g.balanced || '',
          priority: 60,
        });
      }
    } else if (skill.id === 'price-action-agent') {
      const body = Math.abs(last.close - last.open);
      const range = Math.max(last.high - last.low, 1e-8);
      const upperWick = last.high - Math.max(last.open, last.close);
      const lowerWick = Math.min(last.open, last.close) - last.low;
      const dojiRatio = Number(p.dojiRatio) || 0.18;
      const wickMult = Number(p.wickMultiplier) || 2.0;

      const isBullEngulf =
        last.close > last.open &&
        prev.close < prev.open &&
        last.close >= prev.open &&
        last.open <= prev.close;
      const isBearEngulf =
        last.close < last.open &&
        prev.close > prev.open &&
        last.open >= prev.close &&
        last.close <= prev.open;

      if (isBullEngulf || lowerWick >= body * wickMult) {
        bullVotes += 0.9;
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: 'bull',
          statusLabel: isBullEngulf ? 'Engolfo de Alta' : 'Rejeição Inferior (Martelo)',
          metric: 'Gatilho Comprador',
          guidance: g.bullSignal || '',
          priority: 86,
        });
      } else if (isBearEngulf || upperWick >= body * wickMult) {
        bearVotes += 0.9;
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: 'bear',
          statusLabel: isBearEngulf ? 'Engolfo de Baixa' : 'Rejeição Superior',
          metric: 'Gatilho Vendedor',
          guidance: g.bearSignal || '',
          priority: 86,
        });
      } else if (body / range < dojiRatio) {
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: 'neutral',
          statusLabel: 'Candle de Indecisão (Doji)',
          metric: `Corpo ${Math.round((body / range) * 100)}%`,
          guidance: g.indecision || '',
          priority: 72,
        });
      } else if (last.close > prev.high) {
        bullVotes += 0.6;
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: 'bull',
          statusLabel: 'Rompimento de Máxima',
          metric: 'Força Compradora',
          guidance: g.bullSignal || '',
          priority: 76,
        });
      } else if (last.close < prev.low) {
        bearVotes += 0.6;
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: 'bear',
          statusLabel: 'Perda de Mínima',
          metric: 'Pressão Vendedora',
          guidance: g.bearSignal || '',
          priority: 76,
        });
      } else {
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: 'neutral',
          statusLabel: 'Sem Padrão Crítico',
          metric: 'Candle normal',
          guidance: g.indecision || '',
          priority: 45,
        });
      }
    } else if (skill.id === 'breakout-agent') {
      const volPeriod = Number(p.volumePeriod) || 20;
      const spike = Number(p.volumeSpike) || 1.4;
      const recentVols = candles.slice(-volPeriod - 1, -1).map((c) => c.volume || 0);
      const avgVol =
        recentVols.length > 0
          ? recentVols.reduce((a, b) => a + b, 0) / recentVols.length
          : last.volume || 1;
      const volRatio = (last.volume || 0) / Math.max(avgVol, 1);

      if (volRatio >= spike) {
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: last.close >= last.open ? 'bull' : 'bear',
          statusLabel: 'Expansão de Volume',
          metric: `Vol ${volRatio.toFixed(1)}x da média`,
          guidance: g.strongVolume || '',
          priority: 84,
        });
      } else if (volRatio < 0.75) {
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: 'neutral',
          statusLabel: 'Volume Fraco',
          metric: `Vol ${volRatio.toFixed(1)}x da média`,
          guidance: g.weakVolume || '',
          priority: 70,
        });
      } else {
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: 'neutral',
          statusLabel: 'Volume Estável',
          metric: `Vol ${volRatio.toFixed(1)}x da média`,
          guidance: g.compression || '',
          priority: 50,
        });
      }
    } else if (skill.id === 'risk-agent') {
      const atr = calculateATR(candles, Number(p.atrPeriod) || 14);
      const atrPct = atr ? (atr / Math.max(last.close, 1e-8)) * 100 : 0;
      const risk = Math.max(last.close - nearestSupport, atr || last.close * 0.005);
      const reward = Math.max(nearestResistance - last.close, 0);
      const rr = reward / Math.max(risk, 1e-8);
      const minRR = Number(p.minRiskReward) || 1.5;
      const highVolPct = Number(p.highVolatilityPct) || 2.5;

      if (atrPct >= highVolPct) {
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: 'warn',
          statusLabel: 'Alta Volatilidade',
          metric: `ATR ${atrPct.toFixed(2)}% · R/R ${rr.toFixed(1)}:1`,
          guidance: g.highVol || '',
          priority: 90,
        });
      } else if (rr >= minRR) {
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: 'bull',
          statusLabel: 'Risco/Retorno Favorável',
          metric: `R/R ${rr.toFixed(1)}:1 · ATR ${atrPct.toFixed(2)}%`,
          guidance: g.favorable || '',
          priority: 74,
        });
      } else {
        agentResults.push({
          id: skill.id,
          name: skill.name,
          category: skill.category,
          tone: 'warn',
          statusLabel: 'Risco/Retorno Apertado',
          metric: `R/R ${rr.toFixed(1)}:1 · ATR ${atrPct.toFixed(2)}%`,
          guidance: g.unfavorable || '',
          priority: 82,
        });
      }
    }
  }

  let overallTrend = 'Lateral';
  let trendTone = 'neutral';
  if (bullVotes - bearVotes >= 0.8) {
    overallTrend = 'Alta';
    trendTone = 'bull';
  } else if (bearVotes - bullVotes >= 0.8) {
    overallTrend = 'Baixa';
    trendTone = 'bear';
  }

  const sortedByPriority = [...agentResults].sort((a, b) => b.priority - a.priority);
  const leadAgent = sortedByPriority[0] || null;

  const summary = leadAgent
    ? `${symbol} (${timeframe.toUpperCase()}) está em cenário de ${overallTrend.toLowerCase()}. Situação principal: ${leadAgent.statusLabel} (${leadAgent.name}).`
    : `${symbol} (${timeframe.toUpperCase()}) avaliado sem agentes ativos.`;

  return {
    trend: overallTrend,
    trendTone,
    summary,
    supports: supports.map(formatPrice),
    resistances: resistances.map(formatPrice),
    leadAgent,
    agents: agentResults,
  };
}
