import {
  createChart,
  CandlestickSeries,
  LineSeries,
  HistogramSeries,
} from 'lightweight-charts';
import { calculateEMA, analyzeCandlesLocally, formatPrice } from './lib/indicators.js';
import { fetchMarketCandles, parseCSV } from './lib/marketData.js';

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
  apiKey: sessionStorage.getItem('chartsense_gemini_key') || '',
  hasServerKey: false,
  imageBase64: null,
  imageMimeType: null,
};

// DOM refs
const els = {
  tabLive: document.getElementById('tab-live'),
  tabImage: document.getElementById('tab-image'),
  viewLive: document.getElementById('view-live'),
  viewImage: document.getElementById('view-image'),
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
  btnAnalyzeLive: document.getElementById('btn-analyze-live'),
  dropzone: document.getElementById('dropzone'),
  imageInput: document.getElementById('image-input'),
  dropzoneEmpty: document.getElementById('dropzone-empty'),
  dropzonePreview: document.getElementById('dropzone-preview'),
  previewImg: document.getElementById('preview-img'),
  btnClearImage: document.getElementById('btn-clear-image'),
  imageContext: document.getElementById('image-context'),
  btnAnalyzeImage: document.getElementById('btn-analyze-image'),
  readingBadge: document.getElementById('reading-badge'),
  readingEmpty: document.getElementById('reading-empty'),
  readingLoading: document.getElementById('reading-loading'),
  readingError: document.getElementById('reading-error'),
  readingContent: document.getElementById('reading-content'),
  resSummary: document.getElementById('res-summary'),
  resSupports: document.getElementById('res-supports'),
  resResistances: document.getElementById('res-resistances'),
  resSignals: document.getElementById('res-signals'),
  resWatch: document.getElementById('res-watch'),
  resEngine: document.getElementById('res-engine'),
  btnTheme: document.getElementById('btn-theme'),
  iconMoon: document.getElementById('icon-moon'),
  iconSun: document.getElementById('icon-sun'),
  btnApiKey: document.getElementById('btn-api-key'),
  apiStatusDot: document.getElementById('api-status-dot'),
  apiStatusText: document.getElementById('api-status-text'),
  apiModal: document.getElementById('api-modal'),
  apiForm: document.getElementById('api-form'),
  geminiKeyInput: document.getElementById('gemini-key-input'),
  btnCloseModal: document.getElementById('btn-close-modal'),
  btnClearKey: document.getElementById('btn-clear-key'),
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
    rightPriceScale: {
      borderColor: colors.border,
    },
    timeScale: {
      borderColor: colors.border,
      timeVisible: true,
    },
    crosshair: {
      mode: 0,
    },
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
    if (data) {
      updateOhlcHud(data);
    } else if (state.candles.length) {
      updateOhlcHud(state.candles[state.candles.length - 1]);
    }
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
      layout: {
        background: { color: colors.background },
        textColor: colors.text,
      },
      grid: {
        vertLines: { color: colors.grid },
        horzLines: { color: colors.grid },
      },
      rightPriceScale: { borderColor: colors.border },
      timeScale: { borderColor: colors.border },
    });
  }
}

// Mode switching
function switchMode(mode) {
  state.mode = mode;
  const isLive = mode === 'live';
  els.tabLive.classList.toggle('is-active', isLive);
  els.tabImage.classList.toggle('is-active', !isLive);
  els.tabLive.setAttribute('aria-selected', String(isLive));
  els.tabImage.setAttribute('aria-selected', String(!isLive));
  els.viewLive.classList.toggle('hidden', !isLive);
  els.viewImage.classList.toggle('hidden', isLive);
}

// Reading UI
function setReadingState(view) {
  els.readingEmpty.classList.toggle('hidden', view !== 'empty');
  els.readingLoading.classList.toggle('hidden', view !== 'loading');
  els.readingError.classList.toggle('hidden', view !== 'error');
  els.readingContent.classList.toggle('hidden', view !== 'content');
}

function renderReading(data) {
  els.readingBadge.textContent = data.trend || 'Lateral';
  els.readingBadge.className = `trend-badge is-${data.trendTone || 'neutral'}`;
  els.resSummary.textContent = data.summary || '';

  els.resSupports.innerHTML = (data.supports || ['—']).map((s) => `<li>${s}</li>`).join('');
  els.resResistances.innerHTML = (data.resistances || ['—']).map((r) => `<li>${r}</li>`).join('');
  els.resSignals.innerHTML = (data.signals || []).map((sig) => `<li>${sig}</li>`).join('');
  els.resWatch.textContent = data.watch || '';
  els.resEngine.textContent = data.engine || '';

  setReadingState('content');
}

function showReadingError(msg) {
  els.readingBadge.textContent = 'Erro';
  els.readingBadge.className = 'trend-badge is-neutral';
  els.readingError.textContent = msg;
  setReadingState('error');
}

// API Key status
async function checkServerHealth() {
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    state.hasServerKey = Boolean(data.hasServerKey);
  } catch {
    state.hasServerKey = false;
  }
  updateApiStatusUI();
}

function hasAiKey() {
  return Boolean(state.apiKey || state.hasServerKey);
}

function updateApiStatusUI() {
  const ready = hasAiKey();
  els.apiStatusDot.classList.toggle('is-ready', ready);
  els.apiStatusText.textContent = ready ? 'Gemini IA' : 'IA Local';
}

// Analyze handlers
async function handleAnalyzeLive() {
  if (!state.candles.length) return;
  setReadingState('loading');
  els.readingBadge.textContent = 'Analisando';
  els.readingBadge.className = 'trend-badge is-neutral';

  if (hasAiKey()) {
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (state.apiKey) headers['x-gemini-api-key'] = state.apiKey;
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          mode: 'candles',
          symbol: state.symbolName,
          timeframe: state.timeframe,
          candles: state.candles,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        renderReading(data);
        return;
      }
    } catch {
      // Fallback to local engine
    }
  }

  const localReading = analyzeCandlesLocally(state.candles, state.symbolName, state.timeframe);
  renderReading(localReading);
}

async function handleAnalyzeImage() {
  if (!state.imageBase64 || !state.imageMimeType) return;

  if (!hasAiKey()) {
    showReadingError(
      'Para ler prints de gráficos, configure uma Gemini API Key clicando em "IA Local" no topo.'
    );
    els.apiModal.showModal();
    return;
  }

  setReadingState('loading');
  els.readingBadge.textContent = 'Analisando';
  els.readingBadge.className = 'trend-badge is-neutral';

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (state.apiKey) headers['x-gemini-api-key'] = state.apiKey;
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        mode: 'image',
        imageBase64: state.imageBase64,
        mimeType: state.imageMimeType,
        context: els.imageContext.value.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showReadingError(data.error || 'Falha ao analisar a imagem.');
      return;
    }
    renderReading(data);
  } catch {
    showReadingError('Erro de conexão com o servidor de análise.');
  }
}

// Image handling
function loadImageFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  const reader = new FileReader();
  reader.onload = () => {
    const dataUrl = String(reader.result || '');
    const [meta, base64] = dataUrl.split(',');
    const mimeMatch = meta.match(/data:(.*?);/);
    state.imageBase64 = base64 || null;
    state.imageMimeType = mimeMatch ? mimeMatch[1] : file.type;
    els.previewImg.src = dataUrl;
    els.dropzoneEmpty.classList.add('hidden');
    els.dropzonePreview.classList.remove('hidden');
    els.btnAnalyzeImage.disabled = false;
  };
  reader.readAsDataURL(file);
}

function clearImage() {
  state.imageBase64 = null;
  state.imageMimeType = null;
  els.previewImg.src = '';
  els.imageInput.value = '';
  els.dropzoneEmpty.classList.remove('hidden');
  els.dropzonePreview.classList.add('hidden');
  els.btnAnalyzeImage.disabled = true;
}

// Event Listeners
els.tabLive.addEventListener('click', () => switchMode('live'));
els.tabImage.addEventListener('click', () => switchMode('image'));

els.marketSelect.addEventListener('change', (e) => {
  state.market = e.target.value;
  loadMarket();
});

els.tfButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    els.tfButtons.forEach((b) => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    state.timeframe = btn.dataset.tf;
    loadMarket();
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

els.btnAnalyzeLive.addEventListener('click', handleAnalyzeLive);
els.btnAnalyzeImage.addEventListener('click', handleAnalyzeImage);

els.dropzone.addEventListener('click', (e) => {
  if (e.target === els.btnClearImage) return;
  els.imageInput.click();
});
els.imageInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) loadImageFile(file);
});
els.btnClearImage.addEventListener('click', (e) => {
  e.stopPropagation();
  clearImage();
});

els.dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  els.dropzone.classList.add('is-dragover');
});
els.dropzone.addEventListener('dragleave', () => {
  els.dropzone.classList.remove('is-dragover');
});
els.dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  els.dropzone.classList.remove('is-dragover');
  const file = e.dataTransfer?.files?.[0];
  if (file) loadImageFile(file);
});

window.addEventListener('paste', (e) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) {
        switchMode('image');
        loadImageFile(file);
      }
      break;
    }
  }
});

els.btnTheme.addEventListener('click', () => {
  applyTheme(state.theme === 'dark' ? 'light' : 'dark');
});

els.btnApiKey.addEventListener('click', () => {
  els.geminiKeyInput.value = state.apiKey;
  els.apiModal.showModal();
});
els.btnCloseModal.addEventListener('click', () => els.apiModal.close());
els.btnClearKey.addEventListener('click', () => {
  state.apiKey = '';
  sessionStorage.removeItem('chartsense_gemini_key');
  els.geminiKeyInput.value = '';
  updateApiStatusUI();
  els.apiModal.close();
});
els.apiForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const val = els.geminiKeyInput.value.trim();
  state.apiKey = val;
  if (val) sessionStorage.setItem('chartsense_gemini_key', val);
  else sessionStorage.removeItem('chartsense_gemini_key');
  updateApiStatusUI();
  els.apiModal.close();
});

// Boot
applyTheme(state.theme);
initChart();
checkServerHealth();
loadMarket();
