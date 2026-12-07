import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Search, RefreshCw, Star, StarOff, TrendingUp, ShieldAlert, Clock3, Download, Settings2, Activity, Wifi } from 'lucide-react'
import './style.css'

const API = 'https://swingedge15-backend.onrender.com'
const fmt = n => n == null || Number.isNaN(Number(n)) ? '—' : Number(n).toLocaleString('en-IN', {maximumFractionDigits: 2})
const pct = n => n == null ? '—' : `${Number(n)>0?'+':''}${fmt(n)}%`
function App() {
  const [query, setQuery] = useState('')
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [suggestions, setSuggestions] = useState([])
  const [symbol, setSymbol] = useState('RELIANCE')
  const [data, setData] = useState(null)
  const [hourlyData, setHourlyData] = useState(null)
  const [universe, setUniverse] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [auto, setAuto] = useState(true)
  const [intervalSec, setIntervalSec] = useState(60)
  const [fundamentals, setFundamentals] = useState(false)
  const [watchlist, setWatchlist] = useState(() => JSON.parse(localStorage.getItem('se15-watchlist') || '["RELIANCE","HDFCBANK","INFY"]'))
  const [lastUpdated, setLastUpdated] = useState(null)
  const [tab, setTab] = useState('analyze')
  const [scanSymbols, setScanSymbols] = useState('RELIANCE,HDFCBANK,ICICIBANK,INFY,TCS,SBIN,LT')
  const [scanResults, setScanResults] = useState([])
  const [scanErrors, setScanErrors] = useState([])
  const [scanBusy, setScanBusy] = useState(false)
  const [scanFilter, setScanFilter] = useState('all')
  const [showSettings, setShowSettings] = useState(false)
  const [top5, setTop5] = useState([])
  const [top5Busy, setTop5Busy] = useState(false)
  const [top5Meta, setTop5Meta] = useState('')
  const top5PollRef = useRef(0)
  const [btSource, setBtSource] = useState('manual')
  const [btSymbols, setBtSymbols] = useState('')
  const [btSearchQuery, setBtSearchQuery] = useState('')
  const [btSearchSuggestions, setBtSearchSuggestions] = useState([])
  const [btShowSuggestions, setBtShowSuggestions] = useState(false)
  const [btBusy, setBtBusy] = useState(false)
  const [btResult, setBtResult] = useState(null)
  const [btError, setBtError] = useState('')
  const btAutoRunRef = useRef(false)
  const [scoreHistory, setScoreHistory] = useState(() => {
    try { return JSON.parse(localStorage.getItem('swingedge-score-history-v1') || '{}') } catch { return {} }
  })
  const [journal, setJournal] = useState(() => {
    try { return JSON.parse(localStorage.getItem('swingedge-journal-v1') || '[]') } catch { return [] }
  })
  const [journalDraft, setJournalDraft] = useState({symbol:'', score:'', referencePrice:'', entryPrice:'', stopLoss:'', targetPrice:'', quantity:'1', context:null})
  const [journalSearch, setJournalSearch] = useState('')
  const [journalSuggestions, setJournalSuggestions] = useState([])
  const [expandedExitId, setExpandedExitId] = useState(null)

  useEffect(() => {
    fetch(`${API}/universe`).then(r=>r.json()).then(d=>setUniverse(d.symbols||[])).catch(()=>{})
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{})
  }, [])
  
async function load(sym=symbol) {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API}/analyze/${encodeURIComponent(sym)}?fundamentals=${fundamentals}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.detail || 'Unable to load this symbol.');

      setData(body);
      setScoreHistory(current => {
        const prior = current[body.symbol] || [];
        const snapshot = {
          capturedAt: new Date().toISOString(), asOf: body.as_of || null,
          price: body.price, score: body.score, scoreMax: body.score_max || 90,
          signal: body.entry_status || body.signal || 'Not recorded',
          breakdown: body.score_breakdown || [], risks: body.risks || [],
          marketSentiment: body.market_sentiment?.label || 'Unavailable'
        };
        const sameDate = prior.findIndex(item => item.asOf === snapshot.asOf);
        const next = sameDate >= 0
          ? prior.map((item,index) => index === sameDate ? snapshot : item)
          : [...prior, snapshot];
        return {...current, [body.symbol]: next.slice(-90)};
      });
      setSymbol(body.symbol);
      setLastUpdated(new Date());

      try {
        const hourlyRes = await fetch(`${API}/hourly/${encodeURIComponent(body.symbol)}`);
        const hourlyBody = await hourlyRes.json();
        setHourlyData(hourlyRes.ok ? hourlyBody : null);
      } catch (hourlyError) {
        setHourlyData(null);
      }
    } catch(e) {
      setError(`${e.message}. Check that the backend is running and the NSE symbol is correct.`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load('RELIANCE') }, [])
  useEffect(() => {
    if (!auto || tab !== 'analyze') return
    const id = setInterval(() => { if (!loading) load(symbol) }, Math.max(30, intervalSec) * 1000)
    return () => clearInterval(id)
  }, [auto, intervalSec, symbol, fundamentals, tab])
  useEffect(() => {
    const term = query.trim();
    if (tab !== 'analyze' || !showSuggestions || term.length < 3) {
      setSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(API + '/stocks/search?q=' + encodeURIComponent(term), {signal: controller.signal});
        const body = await response.json();
        if (response.ok) setSuggestions(body.results || []);
      } catch (err) {
        if (err.name !== 'AbortError') setSuggestions([]);
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, showSuggestions, tab]);
  useEffect(() => {
    const term = btSearchQuery.trim();
    if (tab !== 'backtest' || btSource !== 'manual' || !btShowSuggestions || term.length < 3) {
      setBtSearchSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(API + '/stocks/search?q=' + encodeURIComponent(term), {signal: controller.signal});
        const body = await response.json();
        if (response.ok) setBtSearchSuggestions(body.results || []);
      } catch (err) {
        if (err.name !== 'AbortError') setBtSearchSuggestions([]);
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [btSearchQuery, btShowSuggestions, btSource, tab]);
  useEffect(() => {
    const term = journalSearch.trim();
    if (tab !== 'journal' || term.length < 3) { setJournalSuggestions([]); return; }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(API + '/stocks/search?q=' + encodeURIComponent(term), {signal: controller.signal});
        const body = await response.json();
        if (response.ok) setJournalSuggestions(body.results || []);
      } catch (err) { if (err.name !== 'AbortError') setJournalSuggestions([]); }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [journalSearch, tab]);
  useEffect(() => { localStorage.setItem('se15-watchlist', JSON.stringify(watchlist)) }, [watchlist])
  useEffect(() => { localStorage.setItem('swingedge-journal-v1', JSON.stringify(journal)) }, [journal])
  useEffect(() => { localStorage.setItem('swingedge-score-history-v1', JSON.stringify(scoreHistory)) }, [scoreHistory])
  const closedJournal = journal.filter(t => t.status === 'Closed' && Number.isFinite(Number(t.entryPrice)) && Number.isFinite(Number(t.exitPrice)))
  const journalWins = closedJournal.filter(t => Number(t.exitPrice) > Number(t.entryPrice))
  const journalPnl = closedJournal.reduce((sum,t) => sum + (Number(t.exitPrice)-Number(t.entryPrice))*Number(t.quantity || 1), 0)
  const journalWinRate = closedJournal.length ? Math.round(journalWins.length / closedJournal.length * 100) : 0
  const resolvedCalls = journal.filter(t => t.callOutcome && t.callOutcome !== 'Active')
  const successfulCalls = resolvedCalls.filter(t => t.callOutcome === 'Target hit')
  const callSuccessRate = resolvedCalls.length ? Math.round(successfulCalls.length / resolvedCalls.length * 100) : 0
  const saved = watchlist.includes(symbol)
  function toggleWatch(s=symbol) { setWatchlist(old => old.includes(s) ? old.filter(x=>x!==s) : [...old,s]) }
  async function scan() {
    const symbols = [...new Set(scanSymbols.split(/[,\s]+/).map(s=>s.trim().toUpperCase().replace('.NS','')).filter(Boolean))].slice(0,50)
    if (!symbols.length) return
    setScanBusy(true); setScanErrors([])
    try {
      const res = await fetch(`${API}/scan`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({symbols,fundamentals})})
      const body = await res.json()
      if (!res.ok) throw new Error(body.detail || 'Scan failed')
      setScanResults(body.results || []); setScanErrors(body.errors || [])
    } catch(e) { setScanErrors([{symbol:'API',error:e.message}]) }
    finally { setScanBusy(false) }
  }
  async function loadTop5(force=false) {
    const runId = ++top5PollRef.current;
    setTop5Busy(true);
    try {
      const res = await fetch(`${API}/top5?limit=50${force ? '&refresh=true' : ''}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.detail || 'Top 5 scan failed');
      if (Array.isArray(body.recommendations)) { setTop5(body.recommendations); setScanResults(body.recommendations); }
      const total = body.total_symbols || 500;
      const scanned = body.scanned_symbols || 0;
      setTop5Meta(body.running ? `Scanning ${scanned} of ${total} stocks · ${body.qualified_candidates || 0} qualifying candidates so far` : `${scanned} stocks scanned · ${body.qualified_candidates || 0} qualified · Updated ${body.as_of ? new Date(body.as_of).toLocaleString() : 'just now'}`);
      let state = body;
      while (state.running && top5PollRef.current === runId) {
        await new Promise(resolve => setTimeout(resolve, 2500));
        const statusRes = await fetch(`${API}/top5/status`);
        const next = await statusRes.json();
        if (!statusRes.ok) throw new Error(next.detail || 'Unable to check scan progress');
        state = next;
        if (Array.isArray(state.recommendations)) { setTop5(state.recommendations); setScanResults(state.recommendations); }
        const done = state.scanned_symbols || 0;
        const count = state.total_symbols || total;
        setTop5Meta(state.running ? `Scanning ${done} of ${count} stocks · ${state.qualified_candidates || 0} qualifying candidates so far` : `${done} stocks scanned · ${state.qualified_candidates || 0} qualified · Updated ${state.as_of ? new Date(state.as_of).toLocaleString() : 'just now'}`);
      }
      if (state.errors?.length && top5PollRef.current === runId) setTop5Meta(old => `${old} · ${state.errors.length} data-source errors`);
    } catch(e) {
      if (top5PollRef.current === runId) setTop5Meta(`Scan status: ${e.message}`);
    } finally {
      if (top5PollRef.current === runId) setTop5Busy(false);
    }
  }
  async function runBacktest() {
    const symbols = btSource === 'top20'
      ? [...new Set([...scanResults].sort((a,b)=>Number(b.score??-1)-Number(a.score??-1)).slice(0,20).map(item=>item.symbol))]
      : [...new Set(btSymbols.split(/[,\s]+/).map(s=>s.trim().toUpperCase().replace('.NS','')).filter(Boolean))].slice(0,30);
    if (!symbols.length) {
      if (btSource === 'top20') {
        setBtError(top5Busy ? 'Top 20 scan is still running. Please wait for it to finish.' : 'No Top 20 stocks are loaded. Open Top 20 and refresh the scan, or choose stocks manually.');
        if (!top5Busy) loadTop5(true);
      } else {
        setBtError('Add at least one stock first. Type CIPLA and tap Add ticker, or select a search suggestion.');
      }
      return;
    }
    setBtBusy(true); setBtError(''); setBtResult(null);
    try {
      const res = await fetch(`${API}/backtest`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({symbols,period:'5y',target_pct:10,horizon_sessions:15,min_score:80,round_trip_cost_bps:30})});
      const body = await res.json(); if (!res.ok) throw new Error(body.detail || 'Backtest failed'); setBtResult(body);
    } catch(e) { setBtError(e.message); } finally { setBtBusy(false); }
  }
  useEffect(() => {
    if (tab === 'top5' || tab === 'journal' || tab === 'scan' || tab === 'backtest') {
      if (!top5.length) loadTop5();
    } else top5PollRef.current += 1;
    return () => { top5PollRef.current += 1; };
  }, [tab]);
  useEffect(() => {
    if (tab !== 'backtest' || btSource !== 'top20') {
      btAutoRunRef.current = false;
      return;
    }
    if (top5Busy || btBusy || btResult || btAutoRunRef.current) return;
    const readySymbols = [...new Set([...scanResults]
      .sort((a,b)=>Number(b.score??-1)-Number(a.score??-1))
      .slice(0,20).map(item=>item.symbol).filter(Boolean))];
    if (!readySymbols.length) return;
    btAutoRunRef.current = true;
    setBtError('');
    runBacktest();
  }, [tab, btSource, top5Busy, btBusy, btResult, btError, scanResults]);

  const localToday = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }
  function getJournalRecord(stock) {
    const recommendationDate = (stock.as_of || localToday()).slice(0,10);
    return journal.find(t => t.symbol === stock.symbol && t.recommendationDate === recommendationDate);
  }
  function recordTop5Decision(stock, bought) {
    const recommendationDate = (stock.as_of || localToday()).slice(0,10);
    const existing = journal.find(t => t.symbol === stock.symbol && t.recommendationDate === recommendationDate);
    if (existing) {
      updateJournal(existing.id, {bought, status: bought ? 'Awaiting entry' : 'Not bought'});
      return;
    }
    const snapshot = {
      signal: stock.entry_status || stock.signal || 'Not recorded',
      asOf: stock.as_of || null,
      dataSource: stock.data_source || null,
      scoreMax: stock.score_max || 90,
      scoreBreakdown: Array.isArray(stock.score_breakdown) ? stock.score_breakdown : [],
      marketSentiment: stock.market_sentiment || null
    };
    setJournal(current => [{
      id: `top5-${stock.symbol}-${recommendationDate}`,
      symbol: stock.symbol, recommendationDate, date: new Date().toISOString(),
      score: Number(stock.score) || null, referencePrice: Number(stock.price) || null,
      stopLoss: Number(stock.indicative_stop) || null,
      targetPrice: Number(stock.target_10pct) || null,
      recommendationSnapshot: snapshot,
      bought, status: bought ? 'Awaiting entry' : 'Not bought',
      entryPrice:'', entryDate:'', quantity:'', exitPrice:'', exitDate:''
    }, ...current]);
  }
  function addManualJournalStock(stock) {
    const raw = (typeof stock === 'string' ? stock : stock.symbol || '').trim();
    const knownSymbols = {'CHOICE INTERNATIONAL':'CHOICEIN','CHOICE INTERNATIONAL LIMITED':'CHOICEIN'};
    const sym = (knownSymbols[raw.toUpperCase()] || raw).toUpperCase().replace('.NS','');
    if (!sym) return;
    if (journal.some(t=>t.symbol===sym && t.status!=='Closed')) { setJournalSearch(''); setJournalSuggestions([]); return; }
    const today = localToday();
    setJournal(current=>[{
      id:`manual-${sym}-${Date.now()}`, symbol:sym, recommendationDate:today,
      date:new Date().toISOString(), score:null, referencePrice:null, stopLoss:null,
      targetPrice:null, recommendationSnapshot:{signal:'Manually added to journal'},
      bought:true, status:'Awaiting entry', entryPrice:'', entryDate:'', quantity:'',
      exitPrice:'', exitDate:'', manual:true
    },...current]);
    setJournalSearch(''); setJournalSuggestions([]);
  }
  function updateJournal(id, patch) {
    setJournal(current => current.map(t => t.id === id ? {...t, ...patch} : t));
  }
  function tradingDaysBetween(start, end) {
    if (!start || !end || end < start) return null;
    const d = new Date(start + 'T12:00:00');
    const last = new Date(end + 'T12:00:00');
    let count = 0;
    while (d <= last) {
      const day = d.getDay();
      if (day !== 0 && day !== 6) count++;
      d.setDate(d.getDate()+1);
    }
    return count;
  }
  function closeJournalTrade(trade) {
    const entry = Number(trade.entryPrice), exit = Number(trade.exitPrice);
    if (!(entry > 0) || !(exit > 0) || !trade.entryDate || !trade.exitDate || trade.exitDate < trade.entryDate) return;
    updateJournal(trade.id, {status:'Closed', closedAt:new Date().toISOString()});
  }
  function exportCSV() {
    const rows = scanResults.map(r=>[r.symbol,r.price,r.score,r.signal,r.target_10pct,r.indicative_stop,r.rsi14,r.return_20d_pct].join(','))
    const blob = new Blob([['Symbol,Price,Score,Signal,10% Target,Indicative Stop,RSI14,20D Return %',...rows].join('\\n')], {type:'text/csv'})
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href=url; a.download='swingedge-scan.csv'; a.click(); URL.revokeObjectURL(url)
  }
  return <div className="app-shell">
    <header className="topbar">
      <div className="brand-mark" aria-label="SwingEdge logo"><svg viewBox="0 0 40 40" role="img" aria-hidden="true"><path d="M29 11.5C26.8 8.9 23.7 7.5 19.7 7.5c-5.4 0-9.2 2.8-9.2 7 0 4.1 3.4 5.7 9.4 6.8 6.2 1.1 9.4 2.7 9.4 6.8 0 4.6-4.1 7.5-10 7.5-4.2 0-7.8-1.5-10.2-4.4" fill="none" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round"/></svg></div>
      <div className="brand"><b>SwingEdge</b></div>
      <button className="icon-btn" onClick={()=>setShowSettings(v=>!v)} aria-label="Settings"><Settings2 size={20}/></button>
    </header>
    {showSettings && <section className="settings panel">
      <div className="section-title">Refresh & data</div>
      <label className="toggle-row"><span>Auto-refresh screen</span><input type="checkbox" checked={auto} onChange={e=>setAuto(e.target.checked)}/></label>
      <label className="field-label">Refresh interval <select value={intervalSec} onChange={e=>setIntervalSec(Number(e.target.value))}><option value="30">30 seconds</option><option value="60">60 seconds</option><option value="120">2 minutes</option><option value="300">5 minutes</option></select></label>
      <label className="toggle-row"><span>Include fundamentals (slower)</span><input type="checkbox" checked={fundamentals} onChange={e=>setFundamentals(e.target.checked)}/></label>
      <p className="muted tiny">Refresh frequency is not the same as data freshness. This free source uses daily candles and does not provide guaranteed millisecond/live exchange data.</p>
    </section>}
    <main>
      <section className="hero hero-compact">
        <h1>Find your next<br/><em>trading opportunity.</em></h1>
        <p>Research-driven stock analysis and trading opportunities across the Nifty 500.</p>
      </section>
      <nav className="tabs"><button className={tab==='top5'?'active':''} onClick={()=>setTab('top5')}>Top 5</button><button className={tab==='analyze'?'active':''} onClick={()=>setTab('analyze')}>Analyze</button><button className={tab==='scan'?'active':''} onClick={()=>setTab('scan')}>Top 20</button><button className={tab==='backtest'?'active':''} onClick={()=>setTab('backtest')}>Backtest</button><button className={tab==='journal'?'active':''} onClick={()=>setTab('journal')}>Journal</button><button className={tab==='watchlist'?'active':''} onClick={()=>setTab('watchlist')}>Saved <span className="count">{watchlist.length}</span></button></nav>
      {tab==='top5' && <section className="panel">
        <div className="section-title">Top 5 opportunities</div>
        <button className="primary-btn full" onClick={()=>loadTop5(true)} disabled={top5Busy}>{top5Busy?<><RefreshCw className="spin" size={16}/> Updating shortlist…</>:<><Activity size={16}/> Refresh shortlist</>}</button>
        {top5Meta && <p className="muted tiny">{top5Meta}</p>}
        {top5.length===0 && !top5Busy && <p className="muted">No qualifying candidates returned. This is preferable to forcing weak trades.</p>}
        <div className="result-list">{top5.slice(0,5).map((r,i)=><button className="result-row" key={r.symbol} onClick={()=>{setTab('analyze');setQuery(r.symbol);load(r.symbol)}}><span className="result-symbol">{i+1}. {r.symbol}<small>{r.historical_probability_available?`OOS target hit rate ${r.historical_validation.target_hit_rate_pct}% · n=${r.historical_validation.trades}`:'Historical probability not validated'}</small></span><span className="result-metrics"><b>₹{fmt(r.price)}</b><small>Target ₹{fmt(r.target_10pct)}</small></span><span className={`score ${r.score>=68?'good':'mid'}`}>{r.score}</span></button>)}</div>
      </section>}
      {tab==='backtest' && <section className="panel backtest-panel">
        <div className="backtest-head">
          <div><div className="section-title">Backtest</div><p className="muted tiny">Test the existing SwingEdge entry rules against five years of daily prices.</p></div>
          <span className="pill">5Y</span>
        </div>
        <div className="backtest-controls">
          <label className="field-label">Stock universe</label>
          <select className="field-select" value={btSource} onChange={e=>{setBtSource(e.target.value);setBtResult(null);setBtError('');setBtShowSuggestions(false);setBtSearchSuggestions([]);btAutoRunRef.current=false}}>
            <option value="top20">Top 20 shortlist</option>
            <option value="manual">Choose stocks</option>
          </select>
          {btSource==='top20'
            ? <p className="muted tiny">{top5Busy ? 'Top 20 scan in progress. Backtest will be available when it finishes.' : scanResults.length ? 'Uses the 20 highest-scoring stocks from the latest completed scan.' : 'No shortlist loaded yet. Open Top 20 and refresh the scan, or choose stocks manually.'}</p>
            : <><div className="search-wrap backtest-search">
                <div className="search-box"><Search size={17}/><input value={btSearchQuery} onChange={e=>{setBtSearchQuery(e.target.value);setBtShowSuggestions(true)}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();const exact=btSearchSuggestions.find(x=>x.symbol.toUpperCase()===btSearchQuery.trim().toUpperCase());if(exact){setBtSymbols(old=>[...new Set([...old.split(',').map(x=>x.trim()).filter(Boolean),exact.symbol])].join(','));setBtSearchQuery('');setBtShowSuggestions(false);setBtSearchSuggestions([])}else if(/^[A-Z0-9&.-]{2,20}$/i.test(btSearchQuery.trim())){setBtSymbols(old=>[...new Set([...old.split(',').map(x=>x.trim()).filter(Boolean),btSearchQuery.trim().toUpperCase().replace('.NS','')])].join(','));setBtSearchQuery('');setBtShowSuggestions(false)}}}} placeholder="Search company or type ticker, e.g. CIPLA"/></div>
                {btShowSuggestions && btSearchSuggestions.length>0 && <div className="suggestions">{btSearchSuggestions.map(item=><button key={item.symbol} onClick={()=>{setBtSymbols(old=>[...new Set([...old.split(',').map(x=>x.trim()).filter(Boolean),item.symbol])].join(','));setBtSearchQuery('');setBtShowSuggestions(false);setBtSearchSuggestions([]);setBtResult(null);setBtError('')}}><span className="suggestion-name">{item.name}</span><span className="suggestion-ticker">{item.symbol} · NSE</span></button>)}</div>}
              </div>
              <div className="backtest-add-row"><span className="muted tiny">Add a ticker directly if it doesn't appear.</span><button className="secondary-btn" disabled={!btSearchQuery.trim()} onClick={()=>{const s=btSearchQuery.trim().toUpperCase().replace('.NS','');if(/^[A-Z0-9&.-]{2,20}$/.test(s)){setBtSymbols(old=>[...new Set([...old.split(',').map(x=>x.trim()).filter(Boolean),s])].join(','));setBtSearchQuery('');setBtShowSuggestions(false);setBtSearchSuggestions([]);setBtResult(null);setBtError('')}}}>Add ticker</button></div>
              <div className="bt-selected-list">{btSymbols.split(',').map(x=>x.trim()).filter(Boolean).map(sym=><button type="button" className="pill" key={sym} onClick={()=>{setBtSymbols(old=>old.split(',').map(x=>x.trim()).filter(x=>x && x!==sym).join(','));setBtResult(null)}}>{sym} ×</button>)}</div>
            </>}
        </div>
        <div className="backtest-ruleline"><span>Entry score ≥80/90</span><span>10% target</span><span>2× ATR stop</span><span>15 sessions</span></div>
        <button className="primary-btn full backtest-run" onClick={runBacktest} disabled={btBusy || (btSource==='manual' && !btSymbols.trim())}>{btBusy?<><RefreshCw className="spin" size={16}/> Testing historical data…</>:<><Activity size={16}/> Run 5-year backtest</>}</button>
        {btError && <div className="backtest-message error-inline">{btError}</div>}
        {btBusy && <p className="muted tiny backtest-progress">Fetching five years of daily prices and applying the existing entry filters. This may take a little time.</p>}
        {btResult && <>
          <div className="backtest-results-head"><div className="section-title">Out-of-sample performance</div><span className="muted tiny">Final 30% · unseen period</span></div>
          <div className="backtest-metrics">
            {[
              ['Trades',btResult.portfolio_summary?.trades??0],
              ['Win rate',btResult.portfolio_summary?.win_rate_pct==null?'—':btResult.portfolio_summary.win_rate_pct+'%'],
              ['Target hit',btResult.portfolio_summary?.target_hit_rate_pct==null?'—':btResult.portfolio_summary.target_hit_rate_pct+'%'],
              ['Avg return / trade',btResult.portfolio_summary?.avg_net_return_pct==null?'—':btResult.portfolio_summary.avg_net_return_pct+'%'],
              ['Profit factor',btResult.portfolio_summary?.profit_factor??'—'],
              ['95% hit-rate range',btResult.portfolio_summary?.target_hit_rate_95ci_pct?.map(x=>x+'%').join('–')||'—']
            ].map(([k,v])=><div className="metric" key={k}><span>{k}</span><b>{v}</b></div>)}
          </div>
          {(!btResult.results?.length && btResult.errors?.length>0) && <div className="backtest-message error-inline">Historical data could not be retrieved for the selected stock. See the data error below.</div>}
          {btResult.portfolio_summary?.trades===0 && <div className="backtest-message muted">No qualifying entries were found in the out-of-sample period. This is a valid result: the rules did not produce a qualifying setup in that sample.</div>}
          {btResult.results?.length>0 && <><div className="section-title backtest-stock-title">Stock-level results</div><div className="backtest-stock-list">{btResult.results.map(r=><div className="backtest-stock-row" key={r.symbol}><b>{r.symbol}</b><div><span>Full period</span><strong>{r.full_period?.trades??0} trades · {r.full_period?.avg_net_return_pct==null?'—':r.full_period.avg_net_return_pct+'% avg'}</strong></div><div><span>Out of sample</span><strong>{r.out_of_sample?.trades??0} trades · {r.out_of_sample?.target_hit_rate_pct==null?'—':r.out_of_sample.target_hit_rate_pct+'% target hit'}</strong></div></div>)}</div></>}
          {btResult.errors?.map(e=><p className="error-inline" key={e.symbol}>{e.symbol}: {e.error}</p>)}
          <p className="muted tiny backtest-foot">{btResult.validation} Portfolio returns are not calculated; overlapping trades are not independent. Current shortlist testing can have survivorship bias.</p>
        </>}
      </section>}
      {tab==='journal' && <section className="panel journal-panel">
        <div className="journal-intro">
          <div><div className="section-title">Top 5 trade tracker</div><p className="muted tiny">Track whether you acted on each recommendation. Your trade details stay separate from the reference price.</p></div>
          <span className="pill">Device saved</span>
        </div>
        <div className="metrics-grid journal-stats">
          <div className="metric"><span>Bought</span><b>{journal.filter(t=>t.bought && t.status!=='Closed').length}</b></div>
          <div className="metric"><span>Closed trades</span><b>{closedJournal.length}</b></div>
          <div className="metric"><span>Win rate</span><b>{closedJournal.length ? `${journalWinRate}%` : '—'}</b></div>
          <div className="metric"><span>Realised P&amp;L</span><b className={journalPnl>=0?'positive':'negative'}>₹{fmt(journalPnl)}</b></div>
        </div>
        <div className="journal-manual-add">
          <div className="section-title">Track another stock</div>
          <p className="muted tiny">Add any NSE-listed stock, even if it is not in today's Top 5. If it doesn't appear in search, enter its NSE ticker (Choice International: CHOICEIN).</p>
          <div className="journal-search-wrap">
            <input value={journalSearch} onChange={e=>setJournalSearch(e.target.value)} placeholder="Search company or NSE ticker (e.g. CHOICEIN)" onKeyDown={e=>{if(e.key==='Enter' && journalSuggestions.length) addManualJournalStock(journalSuggestions[0]);}}/>
            <button className="secondary-btn" onClick={()=>addManualJournalStock(journalSearch)}>Add stock</button>
            {journalSuggestions.length>0 && <div className="journal-suggestions">{journalSuggestions.map(item=><button key={item.symbol} onClick={()=>addManualJournalStock(item)}><span>{item.name}</span><small>{item.symbol} · NSE</small></button>)}</div>}
          </div>
        </div>
        <div className="section-title journal-list-title">Today's Top 5 recommendations <span className="pill">{Math.min(top5.length,5)} stocks</span></div>
        {top5Meta && <p className="muted tiny">{top5Meta}</p>}
        {top5Busy && top5.length===0 && <p className="muted">Loading the latest Top 5 list…</p>}
        {!top5Busy && top5.length===0 && <p className="muted">No Top 5 recommendations are available yet. Open Top 5 and refresh the shortlist.</p>}
        <div className="journal-top5-list">
          {[...top5.slice(0,5), ...journal.filter(t=>!top5.some(s=>s.symbol===t.symbol)).map(t=>({symbol:t.symbol,score:t.score,price:t.referencePrice,as_of:t.recommendationDate,manual:true}))].map((stock,index)=>{
            const record=getJournalRecord(stock);
            return <article className="journal-stock-card" key={stock.symbol}>
              <div className="journal-stock-head">
                <div className="journal-stock-identity"><span className="journal-rank">{String(index+1).padStart(2,'0')}</span><div><b>{stock.symbol}</b><small>Score {stock.score ?? '—'} / 90 · Ref ₹{fmt(stock.price)}</small></div></div>
                <span className="journal-signal">{stock.entry_ready ? 'Entry filters met' : 'Watch'}</span>
              </div>
              {!record ? <div className="journal-question">
                <b>Did you buy this stock?</b>
                <div className="journal-actions">
                  <button className="primary-btn" onClick={()=>recordTop5Decision(stock,true)}>Yes, I bought</button>
                  <button className="secondary-btn" onClick={()=>recordTop5Decision(stock,false)}>No, not bought</button>
                </div>
              </div> : record.status==='Not bought' ? <div className="journal-state-row"><span className="journal-not-bought">Not bought</span><button className="text-btn" onClick={()=>updateJournal(record.id,{bought:true,status:'Awaiting entry'})}>I bought it later</button></div>
              : record.status==='Closed' ? <div className="journal-result">
                <div className="journal-result-main"><span>Realised return</span><b className={Number(record.exitPrice)>=Number(record.entryPrice)?'positive':'negative'}>{pct((Number(record.exitPrice)/Number(record.entryPrice)-1)*100)}</b></div>
                <div className="journal-result-grid"><span>Profit / loss <b className={Number(record.exitPrice)>=Number(record.entryPrice)?'positive':'negative'}>₹{fmt((Number(record.exitPrice)-Number(record.entryPrice))*Number(record.quantity||0))}</b></span><span>Holding period <b>{tradingDaysBetween(record.entryDate,record.exitDate)} trading days</b></span><span>Buy date <b>{record.entryDate}</b></span><span>Exit date <b>{record.exitDate}</b></span></div>
              </div> : <div className="journal-entry-form">
                {record.status==='Awaiting entry' ? <>
                  <div className="journal-step-label"><span>YOUR POSITION</span><span className="journal-bought">Bought · Entry pending</span></div>
                  <div className="journal-form-grid">
                    <label>Buy price (₹)<input type="number" min="0" step="0.05" value={record.entryPrice ?? ''} onChange={e=>updateJournal(record.id,{entryPrice:e.target.value})} placeholder="Actual buy price"/></label>
                    <label>Quantity<input type="number" min="1" step="1" value={record.quantity ?? ''} onChange={e=>updateJournal(record.id,{quantity:e.target.value})} placeholder="Shares"/></label>
                    <label className="journal-date-field">Entry date<input type="date" value={record.entryDate || ''} max={localToday()} onChange={e=>updateJournal(record.id,{entryDate:e.target.value})}/></label>
                  </div>
                  <button className="primary-btn full" disabled={!(Number(record.entryPrice)>0)||!(Number(record.quantity)>0)||!record.entryDate} onClick={()=>updateJournal(record.id,{status:'Open'})}>Save buy details</button>
                </> : <>
                  <div className="journal-open-position">
                    <div><span>BUY PRICE</span><b>₹{fmt(record.entryPrice)}</b></div>
                    <div><span>QUANTITY</span><b>{fmt(record.quantity)}</b></div>
                    <div><span>ENTRY DATE</span><b>{record.entryDate}</b></div>
                  </div>
                  <button className="secondary-btn full journal-exit-toggle" onClick={()=>setExpandedExitId(expandedExitId===record.id?null:record.id)}>{expandedExitId===record.id ? 'Hide exit details' : '＋ Add exit details'}</button>
                  {expandedExitId===record.id && <div className="journal-exit-editor">
                    <div className="journal-step-label journal-exit-label"><span>EXIT DETAILS</span><span>Update when you sell</span></div>
                    <div className="journal-form-grid">
                      <label>Exit price (₹)<input type="number" min="0" step="0.05" value={record.exitPrice ?? ''} onChange={e=>updateJournal(record.id,{exitPrice:e.target.value})} placeholder="Actual sell price"/></label>
                      <label className="journal-date-field">Exit date<input type="date" value={record.exitDate || ''} min={record.entryDate || undefined} max={localToday()} onChange={e=>updateJournal(record.id,{exitDate:e.target.value})}/></label>
                    </div>
                    <button className="primary-btn full" disabled={!(Number(record.exitPrice)>0)||!record.exitDate||record.exitDate<record.entryDate} onClick={()=>closeJournalTrade(record)}>Record exit &amp; calculate return</button>
                  </div>}
                </>}
              </div>}
            </article>
          })}
        </div>

        <p className="muted tiny journal-footnote">Trading days count weekdays between entry and exit; NSE market holidays are not deducted. Journal data is saved in this browser on this device.</p>
      </section>}
      {tab==='analyze' && <>
        <section className="search-wrap">
          <div className="search-box"><Search size={19}/><input value={query} onChange={e=>{setQuery(e.target.value);setShowSuggestions(true)}} onKeyDown={e=>{if(e.key==='Enter'){setShowSuggestions(false);load(query||symbol)}}} placeholder="Company name or ticker (type 3 letters)"/><button onClick={()=>{setShowSuggestions(false);load(query||symbol)}} disabled={loading}>{loading?'…':'Go'}</button></div>
          {showSuggestions && suggestions.length>0 && <div className="suggestions">{suggestions.map(item=><button key={item.symbol} onClick={()=>{setQuery(item.symbol);setShowSuggestions(false);setSuggestions([]);load(item.symbol)}}><span className="suggestion-name">{item.name}</span><span className="suggestion-ticker">{item.symbol} · NSE</span></button>)}</div>}
        </section>
        {error && <div className="error-box">{error}</div>}
        {data && <StockCard data={data} history={scoreHistory[data.symbol] || []} saved={watchlist.includes(data.symbol)} toggleWatch={()=>toggleWatch(data.symbol)} loading={loading} refresh={()=>load(data.symbol)} lastUpdated={lastUpdated}/>}

{hourlyData && <section className="panel">
  <h3>Hourly Trend · {hourlyData.symbol}</h3>
  <div className="metrics-grid">
    <div className="metric">
      <span>Hourly Price</span>
      <strong>₹{hourlyData.last_price}</strong>
    </div>
    <div className="metric">
      <span>Hourly Trend</span>
      <strong>{hourlyData.hourly_trend}</strong>
    </div>
  </div>
  <p className="muted">
    Latest hourly data: {new Date(hourlyData.as_of).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata'
    })} IST
  </p>
  <p className="muted">
    Market status: {['Saturday', 'Sunday'].includes(
      new Date().toLocaleDateString('en-IN', {
        timeZone: 'Asia/Kolkata',
        weekday: 'long'
      })
    ) ? 'Market closed — showing latest available session data.' : 'Check timestamp; data may be delayed.'}
  </p>
  <p className="muted">Hourly data may be delayed.</p>
</section>}


      </>}
      {tab==='scan' && <section className="panel top20-panel">
        <div className="top20-heading">
          <div><div className="section-title">Top 20 stocks</div><p className="muted tiny">Nifty 500 · Ranked by existing technical score</p></div>
          <button className="top20-refresh" onClick={()=>loadTop5(true)} disabled={top5Busy} aria-label="Refresh Top 20"><RefreshCw size={16} className={top5Busy?'spin':''}/></button>
        </div>
        {top5Meta && <p className="top20-updated muted">{top5Meta}</p>}
        {(() => {
          const ranked = [...scanResults].sort((a,b) => Number(b.score ?? -1) - Number(a.score ?? -1)).slice(0,20);
          return ranked.length===0
            ? <p className="muted tiny">{top5Busy?'Loading ranked stocks…':'No ranked stocks available yet. Refresh to update.'}</p>
            : <div className="top20-table">
              <div className="top20-table-head"><span>STOCK</span><span>SCORE</span><span>ACTION</span></div>
              {ranked.map((r,i)=>{
                const rawStatus = String(r.entry_status || r.signal || '').toUpperCase();
                const action = r.entry_ready || rawStatus.includes('ENTRY CONDITIONS MET') ? 'ENTER'
                  : rawStatus.includes('NO TRADE') ? 'AVOID'
                  : rawStatus.includes('KEEP ON RADAR') ? 'RADAR'
                  : 'WAIT';
                return <button className="top20-row" key={r.symbol} onClick={()=>{setTab('analyze');setQuery(r.symbol);load(r.symbol)}}>
                  <span className="top20-stock"><b>{r.symbol}</b><small>₹{fmt(r.price)}</small></span>
                  <span className={`top20-score ${Number(r.score)>=80?'good':'mid'}`}>{fmt(r.score)}<small>/90</small></span>
                  <span className={`top20-action ${action.toLowerCase()}`}>{action}</span>
                </button>;
              })}
            </div>;
        })()}
        <p className="top20-foot muted">Score is out of 90. Select any stock to view its detailed analysis. A high score does not by itself confirm an entry.</p>
      </section>}
      
      {tab==='watchlist' && <section className="panel"><div className="section-title">Your watchlist</div><p className="muted">Saved on this device.</p>{watchlist.length===0?<p className="muted">No saved stocks yet. Add one from Analyze.</p>:watchlist.map(s=><div className="watch-row" key={s}><button onClick={()=>{setTab('analyze');setQuery(s);load(s)}}><b>{s}</b><small>Open analysis</small></button><button className="icon-btn" onClick={()=>toggleWatch(s)} aria-label={`Remove ${s}`}><StarOff size={17}/></button></div>)}</section>}
      <section className="disclaimer"><ShieldAlert size={15}/><p>Research only. Targets are reference levels, not forecasts. Verify price, liquidity and news before trading.</p></section>
    </main>
    <footer><span><Wifi size={13}/> Daily data · May be delayed</span><span>{lastUpdated ? `Updated ${lastUpdated.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}` : 'Awaiting data'}</span></footer>
  </div>
}
function StockCard({data:d,history=[],saved,toggleWatch,loading,refresh,lastUpdated}) {
  const chart = d.chart || []
  const min = Math.min(...chart.map(x=>x.close)), max=Math.max(...chart.map(x=>x.close))
  const points = chart.map((p,i)=>`${i/(chart.length-1||1)*100},${96-(p.close-min)/(max-min||1)*84}`).join(' ')
  return <section className="stock-card">
    <div className="stock-heading"><div><div className="symbol-line"><h2>{d.symbol}</h2><button className={`star-btn ${saved?'saved':''}`} onClick={toggleWatch}>{saved?<Star size={18} fill="currentColor"/>:<Star size={18}/>}</button></div><span className="muted tiny">NSE · Daily candles · As of {d.as_of}</span></div><button className="refresh-btn" onClick={refresh} disabled={loading}><RefreshCw size={16} className={loading?'spin':''}/></button></div>
    <div className="price-line"><strong>₹{fmt(d.price)}</strong><span className={d.change_pct>=0?'positive':'negative'}>{pct(d.change_pct)} today</span></div>
    <div className="chart-wrap"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><defs><linearGradient id="fade" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#55e4a5" stopOpacity=".25"/><stop offset="100%" stopColor="#55e4a5" stopOpacity="0"/></linearGradient></defs><polygon points={`0,100 ${points} 100,100`} fill="url(#fade)"/><polyline points={points} fill="none" stroke="#55e4a5" strokeWidth="1.6" vectorEffect="non-scaling-stroke"/></svg><div className="chart-labels"><span>90 trading days</span><span>Latest close</span></div></div>
    <div className={`signal-box ${d.entry_ready ? 'signal-enter' : d.score >= 50 ? 'signal-radar' : 'signal-no-trade'}`}>
      <div className="signal-copy">
        <span className="muted tiny">RULE-BASED SCORE</span>
        <div className="signal-title">{d.entry_ready ? 'ENTRY READY' : 'WAIT'}</div>
        <small>{d.entry_ready ? 'Filters passed' : ((d.entry_warnings || [])[0] || 'Entry filters pending')}</small>
      </div>
      <div className={`score-ring ${d.entry_ready ? 'good' : d.score >= 50 ? 'mid' : 'bad'}`}>
        <b>{d.score}</b><small>/90</small>
      </div>
    </div>
    <section className="panel decision-guidance-panel decision-compact">
      <div className="decision-compact-head">
        <div className="section-title">Entry plan</div>
        <span className={d.entry_ready ? 'pill positive-pill' : 'pill'}>{d.entry_ready ? 'ENTRY FILTERS MET' : 'WAIT'}</span>
      </div>
      <div className="decision-levels">
        <div><span>Entry reference</span><b>₹{fmt(d.reward_risk_details?.reference_entry ?? d.price)}</b></div>
        <div><span>Stop-loss</span><b>₹{fmt(d.reward_risk_details?.stop_loss ?? d.indicative_stop)}</b></div>
        <div><span>10% target</span><b>₹{fmt(d.reward_risk_details?.target_price ?? d.target_10pct)}</b></div>
        <div><span>Reward : risk</span><b>{d.reward_risk == null ? '—' : fmt(d.reward_risk) + ' : 1'}</b></div>
      </div>
      {!d.entry_ready && <div className="decision-blockers"><b>Why wait?</b><span>{(d.entry_checklist || []).filter(item => !item.passed).slice(0,3).map(item => item.condition).join(' · ') || (d.score < 80 ? 'Score below the existing 80-point entry threshold' : 'Entry confirmation is incomplete')}</span></div>}
      <p className="muted tiny decision-footnote">Indicative levels from daily data, not live order prices. Existing score and entry rules are unchanged.</p>
    </section>
    {history.length > 0 && <section className="panel score-history-panel">
      <div className="section-title">Score history <span className="pill">{history.length} recorded days</span></div>
      {history.length > 1 && <div className="metrics-grid">
        <div className="metric"><span>Previous score</span><b>{history[history.length-2].score}/{history[history.length-2].scoreMax}</b></div>
        <div className="metric"><span>Score movement</span><b className={d.score >= history[history.length-2].score ? 'positive' : 'negative'}>{d.score-history[history.length-2].score > 0 ? '+' : ''}{d.score-history[history.length-2].score} pts</b></div>
      </div>}
      {history.length > 1 && (() => {
        const previous = history[history.length-2];
        const before = new Map((previous.breakdown || []).map(item => [item.name, item.passed]));
        const changed = (d.score_breakdown || []).filter(item => before.has(item.name) && before.get(item.name) !== item.passed);
        return <div className="score-change-notes">
          <b>What changed since {previous.asOf || 'the previous snapshot'}</b>
          {changed.length ? changed.map(item=><small key={item.name}>{item.passed ? 'Improved: ' : 'Weakened: '}{item.name}</small>) : <small>No technical checklist changes versus the previous recorded day.</small>}
        </div>;
      })()}
      <div className="score-history-list">{history.slice(-10).reverse().map((item,index)=><div className="score-history-row" key={item.asOf || item.capturedAt}>
        <div className="history-primary"><span>{item.asOf || new Date(item.capturedAt).toLocaleDateString('en-IN')}</span><b>{item.score}<small>/{item.scoreMax}</small></b></div>
        <div className="history-secondary"><strong>{item.signal}</strong><span>₹{fmt(item.price)} <i>·</i> Market {item.marketSentiment}</span></div>
      </div>)}</div>
      <p className="muted tiny">One snapshot per trading date. Same-day refreshes update that day's record. History is stored in this browser on this device.</p>
    </section>}
    {Array.isArray(d.score_breakdown) && d.score_breakdown.length > 0 && <div className="panel score-breakdown-panel">
      <div className="section-title">Technical score breakdown <span className="pill">Existing rules · unchanged</span></div>
      <div className="score-breakdown-grid">{d.score_breakdown.map((item,i)=><div className="score-rule-row" key={i}>
        <span className={item.passed ? 'positive' : 'muted'}>{item.passed ? '✓' : '–'}</span>
        <div><b>{item.name}</b><small>{item.status}</small></div>
        <strong>{item.points_earned}<small>/{item.points_possible}</small></strong>
      </div>)}</div>
      <p className="muted tiny">This explains the current technical score; it does not change the existing score weights or entry conditions.</p>
    </div>}
    <div className="target-grid"><div><span>10% target</span><b>₹{fmt(d.target_10pct)}</b><small>Not a forecast</small></div><div><span>Indicative stop</span><b>₹{fmt(d.indicative_stop)}</b><small>ATR-based reference</small></div><div><span>Reward / risk</span><b>{d.reward_risk==null?'—':`${fmt(d.reward_risk)}x`}</b><small>Before costs/slippage</small></div></div>
    <div className="section-title">Momentum & trend</div>
    <div className="metrics-grid">{[['RSI (14)',fmt(d.rsi14)],['ADX (14)',fmt(d.adx14)],['MACD',fmt(d.macd)],['Rel. volume',d.relative_volume==null?'—':`${fmt(d.relative_volume)}x`],['5-day return',pct(d.return_5d_pct)],['20-day return',pct(d.return_20d_pct)],['SMA 20',fmt(d.sma20)],['SMA 50',fmt(d.sma50)],['SMA 200',fmt(d.sma200)],['ATR (14)',fmt(d.atr14)]].map(([k,v])=><div className="metric" key={k}><span>{k}</span><b>{v}</b></div>)}</div>
    {d.fundamentals && <><div className="section-title">Fundamentals <span className="pill">Yahoo data</span></div><div className="metrics-grid">{[['Market cap',d.fundamentals.market_cap?`₹${fmt(d.fundamentals.market_cap/1e7)} Cr`:'—'],['Trailing P/E',fmt(d.fundamentals.trailing_pe)],['Forward P/E',fmt(d.fundamentals.forward_pe)],['ROE',d.fundamentals.roe==null?'—':pct(d.fundamentals.roe*100)],['Profit margin',d.fundamentals.profit_margin==null?'—':pct(d.fundamentals.profit_margin*100)],['Revenue growth',d.fundamentals.revenue_growth==null?'—':pct(d.fundamentals.revenue_growth*100)],['Debt / equity',fmt(d.fundamentals.debt_to_equity)],['Sector',d.fundamentals.sector||'—']].map(([k,v])=><div className="metric" key={k}><span>{k}</span><b>{v}</b></div>)}</div></>}
    <div className="section-title">What supports the setup</div><ul className="reason-list">{(d.reasons||[]).map((x,i)=><li className="positive-item" key={i}>{x}</li>)}{!(d.reasons||[]).length&&<li>No strong confirmation detected.</li>}</ul>
    <div className="section-title">Risks / missing confirmation</div><ul className="reason-list risks">{(d.risks||[]).slice(0,5).map((x,i)=><li key={i}>{x}</li>)}</ul>
  </section>
}
createRoot(document.getElementById('root')).render(<App />)
