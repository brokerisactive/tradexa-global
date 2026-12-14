const http = require('http');
const url = require('url');
const fs = require('fs');
const path = require('path');
const PORT = process.env.PORT || 5000;

// In-memory paper trading state
let portfolio = {
  cash: 100000,
  holdings: {}
};

// CORS headers
function setCORS(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

async function getQuote(symbol) {
  const apiUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`;
  const res = await fetch(apiUrl, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
  });
  if (!res.ok) throw new Error(`Yahoo API error: ${res.status}`);
  const data = await res.json();
  const result = data.chart?.result?.[0];
  if (!result || !result.meta) throw new Error('Symbol not found');
  const m = result.meta;
  return {
    symbol: m.symbol,
    name: m.longName || m.shortName,
    price: m.regularMarketPrice,
    change: m.regularMarketPrice - (m.chartPreviousClose || m.previousClose || m.regularMarketPrice),
    changePercent: m.regularMarketChangePercent,
    volume: m.regularMarketVolume,
    marketCap: m.marketCap,
    high: m.regularMarketDayHigh,
    low: m.regularMarketDayLow,
    open: m.regularMarketOpen || result.indicators?.quote?.[0]?.open?.[0],
    previousClose: m.chartPreviousClose || m.previousClose,
    currency: m.currency || 'USD'
  };
}

async function getHistory(symbol, range = '1mo', interval = '1d') {
  const apiUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}`;
  const res = await fetch(apiUrl, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
  });
  if (!res.ok) throw new Error(`History API error: ${res.status}`);
  const data = await res.json();
  const result = data.chart?.result?.[0];
  if (!result) throw new Error('No history data');
  const timestamps = result.timestamp || [];
  const quotes = result.indicators?.quote?.[0] || {};
  return timestamps.map((t, i) => ({
    date: new Date(t * 1000).toISOString().split('T')[0],
    open: quotes.open?.[i],
    high: quotes.high?.[i],
    low: quotes.low?.[i],
    close: quotes.close?.[i],
    volume: quotes.volume?.[i]
  })).filter(d => d.close != null);
}

async function searchSymbols(q) {
  if (!q) return [];
  const apiUrl = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}`;
  const res = await fetch(apiUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  const data = await res.json();
  return (data.quotes || []).slice(0, 10).map(item => ({
    symbol: item.symbol,
    name: item.longname || item.shortname,
    type: item.quoteType
  }));
}

function sendJSON(res, status, data) {
  setCORS(res);
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  setCORS(res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  const parsed = url.parse(req.url, true);
  const pathname = parsed.pathname;
  const query = parsed.query;

  try {
    if (pathname === '/' && req.method === 'GET') {
      // Serve the frontend
      const frontendPath = path.join(__dirname, '../frontend/index.html');
      fs.readFile(frontendPath, (err, data) => {
        if (err) {
          setCORS(res);
          res.writeHead(200, { 'Content-Type': 'text/plain' });
          return res.end('Trading Broker API running. Frontend not found.');
        }
        setCORS(res);
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(data);
      });
      return;
    }

    if (pathname.startsWith('/api/quote/') && req.method === 'GET') {
      const symbol = pathname.split('/')[3];
      const quote = await getQuote(symbol.toUpperCase());
      return sendJSON(res, 200, quote);
    }

    if (pathname.startsWith('/api/history/') && req.method === 'GET') {
      const symbol = pathname.split('/')[3];
      const history = await getHistory(symbol.toUpperCase(), query.range || '1mo', query.interval || '1d');
      return sendJSON(res, 200, history);
    }

    if (pathname === '/api/portfolio' && req.method === 'GET') {
      return sendJSON(res, 200, portfolio);
    }

    if (pathname === '/api/search' && req.method === 'GET') {
      const results = await searchSymbols(query.q || '');
      return sendJSON(res, 200, results);
    }

    if (pathname === '/api/order' && req.method === 'POST') {
      let body = '';
      for await (const chunk of req) body += chunk;
      const { symbol, side, shares } = JSON.parse(body || '{}');
      if (!symbol || !side || !shares || shares <= 0) {
        return sendJSON(res, 400, { error: 'Invalid order: symbol, side (buy/sell), shares required' });
      }
      const sym = symbol.toUpperCase();
      const quote = await getQuote(sym);
      const price = quote.price;
      if (!price) return sendJSON(res, 400, { error: 'Could not get price' });

      const cost = price * Number(shares);

      if (side === 'buy') {
        if (portfolio.cash < cost) {
          return sendJSON(res, 400, { error: 'Insufficient cash' });
        }
        portfolio.cash -= cost;
        if (!portfolio.holdings[sym]) {
          portfolio.holdings[sym] = { shares: 0, avgPrice: 0 };
        }
        const h = portfolio.holdings[sym];
        const totalCost = h.shares * h.avgPrice + cost;
        h.shares += Number(shares);
        h.avgPrice = totalCost / h.shares;
      } else if (side === 'sell') {
        const h = portfolio.holdings[sym];
        if (!h || h.shares < Number(shares)) {
          return sendJSON(res, 400, { error: 'Insufficient shares' });
        }
        portfolio.cash += cost;
        h.shares -= Number(shares);
        if (h.shares === 0) delete portfolio.holdings[sym];
      } else {
        return sendJSON(res, 400, { error: 'Side must be buy or sell' });
      }

      return sendJSON(res, 200, {
        success: true,
        message: `${side.toUpperCase()} ${shares} ${sym} @ $${price.toFixed(2)}`,
        portfolio,
        price
      });
    }

    sendJSON(res, 404, { error: 'Not found' });
  } catch (err) {
    console.error(err);
    sendJSON(res, 500, { error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});
