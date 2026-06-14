// Application Global State
const state = {
  trades: [],
  filteredTrades: [],
  activeTab: 'dashboard',
  editingTradeId: null,
  activeScreenshot: null, // Base64 data string
  checklistTemplate: [],
  customMistakes: [],
  selectedFormPsychology: 'Neutral',
  selectedFormType: 'BUY',
  deferredInstallPrompt: null
};

// Sync Channel for cross-tab notifications
const syncChannel = new BroadcastChannel('trading_journal_sync');

// ==========================================
// 1. APP INITIALIZATION & ROUTING
// ==========================================

document.addEventListener('DOMContentLoaded', async () => {
  // Initialize Database
  try {
    await window.tradingDB.init();
    
    // Load Settings & Templates
    await loadSettingsAndTemplates();
    
    // Load Trades from IndexedDB
    state.trades = await window.tradingDB.getAllTrades();
    
    // Set initial view state
    state.filteredTrades = [...state.trades];
    
    // Set default date picker values in filters
    setDefaultFilterDates();
    
    // Render UI Components
    renderDashboard();
    renderHistory();
    renderDailyChecklist();
    renderMistakesManager();
    updateReviewPeriodStats();
    
    // Setup Event Listeners
    setupEventListeners();
    
    // Register PWA Service Worker
    registerServiceWorker();
    
    // Restore notes draft if available
    restoreNotesDraft();

    // Listen for database changes broadcasted by other contexts (like sidebar assistant)
    syncChannel.onmessage = async (event) => {
      if (event.data === 'sync_db') {
        state.trades = await window.tradingDB.getAllTrades();
        state.filteredTrades = [...state.trades];
        renderDashboard();
        renderHistory();
        renderDailyChecklist();
        updateReviewPeriodStats();
      }
    };

    // Hide Loading Spinner
    const spinner = document.getElementById('appLoading');
    if (spinner) {
      spinner.classList.add('opacity-0');
      setTimeout(() => spinner.remove(), 300);
    }
  } catch (err) {
    console.error("Database startup failed:", err);
    showToast("Error initializing local database. Please refresh.", "error");
    // Hide Loading Spinner even on database connection failure
    const spinner = document.getElementById('appLoading');
    if (spinner) {
      spinner.classList.add('opacity-0');
      setTimeout(() => spinner.remove(), 300);
    }
  }
});

// Load templates and checklists
async function loadSettingsAndTemplates() {
  const defaultGeneralChecklist = [
    "Trend Confirmed",
    "Risk Reward Above 1:2",
    "Stop Loss Defined",
    "Entry Confirmed",
    "No Emotional Trading",
    "News Checked"
  ];

  const defaultIFVGChecklist = [
    "[CONTEXT] Price at HTF Supply / Demand",
    "[CONFIRMATION] Liquidity grab confirmed",
    "[CONFIRMATION] CHoCH formed",
    "[ENTRY] Price pulls back into IFVG",
    "[ENTRY] Rejection candle closes away from IFVG",
    "[RULE] Did price run without pulling back?"
  ];
  
  const defaultMistakes = [
    "FOMO Entry",
    "Revenge Trading",
    "Overtrading",
    "Premature Exit",
    "Ignored Stop Loss",
    "Position Sizing Error"
  ];

  const templates = await window.tradingDB.getSetting('checklist_templates');
  if (templates) {
    state.checklistTemplates = templates;
  } else {
    // Check if there's an existing checklist_template setting
    const oldFlat = await window.tradingDB.getSetting('checklist_template');
    state.checklistTemplates = {
      "General": oldFlat || defaultGeneralChecklist,
      "IFVG Reversal": defaultIFVGChecklist
    };
    await window.tradingDB.saveSetting('checklist_templates', state.checklistTemplates);
  }

  // Ensure IFVG Reversal items are fully initialized in the database
  let updated = false;
  defaultIFVGChecklist.forEach(item => {
    if (!state.checklistTemplates["IFVG Reversal"].includes(item)) {
      state.checklistTemplates["IFVG Reversal"].push(item);
      updated = true;
    }
  });
  if (updated) {
    await window.tradingDB.saveSetting('checklist_templates', state.checklistTemplates);
  }

  state.customMistakes = await window.tradingDB.getSetting('mistakes_list', defaultMistakes);
}

// Set default dates for history filters (past 30 days)
function setDefaultFilterDates() {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - 30);
  
  document.getElementById('filterStartDate').value = start.toISOString().split('T')[0];
  document.getElementById('filterEndDate').value = end.toISOString().split('T')[0];
}

// Register service worker
function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js')
      .then(reg => console.log('Service Worker Registered successfully.', reg.scope))
      .catch(err => console.warn('Service worker registration failed:', err));
  }

  // PWA Install Prompt Listener
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    const btn = document.getElementById('btnInstallPWA');
    if (btn) btn.classList.remove('hidden');
  });

  window.addEventListener('appinstalled', () => {
    state.deferredInstallPrompt = null;
    const btn = document.getElementById('btnInstallPWA');
    if (btn) btn.classList.add('hidden');
    showToast("Trading Journal installed successfully!");
  });
}

// Switch main tab panels
function switchTab(tabId) {
  state.activeTab = tabId;
  
  // Update Navigation Active styles
  const tabs = [
    { id: 'dashboard', btn: 'btnTabDashboard' },
    { id: 'history', btn: 'btnTabHistory' },
    { id: 'advanced', btn: 'btnTabAdvanced' }
  ];
  
  tabs.forEach(t => {
    const btn = document.getElementById(t.btn);
    if (!btn) return;
    if (t.id === tabId) {
      btn.className = "tab-btn px-4 py-2 text-sm font-semibold rounded-lg bg-brand-500 text-white shadow-sm flex items-center space-x-2";
    } else {
      btn.className = "tab-btn px-4 py-2 text-sm font-semibold rounded-lg text-slate-400 hover:text-slate-200 transition-all flex items-center space-x-2";
    }
  });

  // Toggle visible containers
  document.getElementById('viewDashboard').classList.toggle('hidden', tabId !== 'dashboard');
  document.getElementById('viewHistory').classList.toggle('hidden', tabId !== 'history');
  document.getElementById('viewAdvanced').classList.toggle('hidden', tabId !== 'advanced');
  
  // Collapse Mobile menu
  document.getElementById('mobileMenuPanel').classList.add('hidden');

  // Trigger chart re-draw if returning to dashboard
  if (tabId === 'dashboard') {
    renderDashboard();
  }
}

// ==========================================
// 2. DASHBOARD & ANALYTICS RENDERING
// ==========================================

function renderDashboard() {
  if (state.trades.length === 0) {
    document.getElementById('metricNetPL').textContent = '$0.00';
    document.getElementById('metricNetPL').className = 'text-xl md:text-2xl font-extrabold tracking-tight mt-1 block text-slate-400';
    document.getElementById('metricNetPLPercent').textContent = 'No trades logged';
    document.getElementById('metricWinRate').textContent = '0.0%';
    document.getElementById('metricTotalTrades').textContent = '0 Wins / 0 Losses / 0 BE';
    document.getElementById('metricAvgRR').textContent = '1 : 0.00';
    document.getElementById('metricBestWorstRR').textContent = 'No calculations';
    document.getElementById('metricBestTrade').textContent = 'Best: $0.00';
    document.getElementById('metricWorstTrade').textContent = 'Worst: $0.00';
    document.getElementById('metricProfitFactor').textContent = '0.00';
    document.getElementById('metricMaxDrawdown').textContent = '$0.00';
    if (window.updateCharts) {
      window.updateCharts([]);
    }
    return;
  }

  // 1. Calculations
  let totalTrades = state.trades.length;
  let wins = 0;
  let losses = 0;
  let breakevens = 0;
  let totalPL = 0;
  let rrSum = 0;
  let rrCount = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  
  let bestTradePL = -Infinity;
  let worstTradePL = Infinity;

  state.trades.forEach(trade => {
    const pl = parseFloat(trade.profitLoss || 0);
    totalPL += pl;

    if (pl > 0) {
      grossProfit += pl;
    } else if (pl < 0) {
      grossLoss += Math.abs(pl);
    }

    const outcome = (trade.outcome || '').toLowerCase();
    if (outcome === 'win') wins++;
    else if (outcome === 'loss') losses++;
    else if (outcome === 'breakeven') breakevens++;

    const rr = parseFloat(trade.riskReward || 0);
    if (rr > 0) {
      rrSum += rr;
      rrCount++;
    }

    if (pl > bestTradePL) bestTradePL = pl;
    if (pl < worstTradePL) worstTradePL = pl;
  });

  const winRate = totalTrades > 0 ? ((wins / totalTrades) * 100) : 0;
  const avgRR = rrCount > 0 ? (rrSum / rrCount) : 0;

  // Calculate Profit Factor
  let profitFactor = 0;
  if (grossLoss > 0) {
    profitFactor = grossProfit / grossLoss;
  } else {
    profitFactor = grossProfit > 0 ? grossProfit : 1.0;
  }

  // Calculate Max Drawdown (Peak to Trough drop of cumulative curve over chronological order)
  const sortedTrades = [...state.trades].sort((a, b) => {
    const dateA = new Date(a.date).getTime() || a.timestamp || 0;
    const dateB = new Date(b.date).getTime() || b.timestamp || 0;
    return dateA - dateB;
  });
  
  let cumulativePL = 0;
  let peak = 0;
  let maxDrawdown = 0;
  
  sortedTrades.forEach(trade => {
    const pl = parseFloat(trade.profitLoss || 0);
    cumulativePL += pl;
    if (cumulativePL > peak) {
      peak = cumulativePL;
    }
    const currentDrawdown = peak - cumulativePL;
    if (currentDrawdown > maxDrawdown) {
      maxDrawdown = currentDrawdown;
    }
  });

  // 2. Update UI values
  document.getElementById('metricNetPL').textContent = `${totalPL >= 0 ? '+' : ''}$${totalPL.toFixed(2)}`;
  document.getElementById('metricNetPL').className = `text-xl md:text-2xl font-extrabold tracking-tight mt-1 block ${totalPL >= 0 ? 'text-emerald-400' : 'text-rose-500'}`;
  document.getElementById('metricNetPLPercent').textContent = `Total return logged in app`;
  
  document.getElementById('metricWinRate').textContent = `${winRate.toFixed(1)}%`;
  document.getElementById('metricTotalTrades').textContent = `${wins} Wins / ${losses} Losses / ${breakevens} BE`;
  
  document.getElementById('metricAvgRR').textContent = `1 : ${avgRR.toFixed(2)}`;
  document.getElementById('metricBestWorstRR').textContent = `Out of ${rrCount} valid calculations`;

  document.getElementById('metricBestTrade').textContent = `Best: +$${bestTradePL !== -Infinity ? bestTradePL.toFixed(2) : '0.00'}`;
  document.getElementById('metricWorstTrade').textContent = `Worst: -$${worstTradePL !== Infinity ? Math.abs(worstTradePL).toFixed(2) : '0.00'}`;

  // Update Profit Factor and Max Drawdown UI
  document.getElementById('metricProfitFactor').textContent = profitFactor.toFixed(2);
  document.getElementById('metricMaxDrawdown').textContent = `$${maxDrawdown.toFixed(2)}`;

  // 3. Render Chart.js Graph
  if (window.updateCharts) {
    window.updateCharts(state.trades);
  }
}

// ==========================================
// 3. JOURNAL HISTORY VIEW MANAGER
// ==========================================

function renderHistory() {
  const container = document.getElementById('tradeCardsGrid');
  if (!container) return;

  applyHistoryFilters();

  if (state.filteredTrades.length === 0) {
    container.innerHTML = `
      <div class="col-span-full py-12 text-center text-slate-500 font-medium space-y-3">
        <svg class="w-12 h-12 mx-auto text-slate-700" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24"><path d="M10 21h4m-2-3v3m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
        <p>No trades match your search filter criteria.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = state.filteredTrades.map(trade => {
    const isPending = trade.status === 'Open' || trade.outcome === 'Pending';
    const pl = parseFloat(trade.profitLoss || 0);
    
    const plClass = isPending ? 'text-brand-400 font-bold' : (pl > 0 ? 'text-emerald-400 font-bold' : (pl < 0 ? 'text-rose-500 font-bold' : 'text-slate-400'));
    const plDisplay = isPending ? 'Active' : `${pl >= 0 ? '+' : ''}$${pl.toFixed(2)}`;
    
    const typeClass = trade.type === 'BUY' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-rose-500/10 text-rose-400 border border-rose-500/20';
    
    // Thumbnail handling
    let thumbnailHtml = `
      <div class="w-16 h-16 bg-slate-900 border border-slate-800 rounded-lg flex items-center justify-center text-slate-700 flex-shrink-0">
        <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24"><path d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
      </div>
    `;
    if (trade.screenshot) {
      thumbnailHtml = `
        <div class="w-16 h-16 bg-slate-950 border border-slate-850 rounded-lg overflow-hidden flex-shrink-0 flex items-center justify-center cursor-zoom-in trade-thumbnail" data-screenshot="${trade.screenshot}">
          <img src="${trade.screenshot}" alt="Thumb" class="object-cover w-full h-full">
        </div>
      `;
    }

    const exitDisplay = isPending ? '—' : parseFloat(trade.exitPrice || 0).toFixed(2);
    const outcomeBadgeClass = isPending ? 'bg-brand-500/10 text-brand-400 border border-brand-500/20' :
      (trade.outcome === 'Win' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
       trade.outcome === 'Loss' ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20' : 'bg-slate-800 text-slate-400 border border-slate-700');
    const outcomeText = isPending ? 'Active' : trade.outcome;

    return `
      <div class="glass-card hover:border-brand-500/40 p-4 rounded-xl flex flex-col justify-between space-y-4 hover:shadow-lg hover:shadow-brand-500/[0.02] transition-all cursor-pointer trade-card" data-trade-id="${trade.id}">
        <!-- Top header info -->
        <div class="flex justify-between items-start">
          <div class="space-y-0.5">
            <span class="text-[10px] font-bold text-slate-500 uppercase tracking-wide">${trade.date}</span>
            <div class="flex items-center space-x-1.5">
              <h4 class="text-sm font-extrabold tracking-wide text-slate-200">${trade.symbol}</h4>
              <span class="text-[9px] font-bold px-1.5 py-0.5 rounded ${typeClass}">${trade.type}</span>
            </div>
          </div>
          <span class="px-2 py-0.5 bg-slate-900 border border-slate-800 rounded text-[10px] font-semibold text-slate-400 uppercase tracking-wider">${trade.market}</span>
        </div>

        <!-- Middle Body -->
        <div class="flex items-center space-x-3">
          ${thumbnailHtml}
          <div class="flex-grow grid grid-cols-2 gap-x-2 gap-y-1 text-xs">
            <div class="flex justify-between border-b border-slate-900 pb-0.5 pr-2">
              <span class="text-slate-500">Entry:</span>
              <span class="text-slate-300 font-medium">${parseFloat(trade.entryPrice).toFixed(2)}</span>
            </div>
            <div class="flex justify-between border-b border-slate-900 pb-0.5">
              <span class="text-slate-500">Exit:</span>
              <span class="text-slate-300 font-medium">${exitDisplay}</span>
            </div>
            <div class="flex justify-between pr-2">
              <span class="text-slate-500">Qty:</span>
              <span class="text-slate-300 font-medium">${trade.quantity}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">R:R:</span>
              <span class="text-brand-300 font-semibold">1:${parseFloat(trade.riskReward || 0).toFixed(1)}</span>
            </div>
          </div>
        </div>

        <!-- Footer Stats -->
        <div class="flex justify-between items-center pt-2.5 border-t border-slate-900/60 text-xs">
          <span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase ${outcomeBadgeClass}">${outcomeText}</span>
          <span class="${plClass}">${plDisplay}</span>
        </div>
      </div>
    `;
  }).join('');

  // Add event listeners programmatically to bypass CSP restrictions
  container.querySelectorAll('.trade-card').forEach(card => {
    card.addEventListener('click', () => {
      const id = card.getAttribute('data-trade-id');
      openTradeDetail(id);
    });
  });

  container.querySelectorAll('.trade-thumbnail').forEach(thumb => {
    thumb.addEventListener('click', (e) => {
      e.stopPropagation();
      const screenshot = thumb.getAttribute('data-screenshot');
      openLightbox(screenshot);
    });
  });
}

// Filter mechanism
function applyHistoryFilters() {
  const query = document.getElementById('filterSearch').value.toLowerCase();
  const market = document.getElementById('filterMarket').value;
  const type = document.getElementById('filterType').value;
  const outcome = document.getElementById('filterOutcome').value;
  const startDate = document.getElementById('filterStartDate').value;
  const endDate = document.getElementById('filterEndDate').value;

  state.filteredTrades = state.trades.filter(t => {
    // Search Query (Symbol or notes match)
    if (query) {
      const matchSymbol = (t.symbol || '').toLowerCase().includes(query);
      const matchNotes = (t.notes || '').toLowerCase().includes(query);
      if (!matchSymbol && !matchNotes) return false;
    }
    
    // Market Select
    if (market && t.market !== market) return false;
    
    // Type (BUY/SELL)
    if (type && t.type !== type) return false;
    
    // Outcome (Win/Loss/BE)
    if (outcome && t.outcome !== outcome) return false;

    // Date range checks
    if (startDate && t.date < startDate) return false;
    if (endDate && t.date > endDate) return false;

    return true;
  });
}

function resetHistoryFilters() {
  document.getElementById('filterSearch').value = '';
  document.getElementById('filterMarket').value = '';
  document.getElementById('filterType').value = '';
  document.getElementById('filterOutcome').value = '';
  setDefaultFilterDates();
  
  state.filteredTrades = [...state.trades];
  renderHistory();
  showToast("Filters reset!");
}

// ==========================================
// 4. SIDEBAR LOGIC (NEW / EDIT TRADES)
// ==========================================

function toggleSidebar(open = true) {
  const sidebar = document.getElementById('sidebarJournal');
  if (!sidebar) return;

  const launcher = document.getElementById('btnFloatingLauncher');

  if (open) {
    sidebar.classList.remove('translate-x-full');
    sidebar.classList.add('animate-slide-in');
    sidebar.classList.remove('animate-slide-out');
    if (launcher) launcher.classList.add('hidden');
    // Focus first element after animation opens
    setTimeout(() => document.getElementById('tradeDate').focus(), 150);
  } else {
    sidebar.classList.add('animate-slide-out');
    sidebar.classList.remove('animate-slide-in');
    if (launcher) launcher.classList.remove('hidden');
    setTimeout(() => sidebar.classList.add('translate-x-full'), 300);
    resetSidebarForm();
  }
}

// Reset sidebar variables
function resetSidebarForm() {
  state.editingTradeId = null;
  state.activeScreenshot = null;
  state.selectedFormPsychology = 'Neutral';
  state.selectedFormType = 'BUY';
  
  document.getElementById('formTradeId').value = '';
  document.getElementById('formTrade').reset();
  
  // Set date to today
  document.getElementById('tradeDate').value = new Date().toISOString().split('T')[0];
  
  // Style toggles
  setFormTradeType('BUY');
  setFormPsychology('Neutral');
  
  // Reset status to Closed
  document.getElementById('tradeStatus').value = 'Closed';
  updateStatusUI('Closed');

  // Preview elements
  document.getElementById('imagePreviewContainer').classList.add('hidden');
  document.getElementById('imgUploadPreview').src = '';

  // Clear checklist templates selection states
  const selectCat = document.getElementById('selectChecklistCategory');
  if (selectCat) selectCat.value = 'General';
  renderSidebarChecklist();
  renderSidebarMistakesList();
  
  // Reset titles
  document.getElementById('sidebarTitle').textContent = "Trading Assistant";

  // Reset tab selection to Info
  switchSidebarTab('Info');
  
  // Clear draft
  localStorage.removeItem('draft_trade_notes');
}

// Set up psychology select
function setFormPsychology(psy) {
  state.selectedFormPsychology = psy;
  document.getElementById('tradePsychology').value = psy;
  
  const buttons = document.querySelectorAll('.psy-btn');
  buttons.forEach(btn => {
    const bPsy = btn.getAttribute('data-psy');
    if (bPsy === psy) {
      btn.className = "psy-btn py-1.5 rounded-lg border border-brand-500 text-xs font-semibold bg-brand-500/20 text-brand-300 transition-colors";
    } else {
      btn.className = "psy-btn py-1.5 rounded-lg border border-slate-800 text-xs font-semibold hover:border-brand-500 bg-slate-900 text-slate-300 transition-colors";
    }
  });
}

// Update UI state based on Trade Status (Open/Closed)
function updateStatusUI(status) {
  const isClosed = status === 'Closed';
  const exitInput = document.getElementById('tradeExit');
  const plInput = document.getElementById('tradePL');
  const outcomeSelect = document.getElementById('tradeOutcome');
  const btnCalcPL = document.getElementById('btnAutoCalcPL');

  if (isClosed) {
    exitInput.disabled = false;
    exitInput.required = true;
    exitInput.classList.remove('opacity-40');
    plInput.disabled = false;
    plInput.required = true;
    plInput.classList.remove('opacity-40');
    outcomeSelect.disabled = false;
    outcomeSelect.classList.remove('opacity-40');
    if (outcomeSelect.value === 'Pending') {
      outcomeSelect.value = 'Win';
    }
    if (btnCalcPL) btnCalcPL.classList.remove('pointer-events-none', 'opacity-30');
  } else {
    exitInput.disabled = true;
    exitInput.required = false;
    exitInput.value = '';
    exitInput.classList.add('opacity-40');
    plInput.disabled = true;
    plInput.required = false;
    plInput.value = '';
    plInput.classList.add('opacity-40');
    outcomeSelect.value = 'Pending';
    outcomeSelect.disabled = true;
    outcomeSelect.classList.add('opacity-40');
    if (btnCalcPL) btnCalcPL.classList.add('pointer-events-none', 'opacity-30');
  }
}

// Switch Sidebar type Buy/Sell
function setFormTradeType(type) {
  state.selectedFormType = type;
  document.getElementById('tradeType').value = type;

  const btnBuy = document.getElementById('btnTypeBuy');
  const btnSell = document.getElementById('btnTypeSell');

  if (type === 'BUY') {
    btnBuy.className = "py-1.5 rounded-lg text-sm font-semibold text-white bg-emerald-500 transition-all";
    btnSell.className = "py-1.5 rounded-lg text-sm font-semibold text-slate-400 transition-all";
  } else {
    btnBuy.className = "py-1.5 rounded-lg text-sm font-semibold text-slate-400 transition-all";
    btnSell.className = "py-1.5 rounded-lg text-sm font-semibold text-white bg-rose-500 transition-all";
  }

  // Trigger silent calculation update
  autoCalculateMetricsSilently();
}

// Sidebar interior tabs switcher
function switchSidebarTab(tabName) {
  const btnInfo = document.getElementById('btnSideTabInfo');
  const btnRules = document.getElementById('btnSideTabRules');
  const btnNotes = document.getElementById('btnSideTabNotes');

  const contentInfo = document.getElementById('sideContentInfo');
  const contentRules = document.getElementById('sideContentRules');
  const contentNotes = document.getElementById('sideContentNotes');

  // Button classes toggle
  [btnInfo, btnRules, btnNotes].forEach(btn => {
    btn.className = "px-2.5 py-1 rounded text-slate-400 font-semibold transition-all";
  });

  const activeBtn = tabName === 'Info' ? btnInfo : (tabName === 'Rules' ? btnRules : btnNotes);
  activeBtn.className = "px-2.5 py-1 rounded bg-brand-500/20 text-brand-300 font-semibold transition-all";

  // Content show/hide
  contentInfo.classList.toggle('hidden', tabName !== 'Info');
  contentRules.classList.toggle('hidden', tabName !== 'Rules');
  contentNotes.classList.toggle('hidden', tabName !== 'Notes');
}

// Render checklists inside sidebar
function renderSidebarChecklist(selectedStates = {}) {
  const container = document.getElementById('sidebarChecklistContainer');
  if (!container) return;

  const currentCategory = document.getElementById('selectChecklistCategory')?.value || 'General';
  const items = state.checklistTemplates[currentCategory] || [];

  if (items.length === 0) {
    container.innerHTML = `<div class="text-[10px] text-slate-500 italic p-2 text-center">No requirements in this checklist.</div>`;
    return;
  }

  // Parse and group by category if prefix [CATEGORY] exists
  let html = '';
  let currentGroup = null;

  items.forEach((item) => {
    let category = null;
    let displayText = item;

    if (item.startsWith('[')) {
      const closingBracketIndex = item.indexOf(']');
      if (closingBracketIndex !== -1) {
        category = item.substring(1, closingBracketIndex).toUpperCase();
        displayText = item.substring(closingBracketIndex + 1).trim();
      }
    }

    if (category) {
      if (currentGroup !== category) {
        currentGroup = category;
        html += `<div class="text-[9px] font-bold text-slate-500 uppercase tracking-wider mt-3 mb-1.5 first:mt-0">${category}</div>`;
      }
    }

    const isChecked = selectedStates[item] || false;
    html += `
      <label class="flex items-start space-x-3 bg-slate-900/40 hover:bg-slate-900 border border-slate-900/60 rounded-xl p-3 cursor-pointer transition-colors mb-2 last:mb-0">
        <input type="checkbox" data-item="${item}" ${isChecked ? 'checked' : ''} class="mt-0.5 rounded border-slate-800 text-brand-500 focus:ring-brand-500/30 bg-slate-950">
        <span class="text-xs text-slate-300 font-medium">${displayText}</span>
      </label>
    `;
  });

  container.innerHTML = html;
}

// Render checklist editor values
function renderChecklistTemplateEditor() {
  const editor = document.getElementById('checklistTemplateEditorItems');
  if (!editor) return;

  const currentCategory = document.getElementById('selectChecklistCategory')?.value || 'General';
  const items = state.checklistTemplates[currentCategory] || [];

  editor.innerHTML = items.map((item, idx) => {
    let category = null;
    let displayText = item;

    if (item.startsWith('[')) {
      const closingBracketIndex = item.indexOf(']');
      if (closingBracketIndex !== -1) {
        category = item.substring(1, closingBracketIndex);
        displayText = item.substring(closingBracketIndex + 1).trim();
      }
    }

    const badgeHtml = category ? `<span class="px-1.5 py-0.5 bg-brand-500/10 text-brand-400 text-[9px] rounded font-bold uppercase mr-1.5">${category}</span>` : '';

    return `
      <div class="flex items-center justify-between bg-slate-950 p-2 rounded-lg text-[10px] border border-slate-900 mb-1">
        <div class="flex items-center truncate max-w-[220px]">
          ${badgeHtml}
          <span class="text-slate-350 truncate">${displayText}</span>
        </div>
        <button type="button" class="text-rose-500 hover:text-rose-400 remove-checklist-item-btn" data-idx="${idx}">
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
        </button>
      </div>
    `;
  }).join('');

  editor.querySelectorAll('.remove-checklist-item-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      removeChecklistTemplateItem(parseInt(btn.getAttribute('data-idx')));
    });
  });
}

// Add/Remove checklist templates
async function removeChecklistTemplateItem(idx) {
  const currentCategory = document.getElementById('selectChecklistCategory')?.value || 'General';
  const items = state.checklistTemplates[currentCategory] || [];

  items.splice(idx, 1);
  await window.tradingDB.saveSetting('checklist_templates', state.checklistTemplates);
  renderChecklistTemplateEditor();
  renderSidebarChecklist();
  showToast("Checklist option removed!");
}

async function addChecklistTemplateItem() {
  const input = document.getElementById('inputNewTemplateItem');
  const text = input.value.trim();
  if (!text) return;

  const currentCategory = document.getElementById('selectChecklistCategory')?.value || 'General';
  if (!state.checklistTemplates[currentCategory]) {
    state.checklistTemplates[currentCategory] = [];
  }

  if (state.checklistTemplates[currentCategory].includes(text)) {
    showToast("This item already exists", "error");
    return;
  }

  state.checklistTemplates[currentCategory].push(text);
  await window.tradingDB.saveSetting('checklist_templates', state.checklistTemplates);
  
  input.value = '';
  renderChecklistTemplateEditor();
  renderSidebarChecklist();
  showToast("Checklist requirement added!");
}

// Render Mistakes Selector
function renderSidebarMistakesList(selectedMistakes = []) {
  const container = document.getElementById('tradeMistakesSelectorContainer');
  if (!container) return;

  container.innerHTML = state.customMistakes.map(mistake => {
    const isChecked = selectedMistakes.includes(mistake);
    return `
      <label class="inline-flex items-center space-x-1.5 px-2.5 py-1 bg-slate-900 border border-slate-800 rounded-lg cursor-pointer hover:border-brand-500/50 transition-colors">
        <input type="checkbox" value="${mistake}" ${isChecked ? 'checked' : ''} class="rounded border-slate-700 text-brand-500 focus:ring-brand-500 bg-slate-950 w-3 h-3">
        <span class="text-[10px] text-slate-300 font-medium">${mistake}</span>
      </label>
    `;
  }).join('');
}

// Auto-save draft triggers
function restoreNotesDraft() {
  const draftNotes = localStorage.getItem('draft_trade_notes');
  if (draftNotes) {
    document.getElementById('tradeNotes').value = draftNotes;
    const badge = document.getElementById('labelDraftStatus');
    if (badge) badge.textContent = "Restored saved draft";
  }
}

// ==========================================
// 5. MATH CALCULATORS (R:R & P&L)
// ==========================================

function autoCalculateRR() {
  const entry = parseFloat(document.getElementById('tradeEntry').value);
  const target = parseFloat(document.getElementById('tradeTarget').value);
  const sl = parseFloat(document.getElementById('tradeSL').value);
  
  if (isNaN(entry) || isNaN(target) || isNaN(sl)) {
    showToast("Fill entry, target, and stop loss to compute R:R", "info");
    return;
  }

  let rr = 0;
  if (state.selectedFormType === 'BUY') {
    if (entry <= sl) {
      showToast("Buy Stop Loss must be less than Entry price", "error");
      return;
    }
    rr = (target - entry) / (entry - sl);
  } else {
    // SELL setup
    if (entry >= sl) {
      showToast("Sell Stop Loss must be greater than Entry price", "error");
      return;
    }
    rr = (entry - target) / (sl - entry);
  }

  if (rr < 0) {
    showToast("Calculated R:R is negative. Recheck prices.", "error");
    return;
  }

  document.getElementById('tradeRR').value = rr.toFixed(2);
  showToast(`Auto calculated R:R: 1 : ${rr.toFixed(2)}`);
}

function autoCalculatePL() {
  const entry = parseFloat(document.getElementById('tradeEntry').value);
  const exit = parseFloat(document.getElementById('tradeExit').value);
  const qty = parseFloat(document.getElementById('tradeQty').value);
  const outcome = document.getElementById('tradeOutcome').value;

  if (outcome === 'Breakeven') {
    document.getElementById('tradePL').value = '0.00';
    showToast("P&L set to $0.00 (Breakeven)");
    return;
  }

  if (isNaN(entry) || isNaN(exit) || isNaN(qty)) {
    showToast("Fill Entry, Exit, and Quantity to calculate P&L", "info");
    return;
  }

  let pl = 0;
  if (state.selectedFormType === 'BUY') {
    pl = (exit - entry) * qty;
  } else {
    pl = (entry - exit) * qty;
  }

  document.getElementById('tradePL').value = pl.toFixed(2);
  
  // Set outcome advice
  if (pl > 0) {
    document.getElementById('tradeOutcome').value = 'Win';
  } else if (pl < 0) {
    document.getElementById('tradeOutcome').value = 'Loss';
  }

  showToast(`Auto calculated P&L: $${pl.toFixed(2)}`);
}

// Auto Calculate Metrics Silently on typing
function autoCalculateMetricsSilently() {
  const entry = parseFloat(document.getElementById('tradeEntry').value);
  const exit = parseFloat(document.getElementById('tradeExit').value);
  const qty = parseFloat(document.getElementById('tradeQty').value);
  const target = parseFloat(document.getElementById('tradeTarget').value);
  const sl = parseFloat(document.getElementById('tradeSL').value);
  const outcomeSelect = document.getElementById('tradeOutcome');
  const status = document.getElementById('tradeStatus').value;

  // Auto calculate R:R
  if (!isNaN(entry) && !isNaN(target) && !isNaN(sl)) {
    let rr = 0;
    if (state.selectedFormType === 'BUY') {
      if (entry > sl) {
        rr = (target - entry) / (entry - sl);
      }
    } else {
      if (entry < sl) {
        rr = (entry - target) / (sl - entry);
      }
    }
    if (rr >= 0) {
      document.getElementById('tradeRR').value = rr.toFixed(2);
    }
  }

  // Auto calculate P&L & Outcome
  if (status === 'Closed') {
    if (outcomeSelect.value === 'Breakeven') {
      document.getElementById('tradePL').value = '0.00';
    } else if (!isNaN(entry) && !isNaN(exit) && !isNaN(qty)) {
      let pl = 0;
      if (state.selectedFormType === 'BUY') {
        pl = (exit - entry) * qty;
      } else {
        pl = (entry - exit) * qty;
      }
      document.getElementById('tradePL').value = pl.toFixed(2);
      
      if (pl > 0) {
        outcomeSelect.value = 'Win';
      } else if (pl < 0) {
        outcomeSelect.value = 'Loss';
      }
    }
  }
}


// ==========================================
// 6. SCREENSHOT IMAGE UTILITIES
// ==========================================

function handleImageSelect(file) {
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    showToast("Only image uploads are supported", "error");
    return;
  }

  // Compress / scale image to keep IndexedDB small
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      // Setup canvas for downscaling (max dimensions e.g. 1024x768)
      const canvas = document.createElement('canvas');
      const MAX_WIDTH = 1000;
      const MAX_HEIGHT = 700;
      let width = img.width;
      let height = img.height;

      if (width > height) {
        if (width > MAX_WIDTH) {
          height *= MAX_WIDTH / width;
          width = MAX_WIDTH;
        }
      } else {
        if (height > MAX_HEIGHT) {
          width *= MAX_HEIGHT / height;
          height = MAX_HEIGHT;
        }
      }

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);

      // Convert to compressed jpeg string
      const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.75);
      
      state.activeScreenshot = compressedDataUrl;
      
      // Update preview
      document.getElementById('imgUploadPreview').src = compressedDataUrl;
      document.getElementById('imagePreviewContainer').classList.remove('hidden');
      
      showToast("Screenshot attached!");
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

// Clear preview image
function clearImagePreview() {
  state.activeScreenshot = null;
  document.getElementById('imgUploadPreview').src = '';
  document.getElementById('imagePreviewContainer').classList.add('hidden');
  document.getElementById('inputScreenshot').value = '';
  document.getElementById('inputCameraCapture').value = '';
}

// Clipboard Paste triggers
function setupClipboardPaste() {
  document.addEventListener('paste', (e) => {
    // Only capture if sidebar is active and we aren't focused on notes input
    const sidebar = document.getElementById('sidebarJournal');
    if (sidebar.classList.contains('translate-x-full')) return;
    if (document.activeElement === document.getElementById('tradeNotes') || 
        document.activeElement === document.getElementById('textareaReviewNotes')) return;

    const items = (e.clipboardData || e.originalEvent.clipboardData).items;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        const file = items[i].getAsFile();
        handleImageSelect(file);
        break;
      }
    }
  });
}

// ==========================================
// 7. SAVE / DELETE / EDIT OPERATIONS
// ==========================================

async function saveTradeLog() {
  // Validate basic values
  const date = document.getElementById('tradeDate').value;
  const market = document.getElementById('tradeMarket').value;
  const symbol = document.getElementById('tradeSymbol').value.toUpperCase().trim();
  const entry = parseFloat(document.getElementById('tradeEntry').value);
  const exitVal = document.getElementById('tradeExit').value;
  const exit = parseFloat(exitVal);
  const sl = parseFloat(document.getElementById('tradeSL').value);
  const target = parseFloat(document.getElementById('tradeTarget').value);
  const qty = parseFloat(document.getElementById('tradeQty').value);
  const status = document.getElementById('tradeStatus').value;
  const outcome = document.getElementById('tradeOutcome').value;
  const plVal = document.getElementById('tradePL').value;
  const pl = parseFloat(plVal);
  const notes = document.getElementById('tradeNotes').value.trim();

  const isClosed = status === 'Closed';

  if (!date || !market || !symbol || isNaN(entry) || isNaN(sl) || isNaN(target) || isNaN(qty)) {
    showToast("Please fill all required trade metrics", "error");
    return;
  }

  if (isClosed && (isNaN(exit) || isNaN(pl))) {
    showToast("Please fill Exit Price and P&L for completed trades", "error");
    return;
  }

  const isEditing = !!state.editingTradeId;

  // Fetch checklist state
  const checklist = [];
  const checkboxes = document.querySelectorAll('#sidebarChecklistContainer input[type="checkbox"]');
  let uncheckedCount = 0;
  checkboxes.forEach(cb => {
    checklist.push({
      item: cb.getAttribute('data-item'),
      checked: cb.checked
    });
    if (!cb.checked) {
      uncheckedCount++;
    }
  });

  if (!isEditing && checklist.length > 0 && uncheckedCount > 0) {
    showToast(`You must check all pre-trade checklist rules (${uncheckedCount} remaining) before saving!`, "error");
    return;
  }

  // Fetch mistakes state
  const mistakes = [];
  const mistakeCBs = document.querySelectorAll('#tradeMistakesSelectorContainer input[type="checkbox"]');
  mistakeCBs.forEach(cb => {
    if (cb.checked) mistakes.push(cb.value);
  });

  // Generate ID if missing (new trade)
  const id = isEditing ? state.editingTradeId : 'trade_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
  
  const tradeObject = {
    id,
    date,
    timestamp: isEditing ? (state.trades.find(t => t.id === id)?.timestamp || Date.now()) : Date.now(),
    market,
    symbol,
    type: state.selectedFormType,
    status,
    entryPrice: entry,
    exitPrice: isClosed ? exit : null,
    stopLoss: sl,
    target,
    quantity: qty,
    riskReward: parseFloat(document.getElementById('tradeRR').value) || 0,
    outcome: isClosed ? outcome : 'Pending',
    profitLoss: isClosed ? pl : 0,
    checklist,
    screenshot: state.activeScreenshot,
    notes,
    psychology: state.selectedFormPsychology,
    mistakes
  };

  try {
    await window.tradingDB.saveTrade(tradeObject);
    
    // Refresh Cache list
    state.trades = await window.tradingDB.getAllTrades();
    state.filteredTrades = [...state.trades];

    // Broadcast sync
    syncChannel.postMessage('sync_db');

    // Close and reload UI
    toggleSidebar(false);
    renderDashboard();
    renderHistory();
    
    // Clear draft
    localStorage.removeItem('draft_trade_notes');

    showToast(isEditing ? "Trade log updated!" : "Trade successfully logged to journal!");
  } catch (err) {
    console.error("Save error:", err);
    showToast("Error saving trade logs.", "error");
  }
}

// Edit Trade
async function editTradeLog(id) {
  const trade = state.trades.find(t => t.id === id);
  if (!trade) return;

  // Open sidebar
  toggleSidebar(true);
  
  // Set ID and headers
  state.editingTradeId = id;
  document.getElementById('formTradeId').value = id;
  document.getElementById('sidebarTitle').textContent = `Edit Trade: ${trade.symbol}`;

  // Populate basics
  document.getElementById('tradeDate').value = trade.date;
  document.getElementById('tradeMarket').value = trade.market;
  document.getElementById('tradeSymbol').value = trade.symbol;
  setFormTradeType(trade.type);
  
  // Populate status & outcomes
  const statusVal = trade.status || (trade.outcome === 'Pending' ? 'Open' : 'Closed');
  document.getElementById('tradeStatus').value = statusVal;
  updateStatusUI(statusVal);

  document.getElementById('tradeEntry').value = trade.entryPrice;
  document.getElementById('tradeExit').value = trade.exitPrice || '';
  document.getElementById('tradeSL').value = trade.stopLoss;
  document.getElementById('tradeTarget').value = trade.target;
  document.getElementById('tradeQty').value = trade.quantity;
  document.getElementById('tradeRR').value = trade.riskReward;
  document.getElementById('tradeOutcome').value = trade.outcome || 'Pending';
  document.getElementById('tradePL').value = trade.profitLoss || '';
  document.getElementById('tradeNotes').value = trade.notes || '';

  // Setup Psychology
  setFormPsychology(trade.psychology || 'Neutral');

  // Setup Checklist states
  const checklistStates = {};
  if (trade.checklist) {
    trade.checklist.forEach(c => {
      checklistStates[c.item] = c.checked;
    });
  }

  // Auto-detect checklist category
  let bestCategory = 'General';
  let maxMatches = -1;
  if (trade.checklist && trade.checklist.length > 0) {
    Object.keys(state.checklistTemplates).forEach(cat => {
      let matches = 0;
      trade.checklist.forEach(c => {
        if (state.checklistTemplates[cat].includes(c.item)) {
          matches++;
        }
      });
      if (matches > maxMatches) {
        maxMatches = matches;
        bestCategory = cat;
      }
    });
  }
  const selectCat = document.getElementById('selectChecklistCategory');
  if (selectCat) {
    selectCat.value = bestCategory;
  }

  renderSidebarChecklist(checklistStates);

  // Setup Mistakes states
  renderSidebarMistakesList(trade.mistakes || []);

  // Screenshot Preview
  if (trade.screenshot) {
    state.activeScreenshot = trade.screenshot;
    document.getElementById('imgUploadPreview').src = trade.screenshot;
    document.getElementById('imagePreviewContainer').classList.remove('hidden');
  } else {
    clearImagePreview();
  }

  // Close details modal
  closeTradeDetail();
}

// Duplicate Trade
async function duplicateTradeLog(id) {
  const original = state.trades.find(t => t.id === id);
  if (!original) return;

  const duplicate = {
    ...original,
    id: 'trade_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
    timestamp: Date.now(),
    date: new Date().toISOString().split('T')[0] // Set to today
  };

  try {
    await window.tradingDB.saveTrade(duplicate);
    state.trades = await window.tradingDB.getAllTrades();
    state.filteredTrades = [...state.trades];

    // Broadcast sync
    syncChannel.postMessage('sync_db');
    
    closeTradeDetail();
    renderDashboard();
    renderHistory();
    
    showToast("Trade log duplicated for today!");
  } catch (err) {
    showToast("Could not duplicate trade.", "error");
  }
}

// Delete Trade
async function deleteTradeLog(id) {
  if (!confirm("Are you sure you want to delete this trade from your journal?")) return;

  try {
    await window.tradingDB.deleteTrade(id);
    state.trades = await window.tradingDB.getAllTrades();
    state.filteredTrades = [...state.trades];

    // Broadcast sync
    syncChannel.postMessage('sync_db');
    
    closeTradeDetail();
    renderDashboard();
    renderHistory();
    
    showToast("Trade log deleted.");
  } catch (err) {
    showToast("Could not delete trade.", "error");
  }
}

// ==========================================
// 8. TRADE DETAIL MODAL VIEWER
// ==========================================

function openTradeDetail(id) {
  const trade = state.trades.find(t => t.id === id);
  if (!trade) return;

  // Header Details
  document.getElementById('detailDate').textContent = `Logged: ${trade.date}`;
  document.getElementById('detailMarketBadge').textContent = trade.market;
  document.getElementById('detailSymbol').textContent = trade.symbol;
  
  // Set Buy/Sell classes
  const typeBadge = document.getElementById('detailTypeBadge');
  typeBadge.textContent = trade.type;
  if (trade.type === 'BUY') {
    typeBadge.className = "px-2 py-0.5 rounded text-[11px] font-bold text-white bg-emerald-500 uppercase";
  } else {
    typeBadge.className = "px-2 py-0.5 rounded text-[11px] font-bold text-white bg-rose-500 uppercase";
  }

  // Metric fields
  const isPending = trade.status === 'Open' || trade.outcome === 'Pending';
  const exitPriceText = isPending ? 'Active' : `$${parseFloat(trade.exitPrice || 0).toFixed(2)}`;
  document.getElementById('detailPrices').textContent = `Entry: $${parseFloat(trade.entryPrice).toFixed(2)} | Exit: ${exitPriceText}`;
  document.getElementById('detailSLTarget').textContent = `SL: $${parseFloat(trade.stopLoss).toFixed(2)} | Target: $${parseFloat(trade.target).toFixed(2)}`;
  document.getElementById('detailQtyRR').textContent = `Qty: ${trade.quantity} | R:R: 1 : ${parseFloat(trade.riskReward).toFixed(2)}`;
  
  // P&L outcome colors
  const plVal = parseFloat(trade.profitLoss || 0);
  const detailPL = document.getElementById('detailPL');
  if (isPending) {
    detailPL.textContent = `Open Position (Pending)`;
    detailPL.className = `text-sm font-extrabold mt-1 block text-brand-400 animate-pulse`;
  } else {
    detailPL.textContent = `${plVal >= 0 ? '+' : ''}$${plVal.toFixed(2)} (${trade.outcome})`;
    detailPL.className = `text-sm font-extrabold mt-1 block ${plVal > 0 ? 'text-emerald-400' : (plVal < 0 ? 'text-rose-500' : 'text-slate-400')}`;
  }

  // Image Gallery preview
  const img = document.getElementById('detailScreenshot');
  const placeholder = document.getElementById('detailScreenshotPlaceholder');
  if (trade.screenshot) {
    img.src = trade.screenshot;
    img.classList.remove('hidden');
    placeholder.classList.add('hidden');
    
    // Zoom click handler
    img.onclick = () => openLightbox(trade.screenshot);
  } else {
    img.src = '';
    img.classList.add('hidden');
    placeholder.classList.remove('hidden');
  }

  // Psychology Mindset
  document.getElementById('detailPsychologyBadge').textContent = `Mindset: ${trade.psychology || 'Neutral'}`;

  // Mistakes List
  const mistakesContainer = document.getElementById('detailMistakesBadgesContainer');
  mistakesContainer.innerHTML = '';
  if (trade.mistakes && trade.mistakes.length > 0) {
    trade.mistakes.forEach(mistake => {
      const tag = document.createElement('span');
      tag.className = "px-2.5 py-1 bg-rose-500/10 border border-rose-500/20 text-rose-400 text-[10px] font-bold rounded-lg";
      tag.textContent = mistake;
      mistakesContainer.appendChild(tag);
    });
  } else {
    const tag = document.createElement('span');
    tag.className = "px-2.5 py-1 bg-slate-900 border border-slate-800 text-slate-500 text-[10px] font-medium rounded-lg";
    tag.textContent = "No mistakes tagged";
    mistakesContainer.appendChild(tag);
  }

  // Notes
  const notesText = trade.notes ? trade.notes : "No trading reflections written.";
  document.getElementById('detailNotes').textContent = notesText;

  // Rules Checklist Checked off list
  const checklistContainer = document.getElementById('detailChecklistContainer');
  checklistContainer.innerHTML = '';
  if (trade.checklist && trade.checklist.length > 0) {
    trade.checklist.forEach(c => {
      checklistContainer.innerHTML += `
        <div class="flex items-center space-x-2">
          <span class="w-3.5 h-3.5 rounded-full flex items-center justify-center flex-shrink-0 ${c.checked ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-900 text-slate-600'}">
            ${c.checked ? '✓' : '×'}
          </span>
          <span class="truncate ${c.checked ? 'text-slate-300' : 'text-slate-500 line-through'}">${c.item}</span>
        </div>
      `;
    });
  } else {
    checklistContainer.innerHTML = `<span class="col-span-2 text-slate-500 italic">No checklist elements checked</span>`;
  }

  // Setup Actions
  document.getElementById('btnDetailEdit').onclick = () => editTradeLog(trade.id);
  document.getElementById('btnDetailDuplicate').onclick = () => duplicateTradeLog(trade.id);
  document.getElementById('btnDetailDelete').onclick = () => deleteTradeLog(trade.id);

  // Show Modal
  const modal = document.getElementById('modalDetail');
  const card = document.getElementById('detailModalCard');
  modal.classList.remove('hidden');
  setTimeout(() => card.style.transform = 'scale(1)', 50);
}

function closeTradeDetail() {
  const modal = document.getElementById('modalDetail');
  const card = document.getElementById('detailModalCard');
  card.style.transform = 'scale(0.95)';
  setTimeout(() => modal.classList.add('hidden'), 150);
}

// Lightbox modal for full size images
function openLightbox(src) {
  const lightbox = document.getElementById('modalLightbox');
  const img = document.getElementById('lightboxImage');
  img.src = src;
  lightbox.classList.remove('hidden');
}

function closeLightbox() {
  document.getElementById('modalLightbox').classList.add('hidden');
  document.getElementById('lightboxImage').src = '';
}

// ==========================================
// 9. DAILY CHECKLISTS & REVIEW SYSTEM
// ==========================================

// Render Daily checklist items
async function renderDailyChecklist() {
  const container = document.getElementById('dailyChecklistContainer');
  if (!container) return;

  const todayStr = new Date().toISOString().split('T')[0];
  document.getElementById('dailyChecklistDateLabel').textContent = `Rules Logged for: ${todayStr}`;

  // Default checklist for first run
  const defaultDaily = [
    "Pre-market analysis completed",
    "Checked support/resistance levels",
    "Risk per trade cap is at 1%",
    "No pre-open trades placed",
    "Trading zone designated & distraction-free"
  ];

  const dailyItems = await window.tradingDB.getSetting(`daily_items_template`, defaultDaily);
  const checklistState = await window.tradingDB.getSetting(`daily_state_${todayStr}`, {});

  container.innerHTML = dailyItems.map((item, idx) => {
    const isChecked = checklistState[item] || false;
    return `
      <label class="flex items-start space-x-3 bg-slate-900/35 hover:bg-slate-900/60 p-2.5 rounded-xl border border-slate-900/60 cursor-pointer transition-colors">
        <input type="checkbox" data-daily-item="${item}" ${isChecked ? 'checked' : ''} onchange="saveDailyChecklistState()" class="mt-0.5 rounded border-slate-800 text-brand-500 focus:ring-brand-500 bg-slate-950">
        <span class="text-xs ${isChecked ? 'text-slate-500 line-through' : 'text-slate-300 font-medium'}">${item}</span>
      </label>
    `;
  }).join('');

  // Attach delete buttons if the user wants to configure items?
  // We keep daily items simple, but users can add tags.
}

async function saveDailyChecklistState() {
  const todayStr = new Date().toISOString().split('T')[0];
  const checklistState = {};

  const checkBoxes = document.querySelectorAll('#dailyChecklistContainer input[type="checkbox"]');
  checkBoxes.forEach(cb => {
    const item = cb.getAttribute('data-daily-item');
    checklistState[item] = cb.checked;
  });

  await window.tradingDB.saveSetting(`daily_state_${todayStr}`, checklistState);
  renderDailyChecklist(); // Re-render for strikeout style updates
  showToast("Daily checklist updated!");
}

async function addDailyChecklistRule() {
  const input = document.getElementById('inputNewDailyRule');
  const text = input.value.trim();
  if (!text) return;

  const todayStr = new Date().toISOString().split('T')[0];
  
  // Default fallback load
  const defaultDaily = [
    "Pre-market analysis completed",
    "Checked support/resistance levels",
    "Risk per trade cap is at 1%",
    "No pre-open trades placed",
    "Trading zone designated & distraction-free"
  ];
  const dailyItems = await window.tradingDB.getSetting(`daily_items_template`, defaultDaily);
  
  if (dailyItems.includes(text)) {
    showToast("Rule already exists", "error");
    return;
  }

  dailyItems.push(text);
  await window.tradingDB.saveSetting(`daily_items_template`, dailyItems);
  
  input.value = '';
  await renderDailyChecklist();
  showToast("Added new daily checklist item!");
}

async function resetDailyChecklist() {
  const todayStr = new Date().toISOString().split('T')[0];
  await window.tradingDB.saveSetting(`daily_state_${todayStr}`, {});
  renderDailyChecklist();
  showToast("Daily checklist reset!");
}

// ------------------------------------------
// Period Review Journals (Weekly/Monthly)
// ------------------------------------------

// Setup calendar range picker and statistics auto-compiling
async function updateReviewPeriodStats() {
  const type = document.getElementById('reviewTypeSelector').value;
  const weekPicker = document.getElementById('reviewWeekPicker');
  const monthPicker = document.getElementById('reviewMonthPicker');
  
  weekPicker.classList.toggle('hidden', type !== 'weekly');
  monthPicker.classList.toggle('hidden', type !== 'monthly');

  // Assign today's week/month values if empty
  const today = new Date();
  if (type === 'weekly' && !weekPicker.value) {
    // Generate ISO Week string YYYY-Www
    const year = today.getFullYear();
    const wNum = getWeekNumber(today);
    const padW = String(wNum).padStart(2, '0');
    weekPicker.value = `${year}-W${padW}`;
  } else if (type === 'monthly' && !monthPicker.value) {
    const year = today.getFullYear();
    const padM = String(today.getMonth() + 1).padStart(2, '0');
    monthPicker.value = `${year}-${padM}`;
  }

  const periodId = type === 'weekly' ? weekPicker.value : monthPicker.value;
  if (!periodId) return;

  // Calculate statistics for that period
  let periodTrades = [];
  if (type === 'weekly') {
    const parts = periodId.split('-W');
    const year = parseInt(parts[0]);
    const week = parseInt(parts[1]);
    periodTrades = state.trades.filter(t => {
      const tDate = new Date(t.date);
      return tDate.getFullYear() === year && getWeekNumber(tDate) === week;
    });
  } else {
    // monthly
    periodTrades = state.trades.filter(t => t.date.substring(0, 7) === periodId);
  }

  // Compile statistics
  const count = periodTrades.length;
  let wins = 0;
  let netPL = 0;
  periodTrades.forEach(t => {
    netPL += parseFloat(t.profitLoss || 0);
    if ((t.outcome || '').toLowerCase() === 'win') wins++;
  });
  const winRate = count > 0 ? ((wins / count) * 100) : 0;

  // Update Stats UI
  document.getElementById('reviewStatTradesCount').textContent = count;
  document.getElementById('reviewStatWinRate').textContent = `${winRate.toFixed(0)}%`;
  
  const netText = document.getElementById('reviewStatNetPL');
  netText.textContent = `${netPL >= 0 ? '+' : ''}$${netPL.toFixed(2)}`;
  netText.className = `text-base font-bold ${netPL >= 0 ? 'text-emerald-400' : 'text-rose-500'}`;

  // Fetch Saved Review Notes
  const reviewDBKey = `${type}_review_${periodId}`;
  const savedReview = await window.tradingDB.getReview(reviewDBKey);
  document.getElementById('textareaReviewNotes').value = savedReview ? savedReview.notes : '';
}

async function saveReviewJournal() {
  const type = document.getElementById('reviewTypeSelector').value;
  const periodId = type === 'weekly' ? document.getElementById('reviewWeekPicker').value : document.getElementById('reviewMonthPicker').value;
  
  if (!periodId) {
    showToast("Please choose a review period first.", "error");
    return;
  }

  const notes = document.getElementById('textareaReviewNotes').value.trim();
  const reviewDBKey = `${type}_review_${periodId}`;

  const reviewObject = {
    id: reviewDBKey,
    type,
    period: periodId,
    notes,
    timestamp: Date.now()
  };

  try {
    await window.tradingDB.saveReview(reviewObject);
    showToast(`${type.toUpperCase()} Review Journal saved successfully!`);
  } catch (err) {
    showToast("Failed to save review journal", "error");
  }
}

// Helper: Get ISO Week number
function getWeekNumber(d) {
  d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  var startOfYear = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  var weekNo = Math.ceil(( ( (d - startOfYear) / 86400000) + 1)/7);
  return weekNo;
}

// ------------------------------------------
// Mistakes Manager Tab
// ------------------------------------------

function renderMistakesManager() {
  const container = document.getElementById('mistakeTagsContainer');
  if (!container) return;

  container.innerHTML = state.customMistakes.map((tag, idx) => {
    return `
      <span class="inline-flex items-center space-x-1 px-3 py-1 bg-slate-900 border border-slate-800 text-xs text-slate-300 rounded-lg">
        <span>${tag}</span>
        <button class="text-rose-500 hover:text-rose-400 font-bold ml-1 text-sm remove-mistake-btn" data-idx="${idx}">&times;</button>
      </span>
    `;
  }).join('');

  container.querySelectorAll('.remove-mistake-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      removeMistakeTag(parseInt(btn.getAttribute('data-idx')));
    });
  });
}

async function addMistakeTag() {
  const input = document.getElementById('inputNewMistake');
  const text = input.value.trim();
  if (!text) return;

  if (state.customMistakes.includes(text)) {
    showToast("Tag already exists", "error");
    return;
  }

  state.customMistakes.push(text);
  await window.tradingDB.saveSetting('mistakes_list', state.customMistakes);
  
  input.value = '';
  renderMistakesManager();
  renderSidebarMistakesList();
  showToast("Mistake category tag added!");
}

async function removeMistakeTag(idx) {
  state.customMistakes.splice(idx, 1);
  await window.tradingDB.saveSetting('mistakes_list', state.customMistakes);
  
  renderMistakesManager();
  renderSidebarMistakesList();
  showToast("Mistake category tag removed.");
}

// ==========================================
// 10. BACKUP & RESTORE UTILITIES
// ==========================================

async function triggerJSONExport() {
  try {
    const data = await window.tradingDB.exportData();
    const str = JSON.stringify(data, null, 2);
    const blob = new Blob([str], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    a.download = `trading_journal_backup_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    
    showToast("JSON backup downloaded!");
  } catch (err) {
    showToast("JSON export failed.", "error");
  }
}

function triggerCSVExport() {
  if (state.trades.length === 0) {
    showToast("No trades logged to export.", "error");
    return;
  }

  // Compile Header row
  const headers = ["Trade ID", "Date", "Market", "Symbol", "Type", "Entry Price", "Exit Price", "Stop Loss", "Target", "Quantity", "R:R", "Outcome", "P&L ($)", "Psychology", "Mistakes", "Notes"];
  
  const rows = state.trades.map(t => {
    return [
      t.id,
      t.date,
      t.market,
      t.symbol,
      t.type,
      t.entryPrice,
      t.exitPrice,
      t.stopLoss,
      t.target,
      t.quantity,
      t.riskReward,
      t.outcome,
      t.profitLoss,
      t.psychology || 'Neutral',
      (t.mistakes || []).join('; '),
      // Remove double quotes and newlines from notes to avoid CSV breaks
      (t.notes || '').replace(/"/g, '""').replace(/\n/g, ' ')
    ];
  });

  // Convert array to CSV string
  const csvContent = [headers, ...rows]
    .map(e => e.map(val => `"${val}"`).join(","))
    .join("\n");

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  
  const a = document.createElement('a');
  a.href = url;
  a.download = `trading_journal_trades_${new Date().toISOString().split('T')[0]}.csv`;
  a.click();

  showToast("CSV file exported successfully!");
}

async function triggerBackupImport(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async (event) => {
    try {
      const data = JSON.parse(event.target.result);
      
      // Basic check
      if (!data.trades || !Array.isArray(data.trades)) {
        throw new Error("Invalid backup structure. Missing trades array.");
      }

      if (confirm("Importing this backup will OVERWRITE all existing trades and settings. Proceed?")) {
        await window.tradingDB.importData(data);
        
        // Reload State
        state.trades = await window.tradingDB.getAllTrades();
        state.filteredTrades = [...state.trades];
        await loadSettingsAndTemplates();

        // Refresh UI
        renderDashboard();
        renderHistory();
        renderDailyChecklist();
        renderMistakesManager();
        updateReviewPeriodStats();

        // Close Modal
        document.getElementById('modalData').classList.add('hidden');
        showToast("Backup successfully restored!");
      }
    } catch (err) {
      showToast("Restore failed. Check file format.", "error");
      console.error(err);
    }
  };
  reader.readAsText(file);
}

// ==========================================
// 11. GENERAL HELPERS (TOASTS, SEEDING)
// ==========================================

function showToast(message, type = 'success') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  // Styling based on type
  let bgClass = 'bg-slate-900 border-l-4 border-l-emerald-500';
  let iconColor = 'text-emerald-400';
  let iconSvg = '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg>';

  if (type === 'error') {
    bgClass = 'bg-slate-900 border-l-4 border-l-rose-500';
    iconColor = 'text-rose-500';
    iconSvg = '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path d="M6 18L18 6M6 6l12 12"/></svg>';
  } else if (type === 'info') {
    bgClass = 'bg-slate-900 border-l-4 border-l-brand-500';
    iconColor = 'text-brand-400';
    iconSvg = '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>';
  }

  toast.className = `flex items-center space-x-3 px-4 py-3 rounded-xl shadow-2xl border border-slate-800 text-xs font-semibold text-slate-200 pointer-events-auto transform translate-y-2 opacity-0 transition-all duration-300 ${bgClass}`;
  toast.innerHTML = `
    <span class="${iconColor}">${iconSvg}</span>
    <span class="flex-grow">${message}</span>
  `;

  container.appendChild(toast);
  
  // Animate Entry
  setTimeout(() => {
    toast.classList.remove('translate-y-2', 'opacity-0');
  }, 10);

  // Remove toast
  setTimeout(() => {
    toast.classList.add('opacity-0', 'translate-y-[-4px]');
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

// Generate realistic dummy data on first launch
async function seedMockData() {
  console.log("Seeding database with high-fidelity trade templates...");
  
  // Create solid color canvases to represent chart graphs
  const makeBase64Thumbnail = (color) => {
    const canvas = document.createElement('canvas');
    canvas.width = 120;
    canvas.height = 80;
    const ctx = canvas.getContext('2d');
    
    // Draw background grid
    ctx.fillStyle = '#0b0e11';
    ctx.fillRect(0, 0, 120, 80);
    ctx.strokeStyle = '#21262d';
    ctx.lineWidth = 1;
    for (let x = 10; x < 120; x += 15) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 80); ctx.stroke();
    }
    for (let y = 10; y < 80; y += 15) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(120, y); ctx.stroke();
    }

    // Draw line representing stock chart
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(10, 60);
    ctx.lineTo(30, 45);
    ctx.lineTo(60, 55);
    ctx.lineTo(90, 30);
    ctx.lineTo(110, color === '#10b981' ? 15 : 70);
    ctx.stroke();

    return canvas.toDataURL();
  };

  const winThumb = makeBase64Thumbnail('#10b981');
  const lossThumb = makeBase64Thumbnail('#ef4444');

  const mockTrades = [
    {
      id: 'mock_1',
      date: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      timestamp: Date.now() - 5 * 24 * 60 * 60 * 1000,
      market: 'STOCK',
      symbol: 'AAPL',
      type: 'BUY',
      entryPrice: 150.00,
      exitPrice: 155.00,
      stopLoss: 147.50,
      target: 155.00,
      quantity: 100,
      riskReward: 2.00,
      outcome: 'Win',
      profitLoss: 500.00,
      notes: "Perfect ascending triangle breakout. Confirmed with rising volume. Hit target right at key resistance.",
      psychology: "Confident",
      screenshot: winThumb,
      mistakes: [],
      checklist: [
        { item: "Trend Confirmed", checked: true },
        { item: "Risk Reward Above 1:2", checked: true },
        { item: "Stop Loss Defined", checked: true },
        { item: "Entry Confirmed", checked: true },
        { item: "No Emotional Trading", checked: true },
        { item: "News Checked", checked: true }
      ]
    },
    {
      id: 'mock_2',
      date: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      timestamp: Date.now() - 4 * 24 * 60 * 60 * 1000,
      market: 'CRYPTO',
      symbol: 'BTC',
      type: 'SELL',
      entryPrice: 30000.00,
      exitPrice: 30500.00,
      stopLoss: 29500.00,
      target: 28000.00,
      quantity: 0.5,
      riskReward: 2.00,
      outcome: 'Loss',
      profitLoss: -250.00,
      notes: "Tried to short the resistance but got squeezed out. Market was stronger than expected. Ignored the macro daily bullish trend.",
      psychology: "FOMO",
      screenshot: lossThumb,
      mistakes: ["FOMO Entry", "Ignored Stop Loss"],
      checklist: [
        { item: "Trend Confirmed", checked: false },
        { item: "Risk Reward Above 1:2", checked: true },
        { item: "Stop Loss Defined", checked: true },
        { item: "Entry Confirmed", checked: true },
        { item: "No Emotional Trading", checked: false },
        { item: "News Checked", checked: true }
      ]
    },
    {
      id: 'mock_3',
      date: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      timestamp: Date.now() - 3 * 24 * 60 * 60 * 1000,
      market: 'NIFTY',
      symbol: 'NIFTY50',
      type: 'BUY',
      entryPrice: 18500.00,
      exitPrice: 18510.00,
      stopLoss: 18450.00,
      target: 18650.00,
      quantity: 50,
      riskReward: 3.00,
      outcome: 'Breakeven',
      profitLoss: 0.00,
      notes: "Double bottom setup on 15m chart. Took entry but momentum slowed down near EMA 200. Moved stop to break even and got hit.",
      psychology: "Neutral",
      screenshot: null,
      mistakes: [],
      checklist: [
        { item: "Trend Confirmed", checked: true },
        { item: "Risk Reward Above 1:2", checked: true },
        { item: "Stop Loss Defined", checked: true },
        { item: "Entry Confirmed", checked: true },
        { item: "No Emotional Trading", checked: true },
        { item: "News Checked", checked: true }
      ]
    },
    {
      id: 'mock_4',
      date: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      timestamp: Date.now() - 2 * 24 * 60 * 60 * 1000,
      market: 'FOREX',
      symbol: 'EURUSD',
      type: 'BUY',
      entryPrice: 1.0800,
      exitPrice: 1.0880,
      stopLoss: 1.0760,
      target: 1.0900,
      quantity: 100000,
      riskReward: 2.50,
      outcome: 'Win',
      profitLoss: 800.00,
      notes: "Clean support bounce during London open. Followed trade plan perfectly. Left early slightly before full target, but overall great exit.",
      psychology: "Confident",
      screenshot: winThumb,
      mistakes: ["Premature Exit"],
      checklist: [
        { item: "Trend Confirmed", checked: true },
        { item: "Risk Reward Above 1:2", checked: true },
        { item: "Stop Loss Defined", checked: true },
        { item: "Entry Confirmed", checked: true },
        { item: "No Emotional Trading", checked: true },
        { item: "News Checked", checked: true }
      ]
    },
    {
      id: 'mock_5',
      date: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      timestamp: Date.now() - 1 * 24 * 60 * 60 * 1000,
      market: 'BANKNIFTY',
      symbol: 'BANKNIFTY',
      type: 'SELL',
      entryPrice: 44000.00,
      exitPrice: 44150.00,
      stopLoss: 43900.00,
      target: 43500.00,
      quantity: 25,
      riskReward: 4.00,
      outcome: 'Loss',
      profitLoss: -375.00,
      notes: "Revenge trading after missing the morning rally. Sized too big and ignored the stop loss initially before exiting manually. Bad discipline.",
      psychology: "Revenge Trading",
      screenshot: lossThumb,
      mistakes: ["Revenge Trading", "Position Sizing Error"],
      checklist: [
        { item: "Trend Confirmed", checked: false },
        { item: "Risk Reward Above 1:2", checked: true },
        { item: "Stop Loss Defined", checked: false },
        { item: "Entry Confirmed", checked: false },
        { item: "No Emotional Trading", checked: false },
        { item: "News Checked", checked: true }
      ]
    }
  ];

  for (const trade of mockTrades) {
    await window.tradingDB.saveTrade(trade);
  }
}

// ==========================================
// 12. EVENT LISTENERS CONNECTORS
// ==========================================

function setupEventListeners() {
  const addListenerSafe = (id, event, callback) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener(event, callback);
    } else {
      console.warn(`Element with ID '${id}' not found. Skipping event listener.`);
    }
  };

  // Navigation tabs
  addListenerSafe('btnTabDashboard', 'click', () => switchTab('dashboard'));
  addListenerSafe('btnTabHistory', 'click', () => switchTab('history'));
  addListenerSafe('btnTabAdvanced', 'click', () => switchTab('advanced'));

  // Mobile navigation tabs
  addListenerSafe('btnMobileTabDashboard', 'click', () => switchTab('dashboard'));
  addListenerSafe('btnMobileTabHistory', 'click', () => switchTab('history'));
  addListenerSafe('btnMobileTabAdvanced', 'click', () => switchTab('advanced'));
  
  // Mobile navigation panel toggle
  const btnMobileMenu = document.getElementById('btnMobileMenu');
  if (btnMobileMenu) {
    btnMobileMenu.addEventListener('click', () => {
      const mobilePanel = document.getElementById('mobileMenuPanel');
      if (mobilePanel) mobilePanel.classList.toggle('hidden');
    });
  }

  // Prevent form submission default behavior
  const formTrade = document.getElementById('formTrade');
  if (formTrade) {
    formTrade.addEventListener('submit', (e) => e.preventDefault());
  }

  // Floating button launcher opens sidebar
  addListenerSafe('btnFloatingLauncher', 'click', () => toggleSidebar(true));
  addListenerSafe('btnMinimizeSidebar', 'click', () => toggleSidebar(false));
  addListenerSafe('btnCancelTrade', 'click', () => toggleSidebar(false));

  // Sidebar Sub-tabs info/rules/notes
  addListenerSafe('btnSideTabInfo', 'click', () => switchSidebarTab('Info'));
  addListenerSafe('btnSideTabRules', 'click', () => switchSidebarTab('Rules'));
  addListenerSafe('btnSideTabNotes', 'click', () => switchSidebarTab('Notes'));

  // Save Trade Action
  addListenerSafe('btnSaveTrade', 'click', saveTradeLog);

  // Buy/Sell buttons toggles
  addListenerSafe('btnTypeBuy', 'click', () => setFormTradeType('BUY'));
  addListenerSafe('btnTypeSell', 'click', () => setFormTradeType('SELL'));

  // Auto calculate listeners
  addListenerSafe('btnAutoCalcRR', 'click', autoCalculateRR);
  addListenerSafe('btnAutoCalcPL', 'click', autoCalculatePL);

  // Silent automatic calculation listeners on typing/changing
  ['tradeEntry', 'tradeExit', 'tradeQty', 'tradeSL', 'tradeTarget'].forEach(id => {
    addListenerSafe(id, 'input', autoCalculateMetricsSilently);
  });
  addListenerSafe('tradeOutcome', 'change', autoCalculateMetricsSilently);

  // Status select listener
  const tradeStatus = document.getElementById('tradeStatus');
  if (tradeStatus) {
    tradeStatus.addEventListener('change', (e) => {
      updateStatusUI(e.target.value);
      autoCalculateMetricsSilently();
    });
  }

  // Setup Image capture listeners
  const inputScreenshot = document.getElementById('inputScreenshot');
  if (inputScreenshot) {
    inputScreenshot.addEventListener('change', (e) => {
      handleImageSelect(e.target.files[0]);
    });
  }

  const dragZone = document.getElementById('dragDropZone');
  if (dragZone) {
    dragZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dragZone.classList.add('drag-over');
    });
    dragZone.addEventListener('dragleave', () => {
      dragZone.classList.remove('drag-over');
    });
    dragZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dragZone.classList.remove('drag-over');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleImageSelect(e.dataTransfer.files[0]);
      }
    });
  }

  // Clipboard paste attachment
  setupClipboardPaste();

  // Camera file capture mobile specific
  const inputCameraCapture = document.getElementById('inputCameraCapture');
  if (inputCameraCapture) {
    inputCameraCapture.addEventListener('change', (e) => {
      handleImageSelect(e.target.files[0]);
    });
  }

  // Clear preview
  addListenerSafe('btnClearImagePreview', 'click', clearImagePreview);

  // Psychology tags selection
  const psyButtons = document.querySelectorAll('.psy-btn');
  psyButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      setFormPsychology(btn.getAttribute('data-psy'));
    });
  });

  // Filters inputs listeners
  const filterSearch = document.getElementById('filterSearch');
  if (filterSearch) {
    filterSearch.addEventListener('input', () => {
      applyHistoryFilters();
      renderHistory();
    });
  }
  ['filterMarket', 'filterType', 'filterOutcome', 'filterStartDate', 'filterEndDate'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('change', () => {
        applyHistoryFilters();
        renderHistory();
      });
    }
  });
  addListenerSafe('btnClearFilters', 'click', resetHistoryFilters);

  // Detail Modal Close
  addListenerSafe('btnDetailClose', 'click', closeTradeDetail);
  const modalDetail = document.getElementById('modalDetail');
  if (modalDetail) {
    modalDetail.addEventListener('click', (e) => {
      if (e.target === modalDetail) {
        closeTradeDetail();
      }
    });
  }

  // Lightbox modal close
  addListenerSafe('btnLightboxClose', 'click', closeLightbox);
  const modalLightbox = document.getElementById('modalLightbox');
  if (modalLightbox) {
    modalLightbox.addEventListener('click', (e) => {
      if (e.target === modalLightbox) {
        closeLightbox();
      }
    });
  }

  // Checklist template editor trigger
  const btnEditChecklistTemplate = document.getElementById('btnEditChecklistTemplate');
  if (btnEditChecklistTemplate) {
    btnEditChecklistTemplate.addEventListener('click', () => {
      const config = document.getElementById('checklistConfigContainer');
      if (config) {
        config.classList.toggle('hidden');
        if (!config.classList.contains('hidden')) {
          renderChecklistTemplateEditor();
        }
      }
    });
  }
  addListenerSafe('btnAddTemplateItem', 'click', addChecklistTemplateItem);

  const selectChecklistCategory = document.getElementById('selectChecklistCategory');
  if (selectChecklistCategory) {
    selectChecklistCategory.addEventListener('change', () => {
      renderSidebarChecklist();
      renderChecklistTemplateEditor();
    });
  }

  // Daily checklist triggers
  addListenerSafe('btnAddDailyRule', 'click', addDailyChecklistRule);
  addListenerSafe('btnResetDailyChecklist', 'click', resetDailyChecklist);

  // Reviews Period selectors
  const reviewTypeSelector = document.getElementById('reviewTypeSelector');
  if (reviewTypeSelector) {
    reviewTypeSelector.addEventListener('change', updateReviewPeriodStats);
  }
  const reviewWeekPicker = document.getElementById('reviewWeekPicker');
  if (reviewWeekPicker) {
    reviewWeekPicker.addEventListener('change', updateReviewPeriodStats);
  }
  const reviewMonthPicker = document.getElementById('reviewMonthPicker');
  if (reviewMonthPicker) {
    reviewMonthPicker.addEventListener('change', updateReviewPeriodStats);
  }
  addListenerSafe('btnSaveReview', 'click', saveReviewJournal);

  // Mistakes tag triggers
  addListenerSafe('btnAddMistake', 'click', addMistakeTag);

  // Data database actions popup
  const dataModal = document.getElementById('modalData');
  if (dataModal) {
    addListenerSafe('btnOpenDataModal', 'click', () => {
      dataModal.classList.remove('hidden');
      const dataModalCard = document.getElementById('dataModalCard');
      if (dataModalCard) dataModalCard.style.transform = 'scale(1)';
    });
    addListenerSafe('btnDataClose', 'click', () => {
      const dataModalCard = document.getElementById('dataModalCard');
      if (dataModalCard) dataModalCard.style.transform = 'scale(0.95)';
      setTimeout(() => dataModal.classList.add('hidden'), 150);
    });
    dataModal.addEventListener('click', (e) => {
      if (e.target === dataModal) {
        const dataModalCard = document.getElementById('dataModalCard');
        if (dataModalCard) dataModalCard.style.transform = 'scale(0.95)';
        setTimeout(() => dataModal.classList.add('hidden'), 150);
      }
    });
  }

  // JSON / CSV triggers
  addListenerSafe('btnExportJSON', 'click', triggerJSONExport);
  addListenerSafe('btnExportCSV', 'click', triggerCSVExport);
  const inputImportBackup = document.getElementById('inputImportBackup');
  if (inputImportBackup) {
    inputImportBackup.addEventListener('change', triggerBackupImport);
  }

  // Load Demo Data Action
  addListenerSafe('btnSeedDemo', 'click', async () => {
    if (confirm("Are you sure you want to load demo mock data? This will append mock trades to your journal.")) {
      await seedMockData();
      state.trades = await window.tradingDB.getAllTrades();
      state.filteredTrades = [...state.trades];
      applyHistoryFilters();
      renderHistory();
      renderDashboard();
      showToast("success", "Demo data loaded successfully!");
      syncChannel.postMessage('sync_db');
      if (dataModal) {
        const dataModalCard = document.getElementById('dataModalCard');
        if (dataModalCard) dataModalCard.style.transform = 'scale(0.95)';
        setTimeout(() => dataModal.classList.add('hidden'), 150);
      }
    }
  });

  // Clear Database Action
  addListenerSafe('btnClearDatabase', 'click', async () => {
    if (confirm("WARNING: Are you sure you want to clear the entire database? This will permanently delete ALL your logged trades and settings!")) {
      await window.tradingDB.clearAllData();
      state.trades = [];
      state.filteredTrades = [];
      applyHistoryFilters();
      renderHistory();
      renderDashboard();
      showToast("info", "Database cleared successfully.");
      syncChannel.postMessage('sync_db');
      if (dataModal) {
        const dataModalCard = document.getElementById('dataModalCard');
        if (dataModalCard) dataModalCard.style.transform = 'scale(0.95)';
        setTimeout(() => dataModal.classList.add('hidden'), 150);
      }
    }
  });

  // PWA Install Action
  const btnInstallPWA = document.getElementById('btnInstallPWA');
  if (btnInstallPWA) {
    btnInstallPWA.addEventListener('click', async () => {
      if (!state.deferredInstallPrompt) return;
      state.deferredInstallPrompt.prompt();
      const { outcome } = await state.deferredInstallPrompt.userChoice;
      console.log(`PWA installation outcome: ${outcome}`);
      state.deferredInstallPrompt = null;
    });
  }

  // Draft auto-saving keyup listeners on form tradeNotes
  const tradeNotes = document.getElementById('tradeNotes');
  if (tradeNotes) {
    tradeNotes.addEventListener('input', (e) => {
      localStorage.setItem('draft_trade_notes', e.target.value);
    });
  }
}
window.switchTab = switchTab;
window.removeChecklistTemplateItem = removeChecklistTemplateItem;
window.removeMistakeTag = removeMistakeTag;
window.openLightbox = openLightbox;
window.openTradeDetail = openTradeDetail;
window.saveDailyChecklistState = saveDailyChecklistState;
