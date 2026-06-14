// Global chart instances to allow destroying and recreating
let equityChartInstance = null;
let monthlyChartInstance = null;
let distributionChartInstance = null;
let mistakesChartInstance = null;

/**
 * Re-renders all dashboard charts based on the provided trades list.
 * @param {Array} trades - List of trades retrieved from IndexedDB.
 */
function updateCharts(trades) {
  // We need trades in chronological order (oldest to newest) for equity curve
  const chronoTrades = [...trades].reverse();

  renderEquityCurve(chronoTrades);
  renderMonthlyPerformance(chronoTrades);
  renderWinLossDistribution(trades);
  renderMistakesImpact(trades);
}

/**
 * Renders the cumulative Equity Curve.
 */
function renderEquityCurve(chronoTrades) {
  const ctx = document.getElementById('equityCurveCanvas').getContext('2d');
  if (equityChartInstance) {
    equityChartInstance.destroy();
  }

  let cumulativePL = 0;
  const dataPoints = [0];
  const labels = ['Start'];

  chronoTrades.forEach((trade, index) => {
    cumulativePL += parseFloat(trade.profitLoss || 0);
    dataPoints.push(cumulativePL);
    labels.push(trade.date || `T#${index + 1}`);
  });

  // Create gradient
  const gradient = ctx.createLinearGradient(0, 0, 0, 300);
  gradient.addColorStop(0, 'rgba(139, 92, 246, 0.4)');
  gradient.addColorStop(1, 'rgba(139, 92, 246, 0.0)');

  equityChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [{
        label: 'Cumulative P&L',
        data: dataPoints,
        borderColor: '#a78bfa',
        borderWidth: 3,
        pointBackgroundColor: '#8b5cf6',
        pointBorderColor: '#0b0e11',
        pointHoverRadius: 6,
        pointRadius: dataPoints.length > 20 ? 1 : 4,
        fill: true,
        backgroundColor: gradient,
        tension: 0.2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(15, 23, 42, 0.9)',
          titleColor: '#e2e8f0',
          bodyColor: '#e2e8f0',
          borderColor: 'rgba(255,255,255,0.1)',
          borderWidth: 1,
          displayColors: false,
          callbacks: {
            label: function(context) {
              const val = context.raw;
              const sign = val >= 0 ? '+' : '';
              return `P&L: ${sign}${val.toFixed(2)}`;
            }
          }
        }
      },
      scales: {
        x: {
          grid: { color: 'rgba(255, 255, 255, 0.03)' },
          ticks: { color: '#94a3b8', font: { family: 'Plus Jakarta Sans', size: 10 } }
        },
        y: {
          grid: { color: 'rgba(255, 255, 255, 0.05)' },
          ticks: { color: '#94a3b8', font: { family: 'Plus Jakarta Sans', size: 10 } }
        }
      }
    }
  });
}

/**
 * Renders the Monthly Net P&L Bar Chart.
 */
function renderMonthlyPerformance(chronoTrades) {
  const ctx = document.getElementById('monthlyPerformanceCanvas').getContext('2d');
  if (monthlyChartInstance) {
    monthlyChartInstance.destroy();
  }

  // Group by Month (YYYY-MM)
  const monthlyData = {};
  chronoTrades.forEach(trade => {
    if (!trade.date) return;
    const month = trade.date.substring(0, 7); // "YYYY-MM"
    monthlyData[month] = (monthlyData[month] || 0) + parseFloat(trade.profitLoss || 0);
  });

  const labels = Object.keys(monthlyData).sort();
  const values = labels.map(l => monthlyData[l]);
  const bgColors = values.map(val => val >= 0 ? 'rgba(16, 185, 129, 0.75)' : 'rgba(244, 63, 94, 0.75)');
  const borderColors = values.map(val => val >= 0 ? '#10b981' : '#f43f5e');

  monthlyChartInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: labels,
      datasets: [{
        label: 'Monthly Net P&L',
        data: values,
        backgroundColor: bgColors,
        borderColor: borderColors,
        borderWidth: 1,
        borderRadius: 4
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(15, 23, 42, 0.9)',
          titleColor: '#e2e8f0',
          bodyColor: '#e2e8f0',
          borderColor: 'rgba(255,255,255,0.1)',
          borderWidth: 1,
          displayColors: false
        }
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: '#94a3b8', font: { family: 'Plus Jakarta Sans' } }
        },
        y: {
          grid: { color: 'rgba(255, 255, 255, 0.05)' },
          ticks: { color: '#94a3b8', font: { family: 'Plus Jakarta Sans' } }
        }
      }
    }
  });
}

/**
 * Renders the Win/Loss/Breakeven Outcome Distribution.
 */
function renderWinLossDistribution(trades) {
  const ctx = document.getElementById('winLossCanvas').getContext('2d');
  if (distributionChartInstance) {
    distributionChartInstance.destroy();
  }

  let wins = 0;
  let losses = 0;
  let breakeven = 0;

  trades.forEach(trade => {
    const outcome = (trade.outcome || '').toLowerCase();
    if (outcome === 'win') wins++;
    else if (outcome === 'loss') losses++;
    else if (outcome === 'breakeven') breakeven++;
  });

  distributionChartInstance = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: ['Win', 'Loss', 'Breakeven'],
      datasets: [{
        data: [wins, losses, breakeven],
        backgroundColor: [
          'rgba(16, 185, 129, 0.8)',
          'rgba(244, 63, 94, 0.8)',
          'rgba(100, 116, 139, 0.8)'
        ],
        borderColor: [
          '#10b981',
          '#f43f5e',
          '#64748b'
        ],
        borderWidth: 2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'right',
          labels: {
            color: '#e2e8f0',
            font: { family: 'Plus Jakarta Sans', size: 11 }
          }
        },
        tooltip: {
          backgroundColor: 'rgba(15, 23, 42, 0.9)',
          borderColor: 'rgba(255,255,255,0.1)',
          borderWidth: 1
        }
      },
      cutout: '65%'
    }
  });
}

/**
 * Renders the Mistakes P&L Impact Chart.
 * Compiles how much total loss occurred per mistake category.
 */
function renderMistakesImpact(trades) {
  const ctx = document.getElementById('mistakesCanvas').getContext('2d');
  if (mistakesChartInstance) {
    mistakesChartInstance.destroy();
  }

  const mistakesData = {};

  trades.forEach(trade => {
    // If a mistake is logged, compile its loss
    const profitLoss = parseFloat(trade.profitLoss || 0);
    // Let's only list mistakes associated with losses/underperformance or all
    if (trade.mistakes && Array.isArray(trade.mistakes)) {
      trade.mistakes.forEach(mistake => {
        if (!mistakesData[mistake]) {
          mistakesData[mistake] = { count: 0, totalPL: 0 };
        }
        mistakesData[mistake].count++;
        mistakesData[mistake].totalPL += profitLoss;
      });
    }
  });

  const labels = Object.keys(mistakesData);
  // Sort mistakes by highest negative impact (i.e. lowest totalPL)
  labels.sort((a, b) => mistakesData[a].totalPL - mistakesData[b].totalPL);

  const values = labels.map(l => mistakesData[l].totalPL);
  const counts = labels.map(l => mistakesData[l].count);

  const bgColors = values.map(val => val < 0 ? 'rgba(244, 63, 94, 0.7)' : 'rgba(16, 185, 129, 0.7)');
  const borderColors = values.map(val => val < 0 ? '#f43f5e' : '#10b981');

  mistakesChartInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: labels,
      datasets: [{
        label: 'Net P&L Impact',
        data: values,
        backgroundColor: bgColors,
        borderColor: borderColors,
        borderWidth: 1,
        borderRadius: 4
      }]
    },
    options: {
      indexAxis: 'y', // Makes it a horizontal bar chart
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(15, 23, 42, 0.9)',
          titleColor: '#e2e8f0',
          bodyColor: '#e2e8f0',
          borderColor: 'rgba(255,255,255,0.1)',
          borderWidth: 1,
          callbacks: {
            afterBody: function(context) {
              const index = context[0].dataIndex;
              return `Trades count: ${counts[index]}`;
            }
          }
        }
      },
      scales: {
        x: {
          grid: { color: 'rgba(255, 255, 255, 0.03)' },
          ticks: { color: '#94a3b8', font: { family: 'Plus Jakarta Sans' } }
        },
        y: {
          grid: { display: false },
          ticks: { color: '#e2e8f0', font: { family: 'Plus Jakarta Sans', weight: '500' } }
        }
      }
    }
  });
}
