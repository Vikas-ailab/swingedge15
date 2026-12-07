"""Historical walk-forward backtest using SwingEdge's exact live entry checklist.

Signals are evaluated after each daily close; simulated entry is the next session open.
The final 30% of the timeline is held out chronologically for out-of-sample reporting.
When target and stop are both touched in one daily bar, stop is assumed first.
"""
import numpy as np
import pandas as pd
import yfinance as yf


def _rsi(close, period=14):
    delta = close.diff()
    gain = delta.clip(lower=0).ewm(alpha=1 / period, min_periods=period, adjust=False).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1 / period, min_periods=period, adjust=False).mean()
    rs = gain / loss.replace(0, np.nan)
    return 100 - (100 / (1 + rs))


def _signals(df):
    close, high, low, volume = df.Close, df.High, df.Low, df.Volume
    sma20, sma50, sma200 = close.rolling(20).mean(), close.rolling(50).mean(), close.rolling(200).mean()
    ema12, ema26 = close.ewm(span=12, adjust=False).mean(), close.ewm(span=26, adjust=False).mean()
    macd = ema12 - ema26
    macd_signal = macd.ewm(span=9, adjust=False).mean()
    tr = pd.concat([(high - low), (high - close.shift()).abs(), (low - close.shift()).abs()], axis=1).max(axis=1)
    atr = tr.rolling(14).mean()
    up, down = high.diff(), -low.diff()
    plus_dm = up.where((up > down) & (up > 0), 0.0)
    minus_dm = down.where((down > up) & (down > 0), 0.0)
    atr_smooth = tr.ewm(alpha=1 / 14, adjust=False).mean()
    plus_di = 100 * plus_dm.ewm(alpha=1 / 14, adjust=False).mean() / atr_smooth.replace(0, np.nan)
    minus_di = 100 * minus_dm.ewm(alpha=1 / 14, adjust=False).mean() / atr_smooth.replace(0, np.nan)
    dx = 100 * (plus_di - minus_di).abs() / (plus_di + minus_di).replace(0, np.nan)
    adx = dx.ewm(alpha=1 / 14, adjust=False).mean()
    avg_volume = volume.rolling(20).mean()
    relative_volume = volume / avg_volume.replace(0, np.nan)
    rsi = _rsi(close)
    return20 = close.pct_change(20)
    prior20 = high.shift(1).rolling(20).max()
    prior60 = high.shift(1).rolling(60).max()

    # Exact same 10 score checks and weights as analyze_symbol (maximum 90).
    checks = [
        (close > sma20, 10),
        (sma20 > sma50, 10),
        (close > sma200, 8),
        (macd > macd_signal, 10),
        (rsi.between(50, 70), 10),
        (adx >= 20, 8),
        (relative_volume >= 1.2, 10),
        (return20 > 0, 8),
        (close >= prior20 * 0.97, 8),
        (close >= prior60 * 0.95, 8),
    ]
    score = sum(condition.fillna(False).astype(int) * points for condition, points in checks)

    # Exact six grouped entry filters from Analyze, plus the existing 80/90 score floor.
    stop_at_close = close - 2.0 * atr
    reward_risk = (close * 0.10) / (close - stop_at_close).replace(0, np.nan)
    entry_checks = [
        (close > sma20) & (sma20 > sma50),
        (macd > macd_signal) & rsi.between(50, 68),
        adx >= 20,
        relative_volume >= 1.2,
        reward_risk >= 2.0,
        close <= sma20 + 1.5 * atr,
    ]
    valid = (sma200.notna() & atr.notna() & rsi.notna() & adx.notna() &
             relative_volume.notna() & prior20.notna() & prior60.notna() & reward_risk.notna())
    entry_ready = valid.copy()
    for condition in entry_checks:
        entry_ready &= condition.fillna(False)
    entry_ready &= score >= 80
    return score.where(valid), atr, entry_ready


def run_symbol_backtest(symbol, period='5y', target_pct=10.0, horizon=15, min_score=80, cost_bps=30):
    symbol = str(symbol).upper().replace('.NS', '').strip()
    hist = yf.Ticker(symbol + '.NS').history(period=period, interval='1d', auto_adjust=True, actions=False)
    if hist is None or hist.empty or len(hist) < 260:
        return {'symbol': symbol, 'error': 'Insufficient historical daily data (need about 1 year or more).'}
    hist = hist[['Open', 'High', 'Low', 'Close', 'Volume']].dropna().copy()
    scores, atr, entry_ready = _signals(hist)
    split_pos = int(len(hist) * 0.70)
    trades = []

    for i in range(210, len(hist) - horizon - 1):
        if not bool(entry_ready.iloc[i]):
            continue
        score = scores.iloc[i]
        if pd.isna(score) or float(score) < max(80, int(min_score)):
            continue
        entry_i = i + 1
        entry = float(hist.Open.iloc[entry_i])
        signal_atr = float(atr.iloc[i])
        if not np.isfinite(entry) or entry <= 0 or not np.isfinite(signal_atr) or signal_atr <= 0:
            continue

        # Stop and target are anchored to the next-session executable entry price.
        stop = max(entry - 2.0 * signal_atr, 0.01)
        target = entry * (1 + target_pct / 100)
        outcome, exit_price, exit_i = 'time_exit', float(hist.Close.iloc[entry_i + horizon]), entry_i + horizon
        for j in range(entry_i, entry_i + horizon + 1):
            hit_stop = float(hist.Low.iloc[j]) <= stop
            hit_target = float(hist.High.iloc[j]) >= target
            if hit_stop and hit_target:
                outcome, exit_price, exit_i = 'stop_ambiguous_conservative', stop, j
                break
            if hit_stop:
                outcome, exit_price, exit_i = 'stop', stop, j
                break
            if hit_target:
                outcome, exit_price, exit_i = 'target', target, j
                break

        gross = (exit_price / entry - 1) * 100
        net = gross - (2 * cost_bps / 100)
        trades.append({
            'symbol': symbol, 'signal_date': str(hist.index[i].date()),
            'entry_date': str(hist.index[entry_i].date()), 'entry': round(entry, 2),
            'target': round(target, 2), 'stop': round(stop, 2),
            'exit_date': str(hist.index[exit_i].date()), 'outcome': outcome,
            'gross_return_pct': round(gross, 2), 'net_return_pct': round(net, 2),
            'holding_sessions': int(exit_i - entry_i + 1), 'score': int(score),
            'sample': 'development' if i < split_pos else 'out_of_sample'
        })

    def metrics(rows):
        if not rows:
            return {'trades': 0, 'target_hit_rate_pct': None, 'win_rate_pct': None, 'avg_net_return_pct': None,
                    'median_net_return_pct': None, 'profit_factor': None,
                    'max_drawdown_pct': None, 'avg_holding_sessions': None}
        returns = np.array([x['net_return_pct'] for x in rows], dtype=float)
        wins, losses = returns[returns > 0], returns[returns < 0]
        equity = np.cumprod(1 + returns / 100)
        drawdown = (equity / np.maximum.accumulate(equity) - 1) * 100
        return {
            'trades': len(rows),
            'target_hit_rate_pct': round(100 * sum(x['outcome'] == 'target' for x in rows) / len(rows), 2),
            'win_rate_pct': round(100 * len(wins) / len(rows), 2),
            'avg_net_return_pct': round(float(np.mean(returns)), 3),
            'median_net_return_pct': round(float(np.median(returns)), 3),
            'profit_factor': round(float(wins.sum() / abs(losses.sum())), 3) if len(losses) and len(wins) else (None if not len(wins) else 'infinite_no_losses'),
            'max_drawdown_pct': round(float(drawdown.min()), 2),
            'avg_holding_sessions': round(float(np.mean([x.get('holding_sessions', 0) for x in rows])), 1)
        }

    development = [t for t in trades if t['sample'] == 'development']
    out_of_sample = [t for t in trades if t['sample'] == 'out_of_sample']
    full_period = trades
    return {
        'symbol': symbol, 'data_start': str(hist.index[0].date()), 'data_end': str(hist.index[-1].date()),
        'target_pct': target_pct, 'horizon_sessions': horizon, 'minimum_score': max(80, int(min_score)),
        'entry_rule': 'Exact Analyze entry checklist; score >=80/90; next-session open execution',
        'round_trip_cost_bps': cost_bps, 'full_period': metrics(full_period),
        'development': metrics(development), 'out_of_sample': metrics(out_of_sample),
        'out_of_sample_trades': out_of_sample,
        'disclaimer': 'Historical results are not predictive guarantees. Daily bars cannot reveal intraday target/stop order; ambiguous bars are counted as stop-first.'
    }


def summarize_portfolio(results):
    trades = []
    for result in results:
        if not result.get('error'):
            trades.extend(result.get('out_of_sample_trades', []))
    if not trades:
        return {'trades': 0, 'note': 'No out-of-sample trades generated; no probability estimate available.'}
    returns = np.array([t['net_return_pct'] for t in trades], dtype=float)
    targets = sum(t['outcome'] == 'target' for t in trades)
    wins, losses = returns[returns > 0], returns[returns < 0]
    hit_rate = targets / len(trades)
    margin = 1.96 * np.sqrt(hit_rate * (1 - hit_rate) / len(trades))
    return {
        'trades': len(trades), 'target_hit_rate_pct': round(hit_rate * 100, 2),
        'win_rate_pct': round(100 * len(wins) / len(trades), 2),
        'target_hit_rate_95ci_pct': [round(max(0, hit_rate - margin) * 100, 2), round(min(1, hit_rate + margin) * 100, 2)],
        'avg_net_return_pct': round(float(returns.mean()), 3),
        'profit_factor': round(float(wins.sum() / abs(losses.sum())), 3) if len(losses) and len(wins) else None,
        'warning': 'Pooled trades across symbols may overlap and are not independent. Use a portfolio-level position-sizing simulation before deployment.'
    }
