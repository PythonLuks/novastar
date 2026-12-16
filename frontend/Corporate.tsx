import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cents, money, request, today } from "./client";
import type { Org, Entry } from "./main";
import { t } from "./pt-BR";

type Employee = {
  id: string;
  full_name: string;
  position: string;
  department: string;
  salary: string;
  benefits: string;
  email: string | null;
  active: boolean;
};
type DocumentRow = {
  id: string;
  title: string;
  category: string;
  expires: string | null;
  full_name: string | null;
  created_at: string;
};
const kinds = [
  "revenue",
  "deductions",
  "cost",
  "operating",
  "financial",
  "tax",
] as const;
type Kind = (typeof kinds)[number];
type Recognition = {
  id: string;
  description: string;
  amount: string;
  period: string;
  kind: Kind | "expense";
  source_id: string | null;
  reversal_of: string | null;
  reversed: boolean;
};
type View = "people" | "documents" | "statementDre";
type Save = (payload: object, suffix?: string) => Promise<boolean>;
const decimal = (value: FormDataEntryValue | null) =>
  String(value).replace(",", ".");
const date = (value: string) => value.split("-").reverse().join("/");

export function Portal({ org }: { org: Org }) {
  const [view, setView] = useState<"people" | "documents">("people");
  return (
    <>
      <nav className="tabs">
        {(["people", "documents"] as const).map((key) => (
          <button
            key={key}
            aria-current={view === key ? "page" : undefined}
            onClick={() => setView(key)}
          >
            {key === "people" ? t.personal : t.documents}
          </button>
        ))}
      </nav>
      <Corporate org={org} view={view} entries={[]} />
    </>
  );
}
export function Corporate({
  org,
  view,
  entries,
}: {
  org: Org;
  view: View;
  entries: Entry[];
}) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const base = "ledger/" + org.id + "/";
  const route =
    view === "people"
      ? "employees"
      : view === "documents"
        ? "documents"
        : "income";
  const people = useQuery<Employee[]>({
    queryKey: ["ledger", org.id, "employees", org.email],
    queryFn: () => request(base + "employees"),
    enabled: view === "people" || (view === "documents" && org.is_admin),
  });
  const docs = useQuery<DocumentRow[]>({
    queryKey: ["ledger", org.id, "documents", org.email],
    queryFn: () => request(base + "documents"),
    enabled: view === "documents",
  });
  const records = useQuery<Recognition[]>({
    queryKey: ["ledger", org.id, "income"],
    queryFn: () => request(base + "income"),
    enabled: view === "statementDre",
  });
  const save: Save = async (payload, suffix = "") => {
    if (busy) return false;
    setError("");
    setSaved(false);
    setBusy(true);
    try {
      await request(
        base + route + suffix,
        payload instanceof FormData ? payload : JSON.stringify(payload),
      );
      await client.invalidateQueries({ queryKey: ["ledger", org.id] });
      setSaved(true);
      return true;
    } catch (e) {
      setError(
        e instanceof Error &&
          [t.conflict, t.locked, t.badUpload].includes(e.message)
          ? e.message
          : view === "people"
            ? t.linkError
            : t.error,
      );
      return false;
    } finally {
      setBusy(false);
    }
  };
  const active =
    view === "people" ? people : view === "documents" ? docs : records;
  if (active.isError)
    return <button onClick={() => active.refetch()}>{t.retry}</button>;
  if (active.isPending) return <p>{t.loading}</p>;
  return (
    <section className="operations page">
      <div className="heading">
        <h1>
          {view === "statementDre"
            ? t.dreTitle
            : view === "people" && !org.is_admin
              ? t.personal
              : t[view]}
        </h1>
        {view === "statementDre" && (
          <button onClick={() => window.print()}>{t.print}</button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {saved && <p role="status">{t.success}</p>}
      <fieldset disabled={busy}>
        {view === "people" ? (
          <People rows={people.data ?? []} admin={org.is_admin} save={save} />
        ) : view === "documents" ? (
          <Documents
            rows={docs.data ?? []}
            people={people.data ?? []}
            admin={org.is_admin}
            base={base}
            save={save}
          />
        ) : (
          <Income
            entries={entries}
            rows={records.data ?? []}
            admin={org.is_admin}
            save={save}
          />
        )}
      </fieldset>
    </section>
  );
}

function People({
  rows,
  admin,
  save,
}: {
  rows: Employee[];
  admin: boolean;
  save: Save;
}) {
  const [edit, setEdit] = useState<Employee | null>(null);
  const total = rows
    .filter((e) => e.active)
    .reduce((s, e) => s + cents(e.salary) + cents(e.benefits), 0n);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (
      await save({
        ...Object.fromEntries(data),
        id: edit?.id ?? crypto.randomUUID(),
        salary: decimal(data.get("salary")),
        benefits: decimal(data.get("benefits")),
        active: data.has("active"),
      })
    ) {
      setEdit(null);
      form.reset();
    }
  }
  return (
    <>
      <div className="totals">
        <div>
          {t.monthlyCost}
          <strong>{money(total)}</strong>
        </div>
      </div>
      {admin && (
        <details
          className="panel"
          id="employee-form"
          open={!!edit || undefined}
        >
          <summary>{edit ? t.editEmployee : t.newEmployee}</summary>
          <form
            className="corporate-form"
            key={edit?.id ?? "new"}
            onSubmit={submit}
          >
            <label>
              {t.fullName}
              <input
                name="name"
                required
                maxLength={120}
                defaultValue={edit?.full_name}
              />
            </label>
            <label>
              {t.job}
              <input
                name="position"
                required
                maxLength={100}
                defaultValue={edit?.position}
              />
            </label>
            <label>
              {t.department}
              <input
                name="department"
                required
                maxLength={100}
                defaultValue={edit?.department}
              />
            </label>
            <label>
              {t.linkedEmail}
              <input
                type="email"
                name="email"
                defaultValue={edit?.email ?? ""}
              />
            </label>
            {(["salary", "benefits"] as const).map((key) => (
              <label key={key}>
                {t[key]}
                <input
                  name={key}
                  inputMode="decimal"
                  required
                  pattern="[0-9]{1,16}([,.][0-9]{1,2})?"
                  defaultValue={edit?.[key].replace(".", ",") ?? "0,00"}
                />
              </label>
            ))}
            <small>{t.employeeScope}</small>
            <label className="toggle">
              <input
                type="checkbox"
                name="active"
                defaultChecked={edit?.active ?? true}
              />
              {t.activeEmployee}
            </label>
            {edit && (
              <button type="button" onClick={() => setEdit(null)}>
                {t.cancel}
              </button>
            )}
            <button className="primary">{t.saveEmployee}</button>
          </form>
        </details>
      )}
      <div className="account-list">
        {!rows.length && <p className="empty">{t.unlinked}</p>}
        {rows.map((e) => (
          <article key={e.id}>
            <div>
              {e.full_name}
              {!e.active && " · " + t.inactive}
              <small>
                {e.position} · {e.department}
              </small>
              <small>{e.email}</small>
            </div>
            <div>
              {money(cents(e.salary))}
              <small>
                {t.benefits} · {money(cents(e.benefits))}
              </small>
            </div>
            {admin && (
              <button
                onClick={() => {
                  setEdit(e);
                  document.getElementById("employee-form")?.scrollIntoView();
                }}
              >
                {t.editEmployee}
              </button>
            )}
          </article>
        ))}
      </div>
    </>
  );
}

function Documents({
  rows,
  people,
  admin,
  base,
  save,
}: {
  rows: DocumentRow[];
  people: Employee[];
  admin: boolean;
  base: string;
  save: Save;
}) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    data.set("id", crypto.randomUUID());
    for (const key of ["expires", "employee"])
      if (!data.get(key)) data.delete(key);
    if (await save(data)) form.reset();
  }
  const limit = new Date(today() + "T12:00:00Z");
  limit.setUTCDate(limit.getUTCDate() + 30);
  return (
    <>
      {admin && (
        <section className="panel">
          <form className="corporate-form" onSubmit={submit}>
            <label>
              {t.docTitle}
              <input name="title" required maxLength={120} />
            </label>
            <label>
              {t.category}
              <input name="category" required maxLength={60} />
            </label>
            <label>
              {t.recipient}
              <select name="employee">
                <option value="">{t.privateDoc}</option>
                {people
                  .filter((p) => p.active)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} · {p.email ?? t.unlinked}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              {t.expires}
              <input type="date" name="expires" />
            </label>
            <label>
              {t.file}
              <input
                required
                type="file"
                accept=".pdf,.png,.jpg,.jpeg"
                name="file"
              />
            </label>
            <button className="primary">{t.uploadDoc}</button>
          </form>
        </section>
      )}
      <div className="account-list">
        {!rows.length && <p className="empty">{t.noDocs}</p>}
        {rows.map((d) => (
          <article key={d.id}>
            <div>
              {d.title}
              <small>
                {d.category} · {d.full_name ?? t.privateDoc} ·{" "}
                {date(d.created_at.slice(0, 10))}
              </small>
            </div>
            {d.expires && (
              <span
                className={
                  d.expires <= limit.toISOString().slice(0, 10) ? "late" : ""
                }
              >
                {d.expires < today()
                  ? t.expiredDoc
                  : d.expires <= limit.toISOString().slice(0, 10)
                    ? t.expiring
                    : t.expires}{" "}
                · {date(d.expires)}
              </span>
            )}
            <a download href={"/api/" + base + "documents/" + d.id}>
              {t.download}
            </a>
          </article>
        ))}
      </div>
    </>
  );
}

function Income({
  rows,
  admin,
  entries,
  save,
}: {
  rows: Recognition[];
  admin: boolean;
  entries: Entry[];
  save: Save;
}) {
  const [month, setMonth] = useState(today().slice(0, 7));
  const [source, setSource] = useState("");
  const period = month + "-01";
  const used = new Set(rows.map((r) => r.source_id));
  const available = entries.filter(
    (e) => !e.destination && !e.reversal_of && !e.reversed && !used.has(e.id),
  );
  const original = available.find((e) => e.id === source);
  const current = rows.filter((r) => r.period === period);
  const sum = (key: Kind) =>
    current
      .filter((r) => r.kind === (key === "operating" ? "expense" : key))
      .reduce((s, r) => s + cents(r.amount), 0n);
  const net = sum("revenue") + sum("deductions");
  const gross = net + sum("cost");
  const operating = gross + sum("operating");
  const profit = operating + sum("financial") + sum("tax");
  const lines: [string, bigint, boolean?][] = [
    [t.revenue, sum("revenue")],
    [t.deductions, sum("deductions")],
    [t.netRevenue, net, true],
    [t.cost, sum("cost")],
    [t.gross, gross, true],
    [t.operating, sum("operating")],
    [t.operatingResult, operating, true],
    [t.financial, sum("financial")],
    [t.tax, sum("tax")],
    [t.profit, profit, true],
  ];
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const kind = data.get("kind");
    if (
      await save({
        id: crypto.randomUUID(),
        period,
        kind: kind === "operating" ? "expense" : kind,
        amount: original?.amount ?? decimal(data.get("amount")),
        description: data.get("description"),
        source: source || null,
      })
    ) {
      form.reset();
      setSource("");
    }
  }
  return (
    <>
      <section className="panel">
        <label>
          {t.period}
          <input
            type="month"
            value={month}
            onChange={(e) => {
              if (e.target.value) setMonth(e.target.value);
            }}
          />
        </label>
        <small>{t.dreHint}</small>
        {current.length ? (
          lines.map(([name, value, subtotal]) => (
            <div key={name} className={subtotal ? "line subtotal" : "line"}>
              <span>{name}</span>
              <strong>{money(value)}</strong>
            </div>
          ))
        ) : (
          <p>{t.emptyDre}</p>
        )}
      </section>
      {admin && (
        <section className="panel">
          <form onSubmit={submit} className="corporate-form">
            <label>
              {t.sourceEntry}
              <select
                value={source}
                onChange={(e) => setSource(e.target.value)}
              >
                <option value="">{t.manual}</option>
                {available.map((e) => (
                  <option key={e.id} value={e.id}>
                    {date(e.settled)} · {e.description} ·{" "}
                    {money(cents(e.amount))}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t.kind}
              <select
                name="kind"
                key={source}
                defaultValue={
                  original && cents(original.amount) < 0n
                    ? "operating"
                    : "revenue"
                }
              >
                {kinds.map((k) => (
                  <option key={k} value={k}>
                    {t[k]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t.description}
              <input
                key={source}
                name="description"
                required
                maxLength={120}
                defaultValue={original?.description}
              />
            </label>
            <label>
              {t.amount}
              <input
                key={source}
                name="amount"
                required
                readOnly={!!original}
                defaultValue={original?.amount.replace(".", ",")}
                pattern="-?[0-9]{1,16}([,.][0-9]{1,2})?"
              />
            </label>
            <small>{t.dreSign}</small>
            <button className="primary">{t.record}</button>
          </form>
        </section>
      )}
      {rows
        .filter((r) => r.period <= period)
        .map((r) => (
          <div className="line" key={r.id}>
            <span>
              {r.period.slice(0, 7)} · {r.description} ·{" "}
              {r.kind === "expense" ? t.operating : t[r.kind]}
              {r.reversal_of
                ? " · " + t.reversal
                : r.reversed
                  ? " · " + t.reversed
                  : ""}
            </span>
            <strong>{money(cents(r.amount))}</strong>
            {admin && !r.reversal_of && !r.reversed && (
              <button
                onClick={() => {
                  if (confirm(t.reverseDre))
                    void save({ period }, "/" + r.id + "/reverse");
                }}
              >
                {t.reverse}
              </button>
            )}
          </div>
        ))}
    </>
  );
}
