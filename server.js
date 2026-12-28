const express = require('express');
const path = require('path');
const fs = require('fs');
const { GoogleGenAI } = require('@google/genai');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(express.json({ limit: '15mb' }));

function getApiKey(req) {
  const headerKey = req.headers['x-gemini-api-key'];
  if (typeof headerKey === 'string' && headerKey.trim()) {
    return headerKey.trim();
  }
  return process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
}

function extractJson(text) {
  if (!text) return null;
  const cleaned = text
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    hasServerKey: Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY),
  });
});

app.get('/api/market', async (req, res) => {
  const symbol = String(req.query.symbol || 'BTCUSDT').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const interval = String(req.query.interval || '1h').toLowerCase();
  const allowedIntervals = new Set(['15m', '1h', '4h', '1d']);
  const safeInterval = allowedIntervals.has(interval) ? interval : '1h';

  try {
    const url = `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${safeInterval}&limit=120`;
    const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) {
      return res.json({ symbol, interval: safeInterval, fallback: true, candles: [] });
    }
    const raw = await response.json();
    const candles = raw.map((k) => ({
      time: Math.floor(k[0] / 1000),
      open: Number(k[1]),
      high: Number(k[2]),
      low: Number(k[3]),
      close: Number(k[4]),
      volume: Number(k[5]),
    }));
    res.json({ symbol, interval: safeInterval, source: 'Binance Ao Vivo', candles });
  } catch (err) {
    res.json({ symbol, interval: safeInterval, fallback: true, candles: [] });
  }
});

app.post('/api/analyze', async (req, res) => {
  const apiKey = getApiKey(req);
  if (!apiKey) {
    return res.status(400).json({
      code: 'NO_API_KEY',
      error: 'Chave Gemini API não configurada. Adicione uma chave em "IA Local / Configurar" ou via GEMINI_API_KEY.',
    });
  }

  const { mode, imageBase64, mimeType, context, symbol, timeframe, candles } = req.body || {};

  const systemPrompt = [
    'Você é um analista técnico objetivo e didático. Responda SEMPRE em português (pt-BR) e em JSON válido puro, sem markdown.',
    'Formato exato do JSON:',
    '{',
    '  "trend": "Alta" | "Baixa" | "Lateral",',
    '  "summary": "Resumo claro em 2 frases diretas.",',
    '  "supports": ["nível 1", "nível 2"],',
    '  "resistances": ["nível 1", "nível 2"],',
    '  "signals": ["sinal 1", "sinal 2", "sinal 3"],',
    '  "watch": "O que observar nos próximos movimentos em 1-2 frases."',
    '}',
  ].join('\n');

  try {
    const ai = new GoogleGenAI({ apiKey });
    let input;

    if (mode === 'image') {
      if (!imageBase64 || !mimeType) {
        return res.status(400).json({ error: 'Imagem do gráfico não enviada.' });
      }
      const userText = context
        ? `${systemPrompt}\n\nAnalise este gráfico de trading. Contexto informado pelo usuário: ${context}`
        : `${systemPrompt}\n\nAnalise este print de gráfico de trading com linguagem simples e direta.`;

      input = [
        { type: 'text', text: userText },
        { type: 'image', data: imageBase64, mime_type: mimeType },
      ];
    } else if (mode === 'candles') {
      const slice = Array.isArray(candles) ? candles.slice(-45) : [];
      const compact = slice.map((c) => ({
        t: c.time,
        o: c.open,
        h: c.high,
        l: c.low,
        c: c.close,
        v: c.volume,
      }));
      const textPrompt = `${systemPrompt}\n\nAtivo: ${symbol || 'Desconhecido'} | Timeframe: ${timeframe || '1h'}\nÚltimos candles OHLCV (JSON):\n${JSON.stringify(compact)}`;
      if (imageBase64 && mimeType) {
        input = [
          {
            type: 'text',
            text: `${textPrompt}\n\nAbaixo também está a captura visual atual do gráfico aberto no app:`,
          },
          { type: 'image', data: imageBase64, mime_type: mimeType },
        ];
      } else {
        input = textPrompt;
      }
    } else {
      return res.status(400).json({ error: 'Modo de análise inválido.' });
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input,
    });

    const parsed = extractJson(interaction.output_text);
    if (!parsed) {
      return res.status(502).json({
        error: 'A IA respondeu em um formato inesperado. Tente novamente.',
      });
    }

    const trendLower = String(parsed.trend || '').toLowerCase();
    const trendTone = trendLower.includes('alta')
      ? 'bull'
      : trendLower.includes('baixa')
      ? 'bear'
      : 'neutral';

    res.json({
      trend: parsed.trend || 'Lateral',
      trendTone,
      summary: parsed.summary || '',
      supports: Array.isArray(parsed.supports) && parsed.supports.length ? parsed.supports : ['—'],
      resistances: Array.isArray(parsed.resistances) && parsed.resistances.length ? parsed.resistances : ['—'],
      signals: Array.isArray(parsed.signals) ? parsed.signals : [],
      watch: parsed.watch || '',
      engine: 'Gemini AI (gemini-helium)',
    });
  } catch (err) {
    res.status(500).json({
      error: err?.message || 'Erro ao analisar gráfico com Gemini AI.',
    });
  }
});

const distDir = path.join(__dirname, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`ChartSense API rodando em http://localhost:${PORT}`);
});
