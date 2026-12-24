import { useState } from "react";
import { api, Digest, DigestRequest, Source, MarketSnapshot } from "./api";

const HORIZONS = [
  { v: "short", label: "Short — within 3 years" },
  { v: "medium", label: "Medium — 3 to 7 years" },
  { v: "long", label: "Long — more than 7 years" },
];
const RISKS = [
  { v: "low", label: "Low — I want stability" },
  { v: "medium", label: "Medium — some ups and downs are fine" },
  { v: "high", label: "High — I can ride out big swings for growth" },
];

export default function App() {
  const [digest, setDigest] = useState<Digest | null>(null);
  return (
    <div className="wrap">
      <header>
        <h1>Stock Crowler</h1>
        <p className="sub">
          Tell it your plan → it scans the market &amp; news → a research digest, with reasons.
        </p>
      </header>
      {digest ? (
        <DigestView d={digest} onReset={() => setDigest(null)} />
      ) : (
        <GoalForm onDone={setDigest} />
      )}
      <footer>
        Research &amp; education, not personalized or SEBI-registered advice.
        It never tells you which securities to buy or sell.
      </footer>
    </div>
  );
}

function GoalForm({ onDone }: { onDone: (d: Digest) => void }) {
  const [goal, setGoal] = useState("");
  const [horizon, setHorizon] = useState("medium");
  const [risk, setRisk] = useState("medium");
  const [amount, setAmount] = useState("");
  const [constraints, setConstraints] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setErr(null);
    const req: DigestRequest = {
      goal_text: goal.trim(),
      horizon,
      risk,
      monthly_amount: amount ? Number(amount) : null,
      constraints: constraints.trim(),
    };
    try {
      onDone(await api.digest(req));
    } catch (e: any) {
      setErr(e?.message ?? "Request failed — is the backend running on :8787?");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel form">
      <label className="field">
        <span>What are you investing for? Be specific.</span>
        <textarea
          rows={3}
          placeholder="e.g. Build a retirement corpus by 55, and a house down-payment in ~6 years. I already invest in index funds and want to understand how to balance the rest."
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
        />
      </label>

      <label className="field">
        <span>When will you need most of this money?</span>
        <select value={horizon} onChange={(e) => setHorizon(e.target.value)}>
          {HORIZONS.map((h) => (
            <option key={h.v} value={h.v}>{h.label}</option>
          ))}
        </select>
      </label>

      <label className="field">
        <span>How much market swing can you tolerate?</span>
        <select value={risk} onChange={(e) => setRisk(e.target.value)}>
          {RISKS.map((r) => (
            <option key={r.v} value={r.v}>{r.label}</option>
          ))}
        </select>
      </label>

      <label className="field">
        <span>How much can you invest each month? (optional, ₹)</span>
        <input
          type="number"
          inputMode="numeric"
          placeholder="25000"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>

      <label className="field">
        <span>Any constraints or preferences? (optional)</span>
        <textarea
          rows={2}
          placeholder="e.g. avoid tobacco; keep it simple; already have an emergency fund; prefer SIPs over lump sum."
          value={constraints}
          onChange={(e) => setConstraints(e.target.value)}
        />
      </label>

      {err && <p className="err">{err}</p>}
      <button className="primary" onClick={submit} disabled={busy}>
        {busy ? "Scanning market & news…" : "Build my research digest"}
      </button>
    </div>
  );
}

function DigestView({ d, onReset }: { d: Digest; onReset: () => void }) {
  const f = d.framework;
  return (
    <div className="digest">
      <div className="digest-head">
        <span className={`mode ${d.mode === "llm" ? "ai" : "tpl"}`}>
          {d.mode === "llm" ? `AI · ${d.model}` : "Offline template (add an Anthropic key for AI prose)"}
        </span>
        <button className="ghost" onClick={onReset}>← New plan</button>
      </div>

      <div className="panel framework">
        <div className="fw-label">{f.label} framework</div>
        <AllocBar equity={f.equity} debt={f.debt} gold={f.gold} />
      </div>

      <div className="panel">
        <Markdown md={d.digest_md} />
      </div>

      <MarketPulse snap={d.market_snapshot} />
      <Sources list={d.sources} />

      <p className="disclaimer">{d.disclaimer}</p>
    </div>
  );
}

function AllocBar({ equity, debt, gold }: { equity: number; debt: number; gold: number }) {
  const seg = (v: number, cls: string, name: string) =>
    v > 0 ? (
      <div className={`seg ${cls}`} style={{ width: `${v}%` }} title={`${name} ${v}%`}>
        {v}%
      </div>
    ) : null;
  return (
    <>
      <div className="allocbar">
        {seg(equity, "eq", "Equity")}
        {seg(debt, "db", "Debt")}
        {seg(gold, "gd", "Gold")}
      </div>
      <div className="legend">
        <span><i className="dot eq" /> Equity</span>
        <span><i className="dot db" /> Debt</span>
        <span><i className="dot gd" /> Gold</span>
      </div>
    </>
  );
}

function MarketPulse({ snap }: { snap: MarketSnapshot }) {
  if (!snap.date) return null;
  return (
    <div className="panel pulse">
      <div className="panel-title">
        Market snapshot · {snap.date}{" "}
        <span className="muted">(context only, not suggestions)</span>
      </div>
      <div className="pulse-cols">
        <div>
          <div className="muted small">Movers up</div>
          {snap.gainers.slice(0, 5).map((m) => (
            <div key={m.symbol} className="row">
              <span>{m.symbol}</span>
              <span className="pos">{m.change_pct > 0 ? "+" : ""}{m.change_pct}%</span>
            </div>
          ))}
        </div>
        <div>
          <div className="muted small">Movers down</div>
          {snap.losers.slice(0, 5).map((m) => (
            <div key={m.symbol} className="row">
              <span>{m.symbol}</span>
              <span className="neg">{m.change_pct}%</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Sources({ list }: { list: Source[] }) {
  if (!list.length) return null;
  return (
    <div className="panel sources">
      <div className="panel-title">Sources — headlines scanned</div>
      <ol>
        {list.map((s) => (
          <li key={s.n}>
            <a href={s.url} target="_blank" rel="noreferrer">{s.title}</a>
            <span className="muted"> — {s.source}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Tiny Markdown renderer: ## headings, - bullets, **bold**, _italic_, blank lines. */
function Markdown({ md }: { md: string }) {
  const lines = md.split("\n");
  const out: JSX.Element[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) {
      out.push(
        <ul key={`ul-${out.length}`}>
          {list.map((t, i) => <li key={i}>{inline(t)}</li>)}
        </ul>
      );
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
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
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
