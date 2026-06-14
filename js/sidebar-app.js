// Sidebar App Controller for Chrome Extension

const state = {
  checklistTemplate: [],
  customMistakes: [],
  selectedFormPsychology: 'Neutral',
  selectedFormType: 'BUY',
  activeScreenshot: null,
  editingTradeId: null
};

// Sync channel to notify other tabs (like the Dashboard) to reload
const syncChannel = new BroadcastChannel('trading_journal_sync');

document.addEventListener('DOMContentLoaded', async () => {
  try {
    // 1. Initialize DB
    await window.tradingDB.init();
    
    // 2. Load templates and settings
    await loadSettingsAndTemplates();
    
    // 3. Setup form defaults
    setFormDefaults();
    
    // 4. Render UI Lists
    renderSidebarChecklist();
    renderSidebarMistakesList();
    
    // 5. Setup Event Listeners
    setupEventListeners();
    
    // 6. Restore drafts
    restoreDraft();
    
    // 7. Parse URL Query Context (Pre-fills)
    parseQueryContext();
    
    // 8. Listen for sync events from the dashboard
    syncChannel.onmessage = async (event) => {
      if (event.data === 'sync_db') {
        await loadSettingsAndTemplates();
        renderSidebarChecklist();
        renderSidebarMistakesList();
      }
    };
  } catch (err) {
    console.error('Failed to initialize sidebar app:', err);
    showToast('Database startup failed', 'error');
  }
});

// Load settings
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

// Set initial defaults
function setFormDefaults() {
  document.getElementById('tradeDate').value = new Date().toISOString().split('T')[0];
  setFormTradeType('BUY');
  setFormPsychology('Neutral');
  document.getElementById('tradeStatus').value = 'Closed';
  updateStatusUI('Closed');

  const selectCat = document.getElementById('selectChecklistCategory');
  if (selectCat) selectCat.value = 'General';
}

// Restore saved notes draft
function restoreDraft() {
  const draftNotes = localStorage.getItem('sidebar_draft_notes');
  if (draftNotes) {
    document.getElementById('tradeNotes').value = draftNotes;
    document.getElementById('labelDraftStatus').textContent = "Restored notes draft";
  }
}

// Pre-fill values passed from parent page
function parseQueryContext() {
  const params = new URLSearchParams(window.location.search);
  const symbol = params.get('symbol');
  if (symbol) {
    document.getElementById('tradeSymbol').value = symbol;
  }
}

// Listen for message events from parent page to update context dynamically
window.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'UPDATE_CONTEXT') {
    if (event.data.symbol) {
      document.getElementById('tradeSymbol').value = event.data.symbol;
      showToast(`Detected symbol: ${event.data.symbol}`, 'info');
    }
  }
});

// Setup Event Listeners
function setupEventListeners() {
  const addListenerSafe = (id, event, callback) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener(event, callback);
    } else {
      console.warn(`Element with ID '${id}' not found. Skipping event listener.`);
    }
  };

  // Tabs switching
  addListenerSafe('btnSideTabInfo', 'click', () => switchSidebarTab('Info'));
  addListenerSafe('btnSideTabRules', 'click', () => switchSidebarTab('Rules'));
  addListenerSafe('btnSideTabNotes', 'click', () => switchSidebarTab('Notes'));

  // Buy/Sell types
  addListenerSafe('btnTypeBuy', 'click', () => setFormTradeType('BUY'));
  addListenerSafe('btnTypeSell', 'click', () => setFormTradeType('SELL'));

  // Psychology click handlers
  const psyButtons = document.querySelectorAll('.psy-btn');
  psyButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      setFormPsychology(btn.getAttribute('data-psy'));
    });
  });

  // Math Auto Calcs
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

  // Close & Cancel
  addListenerSafe('btnMinimizeSidebar', 'click', () => {
    window.parent.postMessage({ type: 'CLOSE_SIDEBAR' }, '*');
  });
  addListenerSafe('btnCancelTrade', 'click', () => {
    window.parent.postMessage({ type: 'CLOSE_SIDEBAR' }, '*');
  });

  // Open Dashboard link
  addListenerSafe('btnGoToDashboard', 'click', () => {
    window.open(chrome.runtime.getURL('index.html'));
  });

  // Drag & Drop Screenshot
  const dropZone = document.getElementById('dragDropZone');
  const fileInput = document.getElementById('inputScreenshot');

  if (fileInput) {
    fileInput.addEventListener('change', (e) => {
      if (e.target.files.length > 0) {
        handleImageSelect(e.target.files[0]);
      }
    });
  }

  // Mobile camera capture
  const inputCameraCapture = document.getElementById('inputCameraCapture');
  if (inputCameraCapture) {
    inputCameraCapture.addEventListener('change', (e) => {
      if (e.target.files.length > 0) {
        handleImageSelect(e.target.files[0]);
      }
    });
  }

  // Drag behaviors
  if (dropZone) {
    ['dragenter', 'dragover'].forEach(name => {
      dropZone.addEventListener(name, (e) => {
        e.preventDefault();
        dropZone.classList.add('border-brand-500', 'bg-brand-500/5');
      }, false);
    });
    ['dragleave', 'drop'].forEach(name => {
      dropZone.addEventListener(name, (e) => {
        e.preventDefault();
        dropZone.classList.remove('border-brand-500', 'bg-brand-500/5');
      }, false);
    });

    dropZone.addEventListener('drop', (e) => {
      const dt = e.dataTransfer;
      if (dt.files.length > 0) {
        handleImageSelect(dt.files[0]);
      }
    });
  }

  // Clipboard image pasting
  document.addEventListener('paste', (e) => {
    const tradeNotes = document.getElementById('tradeNotes');
    if (tradeNotes && document.activeElement === tradeNotes) return;
    const items = (e.clipboardData || e.originalEvent.clipboardData).items;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        const file = items[i].getAsFile();
        handleImageSelect(file);
        break;
      }
    }
  });

  // Clear preview image
  addListenerSafe('btnClearImagePreview', 'click', clearImagePreview);

  // Save Trade Button
  addListenerSafe('btnSaveTrade', 'click', saveTradeLog);

  // Notes Draft Auto-save
  const tradeNotes = document.getElementById('tradeNotes');
  if (tradeNotes) {
    tradeNotes.addEventListener('input', (e) => {
      localStorage.setItem('sidebar_draft_notes', e.target.value);
      const labelDraftStatus = document.getElementById('labelDraftStatus');
      if (labelDraftStatus) labelDraftStatus.textContent = "Auto-save notes active";
    });
  }

  // Custom checklist templates configuration
  const btnEditChecklistTemplate = document.getElementById('btnEditChecklistTemplate');
  if (btnEditChecklistTemplate) {
    btnEditChecklistTemplate.addEventListener('click', () => {
      const container = document.getElementById('checklistConfigContainer');
      if (container) {
        container.classList.toggle('hidden');
        if (!container.classList.contains('hidden')) {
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

  // Prevent form submission default behavior
  const formTrade = document.getElementById('formTrade');
  if (formTrade) {
    formTrade.addEventListener('submit', (e) => e.preventDefault());
  }
}

// Trade Types Switcher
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

// Psychology Switcher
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

// Sidebar Tab Switcher
function switchSidebarTab(tabName) {
  const btnInfo = document.getElementById('btnSideTabInfo');
  const btnRules = document.getElementById('btnSideTabRules');
  const btnNotes = document.getElementById('btnSideTabNotes');

  const contentInfo = document.getElementById('sideContentInfo');
  const contentRules = document.getElementById('sideContentRules');
  const contentNotes = document.getElementById('sideContentNotes');

  [btnInfo, btnRules, btnNotes].forEach(btn => {
    btn.className = "px-2.5 py-1 rounded text-slate-400 font-semibold transition-all";
  });

  const activeBtn = tabName === 'Info' ? btnInfo : (tabName === 'Rules' ? btnRules : btnNotes);
  activeBtn.className = "px-2.5 py-1 rounded bg-brand-500/20 text-brand-300 font-semibold transition-all";

  contentInfo.classList.toggle('hidden', tabName !== 'Info');
  contentRules.classList.toggle('hidden', tabName !== 'Rules');
  contentNotes.classList.toggle('hidden', tabName !== 'Notes');
}

// Render Checklists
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

// Render Checklist Template Configuration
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
        <button type="button" class="text-rose-500 hover:text-rose-400 remove-item-btn" data-idx="${idx}">
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
        </button>
      </div>
    `;
  }).join('');

  // Add click handlers
  editor.querySelectorAll('.remove-item-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      removeChecklistTemplateItem(parseInt(btn.getAttribute('data-idx')));
    });
  });
}

// Remove/Add Checklist Templates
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

// Math auto calculations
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


// Screenshot Compression
function handleImageSelect(file) {
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    showToast("Only image uploads are supported", "error");
    return;
  }

  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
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

      const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.75);
      state.activeScreenshot = compressedDataUrl;
      
      document.getElementById('imgUploadPreview').src = compressedDataUrl;
      document.getElementById('imagePreviewContainer').classList.remove('hidden');
      showToast("Screenshot attached!");
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function clearImagePreview() {
  state.activeScreenshot = null;
  document.getElementById('imgUploadPreview').src = '';
  document.getElementById('imagePreviewContainer').classList.add('hidden');
  document.getElementById('inputScreenshot').value = '';
  document.getElementById('inputCameraCapture').value = '';
}

// Form Save Action
async function saveTradeLog() {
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

  // Checklist state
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

  // Mistakes state
  const mistakes = [];
  const mistakeCBs = document.querySelectorAll('#tradeMistakesSelectorContainer input[type="checkbox"]');
  mistakeCBs.forEach(cb => {
    if (cb.checked) mistakes.push(cb.value);
  });

  const id = isEditing ? state.editingTradeId : 'trade_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
  
  const tradeObject = {
    id,
    date,
    timestamp: isEditing ? Date.now() : Date.now(),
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
    
    showToast("Trade saved successfully!");
    
    // Clear local notes draft
    localStorage.removeItem('sidebar_draft_notes');
    
    // Notify dashboard tab
    syncChannel.postMessage('sync_db');
    
    // Delay slightly and request parent window to close sidebar iframe
    setTimeout(() => {
      window.parent.postMessage({ type: 'CLOSE_SIDEBAR' }, '*');
      // Reset form
      document.getElementById('formTrade').reset();
      clearImagePreview();
      setFormDefaults();
    }, 1000);

  } catch (err) {
    console.error('Save trade error:', err);
    showToast('Failed to save trade', 'error');
  }
}

// Toast System
function showToast(message, type = 'success') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `px-4 py-3 rounded-xl shadow-2xl flex items-center space-x-2.5 text-xs font-bold border transform translate-y-2 opacity-0 transition-all duration-300 pointer-events-auto`;
  
  if (type === 'success') {
    toast.className += ' bg-emerald-950/90 text-emerald-400 border-emerald-500/20';
    toast.innerHTML = `
      <svg class="w-4 h-4 text-emerald-400" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg>
      <span>${message}</span>
    `;
  } else if (type === 'error') {
    toast.className += ' bg-rose-950/90 text-rose-400 border-rose-500/20';
    toast.innerHTML = `
      <svg class="w-4 h-4 text-rose-400" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
      <span>${message}</span>
    `;
  } else {
    toast.className += ' bg-slate-900/90 text-brand-300 border-brand-500/20';
    toast.innerHTML = `
      <svg class="w-4 h-4 text-brand-400" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
      <span>${message}</span>
    `;
  }

  container.appendChild(toast);
  
  // Trigger animation
  setTimeout(() => {
    toast.classList.remove('translate-y-2', 'opacity-0');
  }, 10);

  // Remove toast
  setTimeout(() => {
    toast.classList.add('opacity-0', '-translate-y-2');
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}
