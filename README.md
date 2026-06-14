# 📈 Premium Trading Journal PWA & Chrome Extension

A professional, high-performance, and secure local Trading Journal built to run both as a **Progressive Web App (PWA)** and a **Manifest V3 Chrome Extension**. Keep complete, offline-first logs of your trades, track performance with beautiful analytics, and enforce disciplined trading protocols before every entry.

---

## ✨ Features

- **🚀 Dual Mode Execution**: Run as a standalone web application (PWA) or load directly as a Chrome Extension Sidebar helper.
- **🛡️ Strict CSP & Security Compliance**: Adheres to Manifest V3 Chrome Extension security policies (no inline event handlers or unsafe scripts).
- **📋 Categorized Pre-Trade Checklists**: Enforce discipline before executing. Includes default **General** and **IFVG Reversal** checklists. Supports bracket category parsing (e.g., `[CONTEXT]`, `[CONFIRMATION]`) to render organized section groupings.
- **🔍 Auto-Detection on Edit**: Automatically detects the category template of previously saved trades when opening them in the edit window.
- **⚡ Real-time Analytics**: Built-in silent calculations of Net P&L and Risk-Reward (R:R) ratios based on entry, exit, stop loss, and quantity inputs.
- **📊 Performance Graphs**: Beautiful equity curve visualization using Chart.js to track your growth over time.
- **📸 Smart Screenshot Attachments**: Supports dragging-and-dropping trade screenshots, pasting directly from the clipboard, or capturing using your mobile webcam.
- **💾 Offline-First Persistence**: Powered by `IndexedDB` with `BroadcastChannel` synchronization so your data stays local, private, and synced across all tabs.

---

## 🛠️ Stack & Architecture

- **Frontend**: HTML5, Vanilla JavaScript, CSS3
- **Styling**: Vanilla CSS custom styles paired with Tailwind CSS engine
- **Analytics Engine**: Chart.js
- **Database**: IndexedDB (local browser persistence)
- **Manifest**: MV3 Compliance

---

## 🚀 Getting Started

### Option A: Standalone PWA / Web App
You can open this journal locally using any modern web browser. Since `IndexedDB` and service workers function best within secure/web contexts, it is recommended to run a simple local HTTP server:

1. Open your terminal in the project directory.
2. Run a simple python server:
   ```bash
   python3 -m http.server 8000
   ```
3. Open [http://localhost:8000](http://localhost:8000) in your browser.

---

### Option B: Load as a Chrome Extension Sidebar
To use the companion trading journal sidebar:

1. Open Google Chrome and navigate to `chrome://extensions/`.
2. Toggle the **Developer mode** switch in the top right corner.
3. Click the **Load unpacked** button in the top left.
4. Select the project directory (`/Users/palaksingh/Desktop/Journal`).
5. Open the extension from the Chrome toolbar to access your trading assistant sidebar on any tab.

---

## 🗃️ Directory Structure

```
├── manifest.json         # Extension configuration (Manifest V3)
├── index.html            # Main Dashboard PWA Entry
├── sidebar.html          # Chrome Extension Sidebar UI
├── styles.css            # Custom CSS styling rules
├── content.js            # Extension content injection
├── background.js         # Extension background service worker
├── sw.js                 # PWA service worker
├── js/
│   ├── db.js             # Local IndexedDB driver
│   ├── app.js            # Dashboard application controller
│   └── sidebar-app.js    # Sidebar extension controller
└── README.md             # This documentation
```

---

## 🔒 Privacy & Safety

No external requests or data logging. All trade data, notes, and screenshots are kept securely inside your local browser's database. Your strategies, statistics, and records remain entirely yours.
