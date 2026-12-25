import { useEffect, useRef, useState } from "react";
import { PieChart, Pie, Cell, ResponsiveContainer } from "recharts";
import {
  api, fmtINR, Digest, DigestRequest, Pulse, Source, Movers,
  SearchHit, TickerContext,
} from "./api";

const HORIZONS = [
  { v: "short", t: "Short", d: "within 3 years" },
  { v: "medium", t: "Medium", d: "3 – 7 years" },
  { v: "long", t: "Long", d: "7+ years" },
];
const RISKS = [
  { v: "low", t: "Low", d: "keep it stable" },
  { v: "medium", t: "Medium", d: "some swings ok" },
  { v: "high", t: "High", d: "ride big swings" },
];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function App() {
  const [digest, setDigest] = useState<Digest | null>(null);
  return (
    <div className="wrap">
      <Hero />
      {digest ? (
        <DigestView d={digest} onReset={() => setDigest(null)} />
      ) : (
        <>
          <GoalForm onDone={setDigest} />
          <TickerExplorer />
        </>
      )}
      <footer>
        Research &amp; education, not personalized or SEBI-registered advice.
        It never tells you which securities to buy or sell. Prices and news are crawled locally.
      </footer>
    </div>
  );
}

/* ----------------------------- Hero + Pulse ----------------------------- */
function Hero() {
  const [pulse, setPulse] = useState<Pulse | null>(null);
  useEffect(() => { api.pulse().then(setPulse).catch(() => {}); }, []);
  return (
    <div className="hero">
      <div className="brand">
        <div className="logo">S</div>
        <h1>Stock Crowler</h1>
      </div>
      <p className="sub">Tell it your plan → it scans the market &amp; the news → a research digest, with reasons.</p>
      {pulse && pulse.date && <PulseBar p={pulse} />}
    </div>
  );
}

function Ring({ pct }: { pct: number }) {
  const C = 2 * Math.PI * 24;
  const off = C * (1 - Math.max(0, Math.min(100, pct)) / 100);
  return (
    <div className="ring">
      <svg width="58" height="58" viewBox="0 0 58 58">
        <defs>
          <linearGradient id="ringg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#6aa3ff" />
            <stop offset="100%" stopColor="#a779ff" />
          </linearGradient>
        </defs>
        <circle cx="29" cy="29" r="24" fill="none" stroke="rgba(120,140,190,0.18)" strokeWidth="6" />
        <circle cx="29" cy="29" r="24" fill="none" stroke="url(#ringg)" strokeWidth="6"
          strokeLinecap="round" strokeDasharray={C} strokeDashoffset={off} />
      </svg>
      <div className="rlabel">{Math.round(pct)}%</div>
    </div>
  );
}

function PulseBar({ p }: { p: Pulse }) {
  return (
    <div className="pulsebar">
      <div className="gauge">
        <Ring pct={p.breadth_pct} />
        <div>
          <div className="pstat"><span className="k">Breadth</span></div>
          <div className="small"><span className="up">{p.advancers}</span> up · <span className="down">{p.decliners}</span> down</div>
        </div>
      </div>
      <div className="pulse-stats">
        <div className="pstat"><div className="k">Names</div><div className="v">{p.total.toLocaleString("en-IN")}</div></div>
        <div className="pstat"><div className="k">Avg move</div><div className={`v ${p.avg_change >= 0 ? "up" : "down"}`}>{p.avg_change >= 0 ? "+" : ""}{p.avg_change}%</div></div>
        {p.top_gainer && <div className="pstat"><div className="k">Top gain</div><div className="v up">{p.top_gainer.symbol} +{p.top_gainer.change_pct}%</div></div>}
        {p.top_loser && <div className="pstat"><div className="k">Top drop</div><div className="v down">{p.top_loser.symbol} {p.top_loser.change_pct}%</div></div>}
      </div>
      <div className="pulse-date">as of<br />{p.date}</div>
    </div>
  );
}

/* ------------------------------- Goal form ------------------------------ */
const SCAN_STEPS = [
  "Reading your plan",
  "Scanning the day's market tape",
  "Scanning recent news headlines",
  "Mapping a fitting allocation framework",
  "Writing your research digest",
];

function GoalForm({ onDone }: { onDone: (d: Digest) => void }) {
  const [goal, setGoal] = useState("");
  const [horizon, setHorizon] = useState("medium");
  const [risk, setRisk] = useState("medium");
  const [amount, setAmount] = useState("");
  const [constraints, setConstraints] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [err, setErr] = useState<string | null>(null);

  async function submit() {
    setBusy(true); setErr(null); setStep(0);
    const req: DigestRequest = {
      goal_text: goal.trim(), horizon, risk,
      monthly_amount: amount ? Number(amount) : null,
      constraints: constraints.trim(),
    };
    const t0 = Date.now();
    const iv = setInterval(() => setStep((s) => Math.min(s + 1, SCAN_STEPS.length - 1)), 520);
    try {
      const d = await api.digest(req);
      const minMs = SCAN_STEPS.length * 520;
      const elapsed = Date.now() - t0;
      if (elapsed < minMs) await sleep(minMs - elapsed);
      clearInterval(iv); setStep(SCAN_STEPS.length);
      onDone(d);
    } catch (e: any) {
      clearInterval(iv);
      setErr(e?.message ?? "Request failed — is the backend running on :8787?");
      setBusy(false);
    }
  }

  if (busy) {
    return (
      <div className="panel scan">
        <div className="orb" />
        <ul className="scan-steps">
          {SCAN_STEPS.map((s, i) => (
            <li key={i} className={i < step ? "done" : i === step ? "on" : ""}>{s}</li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="panel form">
      <div className="field">
        <span>What are you investing for? Be specific.</span>
        <textarea rows={3} value={goal} onChange={(e) => setGoal(e.target.value)}
          placeholder="e.g. Build a retirement corpus by 55, and a house down-payment in ~6 years. I already invest in index funds and want to balance the rest." />
      </div>

      <div className="field">
        <span>When will you need most of this money?</span>
        <div className="seg-toggle">
          {HORIZONS.map((h) => (
            <button key={h.v} className={horizon === h.v ? "on" : ""} onClick={() => setHorizon(h.v)}>
              <span className="t">{h.t}</span><span className="d muted">{h.d}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span>How much market swing can you tolerate?</span>
        <div className="seg-toggle">
          {RISKS.map((r) => (
            <button key={r.v} className={risk === r.v ? "on" : ""} onClick={() => setRisk(r.v)}>
              <span className="t">{r.t}</span><span className="d muted">{r.d}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span>How much can you invest each month? <span className="muted">(optional, ₹)</span></span>
        <input type="number" inputMode="numeric" value={amount}
          onChange={(e) => setAmount(e.target.value)} placeholder="25000" />
      </div>

      <div className="field">
        <span>Any constraints or preferences? <span className="muted">(optional)</span></span>
        <textarea rows={2} value={constraints} onChange={(e) => setConstraints(e.target.value)}
          placeholder="e.g. avoid tobacco; already have an emergency fund; prefer SIPs over lump sum." />
      </div>

      {err && <p className="err">{err}</p>}
      <button className="btn-primary" onClick={submit}>Build my research digest →</button>
    </div>
  );
}

/* ------------------------------ Digest view ----------------------------- */
function DigestView({ d, onReset }: { d: Digest; onReset: () => void }) {
  const f = d.framework;
  const data = [
    { name: "Equity", value: f.equity, color: "#6aa3ff" },
    { name: "Debt", value: f.debt, color: "#5fa8d3" },
    { name: "Gold", value: f.gold, color: "#f0b452" },
  ].filter((x) => x.value > 0);

  return (
    <div className="digest">
      <div className="digest-head">
        <span className={`mode ${d.mode === "llm" ? "ai" : "tpl"}`}>
          {d.mode === "llm" ? `AI · ${d.model}` : "Offline template · add an Anthropic key for AI prose"}
        </span>
        <button className="btn-ghost" onClick={onReset}>← New plan</button>
      </div>

      <div className="panel">
        <div className="panel-title">{f.label} framework</div>
        <div className="alloc-wrap">
          <div style={{ position: "relative", height: 170 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data} dataKey="value" nameKey="name" innerRadius={55} outerRadius={80}
                  startAngle={90} endAngle={-270} stroke="none" paddingAngle={2}>
                  {data.map((e) => <Cell key={e.name} fill={e.color} />)}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="alloc-center" style={{ position: "absolute", inset: 0, display: "grid", placeContent: "center" }}>
              <div className="lbl">Equity</div>
              <div className="big">{f.equity}%</div>
            </div>
          </div>
          <div>
            {data.map((x) => (
              <div className="legrow" key={x.name}>
                <span className="nm"><i className="dot" style={{ background: x.color }} />{x.name}</span>
                <span className="vv">{x.value}%</span>
              </div>
            ))}
            <p className="small muted" style={{ marginTop: 10 }}>{f.basis}</p>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="digest-body"><Markdown md={d.digest_md} /></div>
      </div>

      {d.sources.length > 0 && (
        <>
          <div className="section-head"><h2>News the scan read</h2><span className="muted small">{d.sources.length} headlines</span></div>
          <div className="news-grid">
            {d.sources.map((s: Source) => (
              <div className="news-card" key={s.n}>
                <div className="src">{s.source}</div>
                <a href={s.url} target="_blank" rel="noreferrer">{s.title}</a>
              </div>
            ))}
          </div>
        </>
      )}

      {d.market_snapshot?.date && <MoversPanel m={d.market_snapshot} />}

      <p className="disclaimer">{d.disclaimer}</p>
    </div>
  );
}

function MoversPanel({ m }: { m: Movers }) {
  return (
    <>
      <div className="section-head"><h2>Market snapshot</h2><span className="muted small">{m.date} · context only</span></div>
      <div className="panel movers">
        <div>
          <h4>Movers up</h4>
          {m.gainers.slice(0, 5).map((x) => (
            <div className="mrow" key={x.symbol}><span>{x.symbol}</span><span className="up">+{x.change_pct}%</span></div>
          ))}
        </div>
        <div>
          <h4>Movers down</h4>
          {m.losers.slice(0, 5).map((x) => (
            <div className="mrow" key={x.symbol}><span>{x.symbol}</span><span className="down">{x.change_pct}%</span></div>
          ))}
        </div>
      </div>
    </>
  );
}

/* ---------------------------- Ticker Explorer --------------------------- */
function TickerExplorer() {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [ctx, setCtx] = useState<TickerContext | null>(null);
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    window.clearTimeout(timer.current);
    if (q.trim().length < 1) { setHits([]); return; }
    timer.current = window.setTimeout(() => {
      api.searchTickers(q.trim()).then(setHits).catch(() => setHits([]));
    }, 200);
    return () => window.clearTimeout(timer.current);
  }, [q]);

  async function pick(sym: string) {
    setOpen(false); setQ(sym); setHits([]);
    try { setCtx(await api.tickerContext(sym)); } catch { /* ignore */ }
  }

  return (
    <>
      <div className="section-head"><h2>Explore any stock</h2><span className="muted small">{`search 2,900+ listed names`}</span></div>
      <div className="panel explorer">
        <div className="search-box">
          <input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)} placeholder="Search a ticker, e.g. INFY, TATAMOTORS, RELIANCE…" />
        </div>
        {open && hits.length > 0 && (
          <ul className="hits">
            {hits.map((h) => (
              <li key={h.symbol} onClick={() => pick(h.symbol)}>
                <span>{h.symbol} <span className="ex">{h.exchange}</span></span>
                <span className="muted">{fmtINR(h.close)}</span>
              </li>
            ))}
          </ul>
        )}
        {ctx && <TickerCard c={ctx} />}
      </div>
    </>
  );
}

function TickerCard({ c }: { c: TickerContext }) {
  return (
    <div className="tcard" style={{ marginTop: 16 }}>
      <div className="tc-head">
        <div className="sym">{c.symbol}{c.held && <span className="badge-held">HELD</span>}</div>
        {c.price && <div className="px">{fmtINR(c.price.close)}</div>}
      </div>
      <p className="muted small">{c.what_this_is}</p>
      <p>{c.fit}</p>
      {c.news.length > 0 && (
        <>
          <div className="panel-title" style={{ marginTop: 12 }}>Recent news</div>
          {c.news.map((n, i) => (
            <div key={i} style={{ marginBottom: 6 }}>
              <a href={n.url} target="_blank" rel="noreferrer">{n.title}</a>
              <span className="muted small"> — {n.source}</span>
            </div>
          ))}
        </>
      )}
      <p className="disclaimer">{c.disclaimer}</p>
    </div>
  );
}

/* ----------------------------- Markdown mini ---------------------------- */
function Markdown({ md }: { md: string }) {
  const lines = md.split("\n");
  const out: JSX.Element[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) {
      out.push(<ul key={`ul-${out.length}`}>{list.map((t, i) => <li key={i}>{inline(t)}</li>)}</ul>);
      list = [];
    }
  };
  lines.forEach((raw, i) => {
    const line = raw.trimEnd();
    if (line.startsWith("## ")) { flush(); out.push(<h2 key={i}>{inline(line.slice(3))}</h2>); }
    else if (line.startsWith("# ")) { flush(); out.push(<h2 key={i}>{inline(line.slice(2))}</h2>); }
    else if (line.startsWith("- ")) { list.push(line.slice(2)); }
    else if (line.trim() === "") { flush(); }
    else { flush(); out.push(<p key={i}>{inline(line)}</p>); }
  });
  flush();
  return <>{out}</>;
}

function inline(text: string): (string | JSX.Element)[] {
  const parts: (string | JSX.Element)[] = [];
  const re = /(\*\*[^*]+\*\*|_[^_]+_)/g;
  let last = 0, k = 0, m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("**")) parts.push(<strong key={k++}>{tok.slice(2, -2)}</strong>);
    else parts.push(<em key={k++}>{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
