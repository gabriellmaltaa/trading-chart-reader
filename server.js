const express = require('express');
const path = require('path');
const fs = require('fs');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3001;

const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'skills-db.json');

app.use(express.json({ limit: '2mb' }));

function readSkillsDb() {
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return { version: 1, updatedAt: new Date().toISOString(), skills: [] };
  }
}

function writeSkillsDb(db) {
  db.updatedAt = new Date().toISOString();
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf-8');
  return db;
}

const DEFAULT_DB = readSkillsDb();

app.get('/api/health', (req, res) => {
  const db = readSkillsDb();
  res.json({
    ok: true,
    skillsCount: Array.isArray(db.skills) ? db.skills.length : 0,
  });
});

app.get('/api/skills', (req, res) => {
  const db = readSkillsDb();
  res.json(db);
});

app.patch('/api/skills/:id', (req, res) => {
  const { id } = req.params;
  const db = readSkillsDb();
  const idx = db.skills.findIndex((s) => s.id === id);
  if (idx === -1) {
    return res.status(404).json({ error: 'Habilidade não encontrada.' });
  }

  const current = db.skills[idx];
  const body = req.body || {};

  const updated = {
    ...current,
    enabled: typeof body.enabled === 'boolean' ? body.enabled : current.enabled,
    description: typeof body.description === 'string' ? body.description : current.description,
    params:
      body.params && typeof body.params === 'object'
        ? { ...current.params, ...body.params }
        : current.params,
    guidance:
      body.guidance && typeof body.guidance === 'object'
        ? { ...current.guidance, ...body.guidance }
        : current.guidance,
  };

  db.skills[idx] = updated;
  writeSkillsDb(db);
  res.json({ skill: updated, updatedAt: db.updatedAt });
});

app.post('/api/skills/reset', (req, res) => {
  const fresh = JSON.parse(JSON.stringify(DEFAULT_DB));
  writeSkillsDb(fresh);
  res.json(fresh);
});

app.get('/api/market', async (req, res) => {
  const symbol = String(req.query.symbol || 'BTCUSDT').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const interval = String(req.query.interval || '1h').toLowerCase();
  const allowedIntervals = new Set(['15m', '1h', '4h', '1d']);
  const safeInterval = allowedIntervals.has(interval) ? interval : '1h';

  try {
    const url = `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${safeInterval}&limit=120`;
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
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
  } catch {
    res.json({ symbol, interval: safeInterval, fallback: true, candles: [] });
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
  console.log(`ChartSense API (Skills DB) rodando em http://localhost:${PORT}`);
});
