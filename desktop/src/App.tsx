import { useEffect, useMemo, useState } from "react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { api, rupees, type Field, type Goal, type Plan, type ScanStatus } from "./api";

type Phase = "intake" | "scanning" | "plan" | "error";

const BUCKET_COLOR: Record<string, string> = {
  equity_large: "#4f8cff",
  equity_mid: "#36c2a6",
  equity_small: "#8b5cf6",
  equity_intl: "#f0883e",
  debt: "#6b7280",
  gold: "#eab308",
  cash: "#9ca3af",
};

const DEFAULTS: Record<string, any> = {
  lump_sum: "",
  monthly: "",
  horizon_years: "",
  goal: "wealth",
  risk: "moderate",
  age: "",
  emergency_fund_months: "",
  constraints: "",
  existing_note: "",
};

export function App() {
  const [phase, setPhase] = useState<Phase>("intake");
  const [fields, setFields] = useState<Field[]>([]);
  const [form, setForm] = useState<Record<string, any>>({ ...DEFAULTS });
  const [status, setStatus] = useState<ScanStatus | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState<string>("");
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    api.questions().then((q) => setFields(q.fields)).catch(() => setFields([]));
    api.scanStatus().then(setStatus).catch(() => setStatus(null));
  }, []);

  const set = (id: string, v: any) => setForm((f) => ({ ...f, [id]: v }));

  async function refreshScan() {
    setRefreshing(true);
    try {
      await api.scanRefresh();
      setStatus(await api.scanStatus());
    } catch (e: any) {
      setError(String(e.message || e));
    } finally {
      setRefreshing(false);
    }
  }

  async function submit() {
    const goal: Goal = {
      lump_sum: Number(form.lump_sum) || 0,
      monthly: Number(form.monthly) || 0,
      horizon_years: Number(form.horizon_years) || 0,
      goal: form.goal || "wealth",
      risk: form.risk || "moderate",
      age: form.age ? Number(form.age) : null,
      emergency_fund_months: Number(form.emergency_fund_months) || 0,
      constraints: String(form.constraints || "")
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean),
      existing_note: form.existing_note || null,
    };
    if (!goal.horizon_years || (!goal.lump_sum && !goal.monthly)) {
      setError("Enter a horizon and at least a lump sum or a monthly amount.");
      return;
    }
    setError("");
    setPhase("scanning");
    try {
      const p = await api.plan(goal);
      setPlan(p);
      setPhase("plan");
    } catch (e: any) {
      setError(
        `Couldn't reach the local engine at 127.0.0.1:8787 (${e.message || e}). ` +
          `Is the core running?`
      );
      setPhase("error");
    }
  }

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="logo">₹</span> Stock Crowler
        </div>
        {status && (
          <div className="scanbar">
            {status.ready ? (
              <>
                Scanned <b>{status.universe_size.toLocaleString("en-IN")}</b> NSE stocks ·{" "}
                <b>{status.nav_rows.toLocaleString("en-IN")}</b> funds ·{" "}
                <b>{status.news_headlines}</b> headlines · as of {status.as_of}
              </>
            ) : (
              <>No market data yet — refresh to scan.</>
            )}
            <button className="link" onClick={refreshScan} disabled={refreshing}>
              {refreshing ? "scanning…" : "↻ refresh"}
            </button>
          </div>
        )}
      </header>

      {phase === "intake" && (
        <Intake fields={fields} form={form} set={set} submit={submit} error={error} />
      )}
      {phase === "scanning" && <Scanning status={status} />}
      {phase === "error" && (
        <div className="panel error">
          <p>{error}</p>
          <button onClick={() => setPhase("intake")}>Back</button>
        </div>
      )}
      {phase === "plan" && plan && (
        <PlanView plan={plan} onRestart={() => setPhase("intake")} />
      )}
    </div>
  );
}

function Intake(props: {
  fields: Field[];
  form: Record<string, any>;
  set: (id: string, v: any) => void;
  submit: () => void;
  error: string;
}) {
  const { fields, form, set, submit, error } = props;
  return (
    <div className="panel intake">
      <h1>Tell me your plan.</h1>
      <p className="sub">
        The more you tell me, the better I can scan the market and build a plan with
        reasons. Nothing leaves your machine except an optional AI write-up.
      </p>
      <div className="grid">
        {fields.map((f) => (
          <label key={f.id} className={f.type === "textarea" ? "wide" : ""}>
            <span>{f.label}</span>
            {f.type === "select" ? (
              <select value={form[f.id]} onChange={(e) => set(f.id, e.target.value)}>
                {f.options!.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : f.type === "textarea" ? (
              <textarea
                placeholder={f.placeholder}
                value={form[f.id]}
                onChange={(e) => set(f.id, e.target.value)}
              />
            ) : (
              <input
                type="number"
                placeholder={f.placeholder}
                min={f.min}
                max={f.max}
                value={form[f.id]}
                onChange={(e) => set(f.id, e.target.value)}
              />
            )}
          </label>
        ))}
      </div>
      {error && <p className="err">{error}</p>}
      <button className="go" onClick={submit}>
        Scan the market & build my plan →
      </button>
    </div>
  );
}

function Scanning({ status }: { status: ScanStatus | null }) {
  const steps = [
    `Reading ${status?.universe_size?.toLocaleString("en-IN") ?? "the"} NSE tickers & prices`,
    "Checking mutual-fund NAVs",
    "Scanning the news feed",
    "Matching instruments to your goals",
    "Writing the reasons",
  ];
  return (
    <div className="panel scanning">
      <div className="spinner" />
      <h2>Scanning the market…</h2>
      <ul>
        {steps.map((s, i) => (
          <li key={i} style={{ animationDelay: `${i * 0.25}s` }}>
            {s}
          </li>
        ))}
      </ul>
    </div>
  );
}

function PlanView({ plan, onRestart }: { plan: Plan; onRestart: () => void }) {
  const legs = plan.legs.filter((l) => l.target_pct > 0);
  const pieData = useMemo(
    () => legs.map((l) => ({ name: l.label, value: l.target_pct, bucket: l.bucket })),
    [legs]
  );
  const cr = plan.projection.corpus_range;

  return (
    <div className="plan">
      <div className="planhead">
        <h1>Your plan</h1>
        <button className="link" onClick={onRestart}>
          ← start over
        </button>
      </div>

      {plan.narrative && (
        <div className="panel narrative">
          {plan.narrative.text.split("\n\n").map((p, i) => (
            <p key={i}>{p}</p>
          ))}
          <div className="tag">
            {plan.narrative.source === "llm"
              ? `AI write-up (${plan.narrative.model})`
              : "Generated write-up"}
          </div>
        </div>
      )}

      <div className="row">
        <div className="panel chartcard">
          <h3>How your money is split</h3>
          <div style={{ width: "100%", height: 240 }}>
            <ResponsiveContainer>
              <PieChart>
                <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={95} paddingAngle={2}>
                  {pieData.map((d) => (
                    <Cell key={d.bucket} fill={BUCKET_COLOR[d.bucket] || "#888"} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: any) => `${v}%`} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="legend">
            {pieData.map((d) => (
              <span key={d.bucket}>
                <i style={{ background: BUCKET_COLOR[d.bucket] }} /> {d.name} {d.value}%
              </span>
            ))}
          </div>
        </div>

        <div className="panel projcard">
          <h3>Where this could land in {plan.projection.horizon_years}y</h3>
          <div className="bignum">{rupees(cr.expected)}</div>
          <div className="range">
            <span>low {rupees(cr.low)}</span>
            <span>high {rupees(cr.high)}</span>
          </div>
          <dl>
            <div><dt>You invest</dt><dd>{rupees(plan.projection.total_invested)}</dd></div>
            <div><dt>Assumed return</dt><dd>{plan.projection.expected_return_pct}%/yr</dd></div>
          </dl>
          <p className="fine">{plan.projection.basis}</p>
        </div>
      </div>

      {plan.buffer_warning && <div className="panel warn">⚠ {plan.buffer_warning}</div>}

      <div className="panel">
        <h3>The instruments & why</h3>
        <table className="legs">
          <thead>
            <tr>
              <th>Sleeve</th><th>%</th><th>Instrument</th><th>Price</th>
              <th>Lump</th><th>Monthly</th><th>Reason</th>
            </tr>
          </thead>
          <tbody>
            {legs.map((l) => (
              <tr key={l.bucket}>
                <td><i className="dot" style={{ background: BUCKET_COLOR[l.bucket] }} />{l.label}</td>
                <td>{l.target_pct}%</td>
                <td>
                  {l.instrument ? (
                    <><b>{l.instrument.symbol}</b><br /><span className="muted">{l.instrument.name}</span></>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
                <td>{l.evidence ? `₹${l.evidence.close}` : "—"}</td>
                <td>{l.lump_amount ? rupees(l.lump_amount) : "—"}</td>
                <td>{l.monthly_amount ? rupees(l.monthly_amount) : "—"}</td>
                <td className="why">{l.instrument?.why || l.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {plan.satellites.length > 0 && (
        <div className="panel">
          <h3>Satellite stock ideas <span className="muted">— research these yourself, not buy calls</span></h3>
          <div className="sats">
            {plan.satellites.map((s) => (
              <div className="sat" key={s.symbol}>
                <div className="satsym">{s.symbol} <span className="muted">₹{s.close}</span></div>
                <ul>{s.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
              </div>
            ))}
          </div>
        </div>
      )}

      <p className="disclaimer">{plan.disclaimer}</p>
    </div>
  );
}
