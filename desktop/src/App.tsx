import { useEffect, useState } from "react";
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RTooltip,
} from "recharts";
import {
  api, fmtINR, fmtPct, Holding, Summary, Mover, Movers, SearchHit,
  NewsItem, TickerContext, Xray, PlanQuestion, PlanResult,
  Alert, Filing, ConceptCard, Explanation,
} from "./api";

const COLORS = ["#58a6ff", "#3fb950", "#d29922", "#bc8cff", "#f85149", "#8b949e"];
type Tab = "dashboard" | "markets" | "plan" | "learn";

export function App() {
  const [tab, setTab] = useState<Tab>("dashboard");

  return (
    <div className="app">
      <div className="topbar">
        <h1>MARKET MENTOR</h1>
        <nav className="tabs">
          <button className={tab === "dashboard" ? "tab on" : "tab"}
                  onClick={() => setTab("dashboard")}>Dashboard</button>
          <button className={tab === "markets" ? "tab on" : "tab"}
                  onClick={() => setTab("markets")}>Markets</button>
          <button className={tab === "plan" ? "tab on" : "tab"}
                  onClick={() => setTab("plan")}>Plan</button>
          <button className={tab === "learn" ? "tab on" : "tab"}
                  onClick={() => setTab("learn")}>Learn</button>
        </nav>
      </div>

      {tab === "dashboard" && <Dashboard />}
      {tab === "markets" && <Markets />}
      {tab === "plan" && <Plan />}
      {tab === "learn" && <Learn />}

      <p className="disclaimer">
        Educational and decision-support tool, not SEBI-registered investment advice.
      </p>
    </div>
  );
}

/* ---------------- Dashboard tab ---------------- */

function Dashboard() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [alloc, setAlloc] = useState<Record<string, number>>({});
  const [xray, setXray] = useState<Xray | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      setError(null);
      await api.sync();
      const [s, h, a, x] = await Promise.all([
        api.summary(), api.holdings(), api.allocation("sector"), api.xray(),
      ]);
      setSummary(s);
      setHoldings(h);
      setAlloc(a.allocation);
      setXray(x);
    } catch (e) {
      setError(String(e) + " — is the core API running on :8787?");
    }
  }
  useEffect(() => { load(); }, []);

  const pieData = Object.entries(alloc).map(([name, value]) => ({ name, value }));
  const signClass = (n: number) => (n >= 0 ? "pos" : "neg");

  return (
    <>
      <div className="toolbar"><button onClick={load}>↻ Refresh</button></div>
      {error && <p className="neg">{error}</p>}

      <div className="grid">
        <Stat label="Portfolio value" value={fmtINR(summary?.market_value)} />
        <Stat label="Unrealised P&L" value={summary ? fmtINR(summary.pnl) : "—"}
              cls={summary ? signClass(summary.pnl) : ""} />
        <Stat label="Return" value={summary ? `${summary.pnl_pct.toFixed(1)}%` : "—"}
              cls={summary ? signClass(summary.pnl_pct) : ""} />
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

      {xray && <XrayPanel x={xray} />}
    </>
  );
}

function XrayPanel({ x }: { x: Xray }) {
  const c = x.concentration;
  const scoreCls = x.score >= 70 ? "pos" : x.score >= 40 ? "" : "neg";
  return (
    <div className="xray">
      <div className="section-title">Portfolio X-ray</div>
      <div className="xray-body">
        <div className="score-box">
          <div className={`score ${scoreCls}`}>{x.score}</div>
          <div className="muted small">DIVERSIFICATION · GRADE {x.grade}</div>
        </div>
        {c.top_holding && (
          <div className="xray-stats">
            <Metric k="Top holding" v={`${c.top_holding.name} · ${c.top_holding.weight.toFixed(1)}%`} />
            <Metric k="Top sector" v={`${c.top_sector.name} · ${c.top_sector.weight.toFixed(1)}%`} />
            <Metric k="Effective names" v={`${c.effective_stocks} / ${c.num_stocks}`} />
            <Metric k="Sectors" v={`${c.num_sectors}`} />
            <Metric k="HHI (stock)" v={c.hhi_stock.toFixed(3)} />
            <Metric k="HHI (sector)" v={c.hhi_sector.toFixed(3)} />
          </div>
        )}
      </div>
      <ul className="flags">
        {x.flags.map((f, i) => (
          <li key={i} className={f.level === "warn" ? "neg" : "muted"}>
            {f.level === "warn" ? "▲ " : "• "}{f.text}
            <span className="muted small"> ({f.basis})</span>
          </li>
        ))}
        {x.flags.length === 0 && <li className="muted">No concentration flags.</li>}
      </ul>
      <p className="muted small">Reference: {x.benchmark.basis}</p>
      <ExplainBox load={() => api.explainXray()} />
    </div>
  );
}

function ExplainBox({ load }: { load: () => Promise<Explanation> }) {
  const [exp, setExp] = useState<Explanation | null>(null);
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try { setExp(await load()); } catch (e) { /* keep prior */ } finally { setBusy(false); }
  }
  return (
    <div className="explain">
      <button onClick={run} disabled={busy}>
        {busy ? "Thinking…" : "🧠 Explain this in plain English"}
      </button>
      {exp && (
        <div className="explain-text">
          <span className={`small ${exp.mode === "llm" ? "accent" : "muted"}`}>
            {exp.mode === "llm" ? `AI · ${exp.model}` : "OFFLINE TEMPLATE (no LLM key)"}
          </span>
          <p>{exp.text}</p>
        </div>
      )}
    </div>
  );
}

function Metric({ k, v }: { k: string; v: string }) {
  return <div className="metric"><span className="muted small">{k}</span><span>{v}</span></div>;
}

/* ---------------- Plan tab ---------------- */

function Plan() {
  const [questions, setQuestions] = useState<PlanQuestion[]>([]);
  const [answers, setAnswers] = useState<number[]>([]);
  const [result, setResult] = useState<PlanResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.planQuestionnaire()
      .then((qs) => { setQuestions(qs); setAnswers(qs.map(() => -1)); })
      .catch((e) => setError(String(e) + " — is the core API running on :8787?"));
  }, []);

  const answered = answers.length > 0 && answers.every((a) => a >= 0);

  async function submit() {
    try { setError(null); setResult(await api.plan(answers)); }
    catch (e) { setError(String(e)); }
  }

  return (
    <>
      {error && <p className="neg">{error}</p>}
      <div className="section-title">Your risk profile</div>
      {questions.map((q, qi) => (
        <div key={q.id} className="question">
          <div className="q-text">{q.text}</div>
          <div className="q-opts">
            {q.options.map((o) => (
              <button key={o.label}
                className={answers[qi] === o.score ? "opt on" : "opt"}
                onClick={() => setAnswers((a) => a.map((v, i) => (i === qi ? o.score : v)))}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="toolbar" style={{ justifyContent: "flex-start" }}>
        <button disabled={!answered} onClick={submit}>See my model allocation →</button>
      </div>

      {result && <PlanResultView r={result} answers={answers} />}
    </>
  );
}

function PlanResultView({ r, answers }: { r: PlanResult; answers: number[] }) {
  const m = r.model;
  return (
    <div className="plan-result">
      <div className="section-title">
        Model: {m.label} <span className="muted small">(score {r.score}/{r.max_score})</span>
      </div>

      <div className="alloc-bars">
        <AllocBar label="Equity" pct={m.equity} color="#58a6ff" />
        <AllocBar label="Debt" pct={m.debt} color="#3fb950" />
        <AllocBar label="Gold" pct={m.gold} color="#d29922" />
      </div>
      <p className="muted small">{m.basis}</p>

      <div className="section-title">Gap vs your visible holdings</div>
      <table>
        <thead><tr><th>Asset</th><th>You</th><th>Model</th><th>Gap</th></tr></thead>
        <tbody>
          {r.asset_gap.map((g) => (
            <tr key={g.asset}>
              <td>{g.asset}</td>
              <td>{g.current.toFixed(0)}%</td>
              <td>{g.target.toFixed(0)}%</td>
              <td className={g.gap > 0 ? "pos" : g.gap < 0 ? "neg" : ""}>
                {g.gap > 0 ? "+" : ""}{g.gap.toFixed(0)}%
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {r.sector_flags.length > 0 && (
        <ul className="flags">
          {r.sector_flags.map((f, i) => (
            <li key={i} className="neg">▲ {f}</li>
          ))}
        </ul>
      )}

      <p className="muted small">{r.note}</p>
      <ExplainBox load={() => api.explainPlan(answers)} />
      <p className="disclaimer">{r.disclaimer}</p>
    </div>
  );
}

function AllocBar({ label, pct, color }: { label: string; pct: number; color: string }) {
  return (
    <div className="alloc-row">
      <span className="alloc-label">{label}</span>
      <div className="alloc-track">
        <div className="alloc-fill" style={{ width: `${pct}%`, background: color }} />
      </div>
      <span className="alloc-pct">{pct}%</span>
    </div>
  );
}

/* ---------------- Learn tab ---------------- */

function Learn() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [filings, setFilings] = useState<Filing[]>([]);
  const [cards, setCards] = useState<ConceptCard[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function load() {
    try {
      setError(null);
      const [a, f, c] = await Promise.all([api.alerts(), api.filings(), api.learnCards()]);
      setAlerts(a); setFilings(f); setCards(c);
    } catch (e) {
      setError(String(e) + " — is the core API running on :8787?");
    }
  }
  useEffect(() => { load(); }, []);

  async function evaluate() {
    try { const r = await api.evaluateAlerts(); setNote(`Evaluated — ${r.created} alert(s).`); await load(); }
    catch (e) { setError(String(e)); }
  }
  async function grade(slug: string, g: number) {
    const r = await api.gradeCard(slug, g);
    setNote(`Scheduled "${slug}" — next review in ${r.interval_days} day(s).`);
    await load();
  }

  const order = { due: 0, new: 1, scheduled: 2 } as const;
  const sorted = [...cards].sort((a, b) => order[a.status] - order[b.status]);

  return (
    <>
      {error && <p className="neg">{error}</p>}
      {note && <p className="muted small">{note}</p>}

      <div className="row">
        <div>
          <div className="section-title">Alerts
            <button className="inline-btn" onClick={evaluate}>Evaluate now</button>
          </div>
          <ul className="feed">
            {alerts.map((a) => (
              <li key={a.id}>
                <span className="badge-kind">{a.kind}</span>
                {a.symbol && <span className="sym"> {a.symbol}</span>}
                <span> {a.message}</span>
              </li>
            ))}
            {alerts.length === 0 && (
              <li className="muted">No alerts yet — needs ~20 days of price history
                or an allocation target. Click “Evaluate now”.</li>
            )}
          </ul>
        </div>

        <div>
          <div className="section-title">Filings</div>
          <ul className="feed">
            {filings.map((f) => (
              <li key={f.id}>
                {f.symbol && <span className="sym">{f.symbol} </span>}
                {f.url ? <a href={f.url} target="_blank" rel="noreferrer">{f.title}</a>
                       : <span>{f.title}</span>}
                {f.category && <span className="muted small"> · {f.category}</span>}
              </li>
            ))}
            {filings.length === 0 && (
              <li className="muted">No filings pulled — the BSE source is blocked from
                data-center IPs; works from a home connection.</li>
            )}
          </ul>
        </div>
      </div>

      <div className="section-title">Concepts to learn</div>
      <div className="cards">
        {sorted.map((c) => <LearnCard key={c.slug} card={c} onGrade={grade} />)}
      </div>

      <p className="disclaimer">
        Educational and decision-support tool, not SEBI-registered investment advice.
      </p>
    </>
  );
}

function LearnCard({ card, onGrade }: { card: ConceptCard; onGrade: (s: string, g: number) => void }) {
  const [open, setOpen] = useState(false);
  const [picks, setPicks] = useState<Record<number, number>>({});
  const statusCls = card.status === "due" ? "neg" : card.status === "new" ? "accent" : "muted";

  return (
    <div className="learn-card">
      <div className="learn-head" onClick={() => setOpen((o) => !o)}>
        <span>{open ? "▾" : "▸"} {card.title}</span>
        <span className={`small ${statusCls}`}>{card.status.toUpperCase()}</span>
      </div>
      {open && (
        <div className="learn-body">
          <p>{card.body_md.replace(/\*\*/g, "")}</p>
          {card.quiz.map((q, qi) => (
            <div key={qi} className="quiz">
              <div className="q-text small">{q.q}</div>
              <div className="q-opts">
                {q.options.map((o, oi) => {
                  const picked = picks[qi];
                  const cls = picked === undefined ? "opt"
                    : oi === q.answer_idx ? "opt correct"
                    : oi === picked ? "opt wrong" : "opt";
                  return (
                    <button key={oi} className={cls}
                      onClick={() => setPicks((p) => ({ ...p, [qi]: oi }))}>{o}</button>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="q-opts" style={{ marginTop: 10 }}>
            <span className="muted small">Rate recall:</span>
            <button className="opt" onClick={() => onGrade(card.slug, 1)}>Forgot</button>
            <button className="opt" onClick={() => onGrade(card.slug, 3)}>OK</button>
            <button className="opt" onClick={() => onGrade(card.slug, 5)}>Easy</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Markets tab ---------------- */

function Markets() {
  const [movers, setMovers] = useState<Movers | null>(null);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [selected, setSelected] = useState<TickerContext | null>(null);

  async function load() {
    try {
      setError(null);
      const [m, n] = await Promise.all([api.movers(8), api.news(25)]);
      setMovers(m);
      setNews(n);
    } catch (e) {
      setError(String(e) + " — is the core API running on :8787?");
    }
  }
  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (!q.trim()) { setHits([]); return; }
    const t = setTimeout(async () => {
      try { setHits(await api.searchTickers(q)); } catch { /* ignore */ }
    }, 180);
    return () => clearTimeout(t);
  }, [q]);

  async function pick(symbol: string) {
    setQ(symbol);
    setHits([]);
    try { setSelected(await api.tickerContext(symbol)); } catch { setSelected(null); }
  }

  return (
    <>
      <div className="toolbar"><button onClick={load}>↻ Refresh</button></div>
      {error && <p className="neg">{error}</p>}

      <div className="search-wrap">
        <input className="search" placeholder="Search any NSE ticker — e.g. INFY, TATA, HDFC"
               value={q} onChange={(e) => setQ(e.target.value)} />
        {hits.length > 0 && (
          <ul className="hits">
            {hits.map((h) => (
              <li key={h.symbol} onClick={() => pick(h.symbol)}>
                <span className="sym">{h.symbol}</span>
                <span className="muted">{fmtINR(h.close)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {selected && <TickerCard ctx={selected} onClose={() => setSelected(null)} />}

      <div className="row">
        <MoversList title="Top gainers" items={movers?.gainers ?? []} />
        <MoversList title="Top losers" items={movers?.losers ?? []} />
      </div>
      {movers?.date && (
        <p className="muted small">
          {movers.date} · change = {movers.basis} (intraday, until prev-close is added)
        </p>
      )}

      <div className="section-title">Market news</div>
      <ul className="news">
        {news.map((n) => (
          <li key={n.id}>
            <a href={n.url} target="_blank" rel="noreferrer">{n.title}</a>
            <span className="muted small"> · {n.source}</span>
          </li>
        ))}
        {news.length === 0 && <li className="muted">No news yet — run the news sweep.</li>}
      </ul>
    </>
  );
}

function MoversList({ title, items }: { title: string; items: Mover[] }) {
  return (
    <div>
      <div className="section-title">{title}</div>
      <table>
        <thead><tr><th>Symbol</th><th>Close</th><th>Change</th></tr></thead>
        <tbody>
          {items.map((m) => (
            <tr key={m.symbol}>
              <td>{m.symbol}</td>
              <td>{fmtINR(m.close)}</td>
              <td className={m.change_pct >= 0 ? "pos" : "neg"}>
                {m.change_pct >= 0 ? "+" : ""}{m.change_pct.toFixed(2)}%
              </td>
            </tr>
          ))}
          {items.length === 0 && <tr><td colSpan={3} className="muted">No data</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function TickerCard({ ctx, onClose }: { ctx: TickerContext; onClose: () => void }) {
  return (
    <div className="ticker-card">
      <div className="ticker-head">
        <span className="sym big">{ctx.symbol}</span>
        {ctx.price && <span className="muted">{fmtINR(ctx.price.close)} · {ctx.price.date}</span>}
        {ctx.held && <span className="badge">HELD</span>}
        <button className="x" onClick={onClose}>✕</button>
      </div>
      <div className="muted">{ctx.what_this_is}</div>
      <div>{ctx.fit}</div>
      {ctx.news.length > 0 && (
        <ul className="news small">
          {ctx.news.map((n) => (
            <li key={n.id}><a href={n.url} target="_blank" rel="noreferrer">{n.title}</a></li>
          ))}
        </ul>
      )}
      {ctx.learn.length > 0 && (
        <div className="muted small">Learn: {ctx.learn.map((l) => l.title).join(" · ")}</div>
      )}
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
