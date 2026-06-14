// Content script injected into host pages
(function() {
  // Prevent duplicate injection
  if (document.getElementById('antigravity-launcher-btn')) return;

  // 1. Detect Symbol from current website context (e.g. TradingView title)
  function detectSymbol() {
    try {
      const title = document.title || '';
      // TradingView format is usually: "SYMBOL Price Chart — TradingView" or "SYMBOL Chart"
      if (window.location.hostname.includes('tradingview.com')) {
        const parts = title.trim().split(/\s+/);
        if (parts.length > 0) {
          const sym = parts[0].replace(/[^A-Za-z0-9:\/.-]/g, '');
          if (sym && sym.length >= 2 && sym.length <= 15 && isNaN(sym)) {
            return sym.toUpperCase();
          }
        }
      }
      
      // Generic parser: check first word of title
      const genericParts = title.trim().split(/[\s|—:-]+/);
      if (genericParts.length > 0) {
        const sym = genericParts[0].replace(/[^A-Za-z0-9]/g, '');
        if (sym && sym.length >= 2 && sym.length <= 8 && /^[A-Z0-9]+$/.test(sym) && isNaN(sym)) {
          return sym;
        }
      }
    } catch (e) {
      console.warn('Failed to parse ticker symbol from title:', e);
    }
    return '';
  }

  // Get detected symbol and current page URL
  const symbol = detectSymbol();
  const pageUrl = window.location.href;

  // 2. Create the Iframe Sidebar Container
  const iframe = document.createElement('iframe');
  iframe.id = 'antigravity-sidebar-iframe';
  iframe.className = 'antigravity-sidebar-container';
  
  // Build source URL with context query parameters
  const iframeSrc = chrome.runtime.getURL('sidebar.html') + 
    `?symbol=${encodeURIComponent(symbol)}` + 
    `&url=${encodeURIComponent(pageUrl)}`;
  iframe.src = iframeSrc;
  iframe.allow = "camera"; // Allow webcam/camera inside the iframe
  document.body.appendChild(iframe);

  // 3. Create the Floating Circular Launcher Button
  const button = document.createElement('button');
  button.id = 'antigravity-launcher-btn';
  button.className = 'antigravity-launcher pulse';
  button.title = 'Open Antigravity Trading Assistant';

  // Inner SVG icon (chatbot bubble combined with a pencil/log shape)
  button.innerHTML = `
    <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <path stroke-linecap="round" stroke-linejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"></path>
    </svg>
  `;

  document.body.appendChild(button);

  // 4. Toggle Interaction
  button.addEventListener('click', () => {
    // Dynamically update symbol context on click in case the tab has navigated
    const currentSymbol = detectSymbol();
    try {
      iframe.contentWindow.postMessage({
        type: 'UPDATE_CONTEXT',
        symbol: currentSymbol,
        url: window.location.href
      }, '*');
    } catch(e) {}
    
    // Toggle active state
    iframe.classList.toggle('active');
    button.classList.remove('pulse'); // stop pulsing after first interaction
  });

  // 5. Cross-Origin message listener (to close sidebar from inside iframe)
  window.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'CLOSE_SIDEBAR') {
      iframe.classList.remove('active');
    }
  });

})();
