import { useEffect, useState } from "react";
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RTooltip,
} from "recharts";
import { api, fmtINR, fmtPct, Holding, Summary } from "./api";

const COLORS = ["#58a6ff", "#3fb950", "#d29922", "#bc8cff", "#f85149", "#8b949e"];

export function App() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [alloc, setAlloc] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      setError(null);
      await api.sync();
      const [s, h, a] = await Promise.all([
        api.summary(), api.holdings(), api.allocation("sector"),
      ]);
      setSummary(s);
      setHoldings(h);
      setAlloc(a.allocation);
    } catch (e) {
      setError(String(e) + " — is the core API running on :8787?");
    }
  }

  useEffect(() => { load(); }, []);

  const pieData = Object.entries(alloc).map(([name, value]) => ({ name, value }));
  const signClass = (n: number) => (n >= 0 ? "pos" : "neg");

  return (
    <div className="app">
      <div className="topbar">
        <h1>MARKET MENTOR</h1>
        <button onClick={load}>↻ Refresh</button>
      </div>

      {error && <p className="neg">{error}</p>}

      <div className="grid">
        <Stat label="Portfolio value" value={fmtINR(summary?.market_value)} />
        <Stat
          label="Unrealised P&L"
          value={summary ? fmtINR(summary.pnl) : "—"}
          cls={summary ? signClass(summary.pnl) : ""}
        />
        <Stat
          label="Return"
          value={summary ? `${summary.pnl_pct.toFixed(1)}%` : "—"}
          cls={summary ? signClass(summary.pnl_pct) : ""}
        />
        <Stat label="XIRR (overall)" value={fmtPct(summary?.xirr_overall)} />
      </div>

      <div className="row">
        <div>
          <div className="section-title">Holdings</div>
          <table>
            <thead>
              <tr><th>Symbol</th><th>Qty</th><th>Avg</th><th>LTP</th><th>Value</th></tr>
            </thead>
            <tbody>
              {holdings.map((h) => (
                <tr key={h.symbol}>
                  <td>{h.symbol}</td>
                  <td>{h.quantity}</td>
                  <td>{fmtINR(h.avg_cost)}</td>
                  <td>{fmtINR(h.last_price)}</td>
                  <td>{fmtINR(h.market_value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div>
          <div className="section-title">Allocation by sector</div>
          <div style={{ height: 240 }}>
            <ResponsiveContainer>
              <PieChart>
                <Pie data={pieData} dataKey="value" nameKey="name"
                     innerRadius={50} outerRadius={90}>
                  {pieData.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <RTooltip formatter={(v: number) => `${v}%`} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <p className="disclaimer">{summary?.disclaimer}</p>
    </div>
  );
}

function Stat({ label, value, cls = "" }: { label: string; value: string; cls?: string }) {
  return (
    <div className="card">
      <div className="label">{label}</div>
      <div className={`value ${cls}`}>{value}</div>
    </div>
  );
}
