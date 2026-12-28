import {
  createChart,
  CandlestickSeries,
  LineSeries,
  HistogramSeries,
} from 'lightweight-charts';
import { calculateEMA, formatPrice } from './lib/indicators.js';
import { fetchMarketCandles, parseCSV } from './lib/marketData.js';
import { evaluateSkills } from './lib/skillsEngine.js';

// State
const state = {
  mode: 'live',
  market: 'BINANCE:BTCUSDT',
  timeframe: '1h',
  candles: [],
  symbolName: 'BTC / USDT',
  sourceLabel: 'Ao vivo',
  showEma20: true,
  showEma50: true,
  showVolume: true,
  theme: localStorage.getItem('chartsense_theme') || 'light',
  skills: [],
  liveAutoTimer: null,
};

// DOM refs
const els = {
  tabLive: document.getElementById('tab-live'),
  tabSkills: document.getElementById('tab-skills'),
  viewLive: document.getElementById('view-live'),
  viewSkills: document.getElementById('view-skills'),
  skillsCountPill: document.getElementById('skills-count-pill'),
  marketSelect: document.getElementById('market-select'),
  tfButtons: document.querySelectorAll('.seg-btn[data-tf]'),
  toggleEma20: document.getElementById('toggle-ema20'),
  toggleEma50: document.getElementById('toggle-ema50'),
  toggleVolume: document.getElementById('toggle-volume'),
  csvUpload: document.getElementById('csv-upload'),
  hudName: document.getElementById('hud-name'),
  hudSource: document.getElementById('hud-source'),
  hudOhlc: document.getElementById('hud-ohlc'),
  chartContainer: document.getElementById('chart-container'),
  liveUpdatedAt: document.getElementById('live-updated-at'),
  toggleLiveAuto: document.getElementById('toggle-live-auto'),
  btnAnalyzeLive: document.getElementById('btn-analyze-live'),
  skillsGrid: document.getElementById('skills-grid'),
  btnResetSkills: document.getElementById('btn-reset-skills'),
  readingBadge: document.getElementById('reading-badge'),
  readingEmpty: document.getElementById('reading-empty'),
  readingError: document.getElementById('reading-error'),
  readingContent: document.getElementById('reading-content'),
  resSummary: document.getElementById('res-summary'),
  resSupports: document.getElementById('res-supports'),
  resResistances: document.getElementById('res-resistances'),
  leadAgentBox: document.getElementById('lead-agent-box'),
  leadAgentName: document.getElementById('lead-agent-name'),
  leadAgentStatus: document.getElementById('lead-agent-status'),
  leadAgentGuidance: document.getElementById('lead-agent-guidance'),
  resAgents: document.getElementById('res-agents'),
  btnTheme: document.getElementById('btn-theme'),
  iconMoon: document.getElementById('icon-moon'),
  iconSun: document.getElementById('icon-sun'),
};

// Chart setup
let chart;
let candleSeries;
let ema20Series;
let ema50Series;
let volumeSeries;

function getChartColors() {
  const dark = state.theme === 'dark';
  return {
    background: dark ? '#111827' : '#ffffff',
    text: dark ? '#94a3b8' : '#64748b',
    grid: dark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.05)',
    border: dark ? '#1f2937' : '#e2e8f0',
  };
}

function initChart() {
  const colors = getChartColors();
  chart = createChart(els.chartContainer, {
    width: els.chartContainer.clientWidth,
    height: els.chartContainer.clientHeight || 440,
    layout: {
      background: { color: colors.background },
      textColor: colors.text,
      fontFamily: "'Inter', sans-serif",
    },
    grid: {
      vertLines: { color: colors.grid },
      horzLines: { color: colors.grid },
    },
    rightPriceScale: { borderColor: colors.border },
    timeScale: { borderColor: colors.border, timeVisible: true },
    crosshair: { mode: 0 },
  });

  candleSeries = chart.addSeries(CandlestickSeries, {
    upColor: '#10b981',
    downColor: '#ef4444',
    borderVisible: false,
    wickUpColor: '#10b981',
    wickDownColor: '#ef4444',
  });

  ema20Series = chart.addSeries(LineSeries, {
    color: '#2563eb',
    lineWidth: 1.5,
    priceLineVisible: false,
    lastValueVisible: false,
  });

  ema50Series = chart.addSeries(LineSeries, {
    color: '#f59e0b',
    lineWidth: 1.5,
    priceLineVisible: false,
    lastValueVisible: false,
  });

  volumeSeries = chart.addSeries(HistogramSeries, {
    priceFormat: { type: 'volume' },
    priceScaleId: '',
  });
  volumeSeries.priceScale().applyOptions({
    scaleMargins: { top: 0.82, bottom: 0 },
  });

  chart.subscribeCrosshairMove((param) => {
    const data = param.seriesData.get(candleSeries);
    if (data) updateOhlcHud(data);
    else if (state.candles.length) updateOhlcHud(state.candles[state.candles.length - 1]);
  });

  const ro = new ResizeObserver(() => {
    if (!chart) return;
    chart.applyOptions({
      width: els.chartContainer.clientWidth,
      height: els.chartContainer.clientHeight || 440,
    });
  });
  ro.observe(els.chartContainer);
}

function updateOhlcHud(candle) {
  if (!candle) return;
  els.hudOhlc.innerHTML = `
    <span>A: ${formatPrice(candle.open)}</span>
    <span>M: ${formatPrice(candle.high)}</span>
    <span>m: ${formatPrice(candle.low)}</span>
    <span>F: ${formatPrice(candle.close)}</span>
  `;
}

function renderChartData() {
  if (!chart || !state.candles.length) return;
  candleSeries.setData(state.candles);

  ema20Series.setData(state.showEma20 ? calculateEMA(state.candles, 20) : []);
  ema50Series.setData(state.showEma50 ? calculateEMA(state.candles, 50) : []);
  volumeSeries.setData(
    state.showVolume
      ? state.candles.map((c) => ({
          time: c.time,
          value: c.volume || 0,
          color: c.close >= c.open ? 'rgba(16, 185, 129, 0.28)' : 'rgba(239, 68, 68, 0.28)',
        }))
      : []
  );

  chart.timeScale().fitContent();
  els.hudName.textContent = state.symbolName;
  els.hudSource.textContent = state.sourceLabel;
  updateOhlcHud(state.candles[state.candles.length - 1]);
}

async function loadMarket() {
  const result = await fetchMarketCandles(state.market, state.timeframe);
  state.candles = result.candles;
  state.symbolName = result.name;
  state.sourceLabel = result.source;
  renderChartData();
}

// Theme
function applyTheme(theme) {
  state.theme = theme;
  localStorage.setItem('chartsense_theme', theme);
  document.documentElement.setAttribute('data-theme', theme);
  els.iconMoon.classList.toggle('hidden', theme === 'dark');
  els.iconSun.classList.toggle('hidden', theme !== 'dark');

  if (chart) {
    const colors = getChartColors();
    chart.applyOptions({
      layout: { background: { color: colors.background }, textColor: colors.text },
      grid: { vertLines: { color: colors.grid }, horzLines: { color: colors.grid } },
      rightPriceScale: { borderColor: colors.border },
      timeScale: { borderColor: colors.border },
    });
  }
}

// Mode switching
function switchMode(mode) {
  state.mode = mode;
  els.tabLive.classList.toggle('is-active', mode === 'live');
  els.tabSkills.classList.toggle('is-active', mode === 'skills');
  els.tabLive.setAttribute('aria-selected', String(mode === 'live'));
  els.tabSkills.setAttribute('aria-selected', String(mode === 'skills'));
  els.viewLive.classList.toggle('hidden', mode !== 'live');
  els.viewSkills.classList.toggle('hidden', mode !== 'skills');
}

// Reading UI
function setReadingState(view) {
  els.readingEmpty.classList.toggle('hidden', view !== 'empty');
  els.readingError.classList.toggle('hidden', view !== 'error');
  els.readingContent.classList.toggle('hidden', view !== 'content');
}

function nowTimeLabel() {
  return new Date().toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function renderReading(result) {
  if (!result) return;
  els.readingBadge.textContent = result.trend || 'Lateral';
  els.readingBadge.className = `trend-badge is-${result.trendTone || 'neutral'}`;
  els.resSummary.textContent = result.summary || '';

  els.resSupports.innerHTML = (result.supports || ['—']).map((s) => `<li>${s}</li>`).join('');
  els.resResistances.innerHTML = (result.resistances || ['—']).map((r) => `<li>${r}</li>`).join('');

  if (result.leadAgent) {
    els.leadAgentBox.classList.remove('hidden');
    els.leadAgentName.textContent = result.leadAgent.name;
    els.leadAgentStatus.textContent = result.leadAgent.statusLabel;
    els.leadAgentStatus.className = `agent-pill is-${result.leadAgent.tone || 'neutral'}`;
    els.leadAgentGuidance.textContent = result.leadAgent.guidance;
  } else {
    els.leadAgentBox.classList.add('hidden');
  }

  els.resAgents.innerHTML = (result.agents || [])
    .map(
      (ag) => `
      <div class="agent-row">
        <div class="agent-row-top">
          <span class="agent-row-name">${ag.name}</span>
          <span class="agent-pill is-${ag.tone || 'neutral'}">${ag.statusLabel}</span>
        </div>
        <span class="agent-row-metric">${ag.metric}</span>
        <p class="agent-row-guidance">${ag.guidance}</p>
      </div>`
    )
    .join('');

  setReadingState('content');
}

function showReadingError(msg) {
  els.readingBadge.textContent = 'Erro';
  els.readingBadge.className = 'trend-badge is-neutral';
  els.readingError.textContent = msg;
  setReadingState('error');
}

function runAgentsEvaluation() {
  if (!state.candles.length) return;
  const result = evaluateSkills(state.candles, state.skills, state.symbolName, state.timeframe);
  renderReading(result);
  els.liveUpdatedAt.textContent = `Leitura dos agentes atualizada às ${nowTimeLabel()}.`;
}

function setLiveAutoRefresh(enabled) {
  if (state.liveAutoTimer) {
    clearInterval(state.liveAutoTimer);
    state.liveAutoTimer = null;
  }
  if (!enabled) return;
  runAgentsEvaluation();
  state.liveAutoTimer = setInterval(async () => {
    if (state.mode !== 'live') return;
    await loadMarket();
    runAgentsEvaluation();
  }, 15000);
}

// Skills Database UI & API
function updateSkillsCountPill() {
  const total = state.skills.length;
  const active = state.skills.filter((s) => s.enabled !== false).length;
  els.skillsCountPill.textContent = `${active}/${total} Agentes`;
}

async function loadSkillsDb() {
  try {
    const res = await fetch('/api/skills');
    const data = await res.json();
    state.skills = Array.isArray(data.skills) ? data.skills : [];
  } catch {
    state.skills = [];
  }
  updateSkillsCountPill();
  renderSkillsGrid();
}

async function patchSkill(id, payload) {
  try {
    const res = await fetch(`/api/skills/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (res.ok && data.skill) {
      const idx = state.skills.findIndex((s) => s.id === id);
      if (idx !== -1) state.skills[idx] = data.skill;
      updateSkillsCountPill();
      renderSkillsGrid();
    }
  } catch {
    showReadingError('Erro ao salvar alteração no banco de habilidades.');
  }
}

async function resetSkillsDb() {
  try {
    const res = await fetch('/api/skills/reset', { method: 'POST' });
    const data = await res.json();
    if (res.ok && Array.isArray(data.skills)) {
      state.skills = data.skills;
      updateSkillsCountPill();
      renderSkillsGrid();
    }
  } catch {
    showReadingError('Erro ao restaurar banco de habilidades.');
  }
}

function renderSkillsGrid() {
  els.skillsGrid.innerHTML = state.skills
    .map((skill) => {
      const paramsHtml = Object.entries(skill.params || {})
        .map(
          ([key, val]) => `
          <div class="param-field">
            <label for="param-${skill.id}-${key}">${key}</label>
            <input
              id="param-${skill.id}-${key}"
              type="number"
              step="any"
              value="${val}"
              data-skill-id="${skill.id}"
              data-param-key="${key}"
            />
          </div>`
        )
        .join('');

      return `
        <article class="skill-card ${skill.enabled ? '' : 'is-disabled'}">
          <div class="skill-card-head">
            <div>
              <span class="skill-cat">${skill.category}</span>
              <h3 class="skill-name">${skill.name}</h3>
            </div>
            <label class="toggle-chip">
              <input
                type="checkbox"
                data-toggle-skill="${skill.id}"
                ${skill.enabled ? 'checked' : ''}
              />
              <span>${skill.enabled ? 'Ativo' : 'Pausado'}</span>
            </label>
          </div>
          <p class="skill-situation">Guia: ${skill.situation}</p>
          <p class="skill-desc">${skill.description}</p>
          <div class="skill-params">${paramsHtml}</div>
        </article>`;
    })
    .join('');

  els.skillsGrid.querySelectorAll('input[data-toggle-skill]').forEach((input) => {
    input.addEventListener('change', (e) => {
      patchSkill(e.target.dataset.toggleSkill, { enabled: e.target.checked });
    });
  });

  els.skillsGrid.querySelectorAll('input[data-param-key]').forEach((input) => {
    input.addEventListener('change', (e) => {
      const num = Number(e.target.value);
      if (Number.isNaN(num)) return;
      const skillId = e.target.dataset.skillId;
      const paramKey = e.target.dataset.paramKey;
      patchSkill(skillId, { params: { [paramKey]: num } });
    });
  });
}

// Event Listeners
els.tabLive.addEventListener('click', () => switchMode('live'));
els.tabSkills.addEventListener('click', () => switchMode('skills'));

els.marketSelect.addEventListener('change', async (e) => {
  state.market = e.target.value;
  await loadMarket();
});

els.tfButtons.forEach((btn) => {
  btn.addEventListener('click', async () => {
    els.tfButtons.forEach((b) => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    state.timeframe = btn.dataset.tf;
    await loadMarket();
  });
});

els.toggleEma20.addEventListener('change', (e) => {
  state.showEma20 = e.target.checked;
  renderChartData();
});
els.toggleEma50.addEventListener('change', (e) => {
  state.showEma50 = e.target.checked;
  renderChartData();
});
els.toggleVolume.addEventListener('change', (e) => {
  state.showVolume = e.target.checked;
  renderChartData();
});

els.csvUpload.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const candles = parseCSV(text);
    state.candles = candles;
    state.symbolName = file.name.replace(/\.csv$/i, '');
    state.sourceLabel = 'CSV Local';
    renderChartData();
  } catch (err) {
    showReadingError(err.message || 'Erro ao importar CSV.');
  }
  e.target.value = '';
});

els.btnAnalyzeLive.addEventListener('click', runAgentsEvaluation);
els.toggleLiveAuto.addEventListener('change', (e) => setLiveAutoRefresh(e.target.checked));
els.btnResetSkills.addEventListener('click', resetSkillsDb);

els.btnTheme.addEventListener('click', () => {
  applyTheme(state.theme === 'dark' ? 'light' : 'dark');
});

// Boot
applyTheme(state.theme);
initChart();
loadSkillsDb();
loadMarket();
