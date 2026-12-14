# Paper Trading Broker Platform

A full-stack paper trading brokerage demo built with Node.js (backend) and React (frontend via CDN).

Uses **real market data** from Yahoo Finance public chart API (no API key required).

## Features

- Real-time (delayed) quotes for stocks, ETFs, crypto (e.g. AAPL, TSLA, BTC-USD, ETH-USD)
- Symbol search
- Historical price data
- Paper trading: Buy / Sell with starting $100,000 cash
- Portfolio tracking with average cost basis
- Dark-themed modern UI

## Quick Start

```bash
cd backend
node server.js
```

Then open **http://localhost:5000** in your browser.

The backend serves both the API and the frontend.

## API Endpoints

- `GET /api/quote/:symbol` — current quote
- `GET /api/history/:symbol?range=1mo` — historical closes
- `GET /api/search?q=apple` — symbol search
- `GET /api/portfolio` — current cash + holdings
- `POST /api/order` — body: `{ "symbol": "AAPL", "side": "buy", "shares": 10 }`

## Notes

- Portfolio is stored **in memory** (resets when server restarts). Perfect for demo.
- Data comes from Yahoo Finance unofficial public endpoints. May occasionally rate-limit.
- This is a **paper trading simulator**, not a real brokerage. No real money, no regulatory compliance, no order routing to exchanges.
- For production you would add: authentication, persistent database (Postgres/Mongo), real broker API (Interactive Brokers, Alpaca, etc.), risk controls, KYC, etc.

## Tech

- Backend: Pure Node.js `http` server (no external deps needed)
- Frontend: React 18 via CDN + Babel standalone
- Market data: Yahoo Finance chart API

Enjoy trading!
