import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { money, cents, request, today } from "./client";
import { t } from "./pt-BR";
import type { Account } from "./Finance";
import type { Entry, Org } from "./main";
import { parseStatement, type Line } from "./statement";

type BankRow = {
  id: string;
  account_id: string;
  description: string;
  amount: string;
  settled: string;
  movement_id: string | null;
};
type Role = "reader" | "writer" | "admin" | "remove" | "portal";
type Member = { email: string; role: Role };
type EventRow = {
  id: number;
  action: string;
  actor: string;
  recorded_at: string;
};
type Budget = { period: string; amount: string };
type Props = {
  view: "bank" | "team" | "report";
  org: Org;
  accounts: Account[];
  entries: Entry[];
  refresh: () => Promise<void>;
};
type Save = (
  route: string,
  payload: object,
  message?: string,
) => Promise<boolean>;
const date = (day: string) => day.split("-").reverse().join("/");
function useResource<T>(org: Org, name: string, enabled: boolean) {
  return useQuery<T[]>({
    queryKey: ["ledger", org.id, name],
    queryFn: () => request("ledger/" + org.id + "/" + name),
    enabled,
  });
}
export function Operations({ view, org, accounts, entries, refresh }: Props) {
  const [busy, setBusy] = useState(false);
  const [notice, notify] = useState("");
  const [error, fail] = useState("");
  const bank = useResource<BankRow>(org, "bank", view === "bank");
  const budgets = useResource<Budget>(org, "budgets", view === "report");
  const members = useResource<Member>(org, "members", view === "team");
  const audit = useResource<EventRow>(org, "audit", view === "team");
  const closing = useQuery<{ closed_through: string | null }>({
    queryKey: ["ledger", org.id, "closing"],
    queryFn: () => request("ledger/" + org.id + "/closing"),
    enabled: view === "report",
  });
  const active =
    view === "team"
      ? [members, audit]
      : view === "bank"
        ? [bank]
        : [budgets, closing];
  const save: Save = async (route, payload, message = t.success) => {
    if (busy) return false;
    setBusy(true);
    notify("");
    fail("");
    try {
      await request("ledger/" + org.id + "/" + route, JSON.stringify(payload));
      await refresh();
      notify(message);
      return true;
    } catch (e) {
      fail(
        e instanceof Error && [t.conflict, t.locked].includes(e.message)
          ? e.message
          : t.error,
      );
      return false;
    } finally {
      setBusy(false);
    }
  };
  if (active.some((q) => q.isError))
    return (
      <button onClick={refresh}>
        {t.error} {t.retry}
      </button>
    );
  if (active.some((q) => q.isPending)) return <p>{t.loading}</p>;
  return (
    <section className="operations">
      <div className="heading">
        <h1>{view === "report" ? t.cashReport : t[view]}</h1>
        {view === "report" && (
          <button className="secondary" onClick={() => window.print()}>
            <Download />
            {t.print}
          </button>
        )}
      </div>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={busy}>
        {view === "report" ? (
          <Report
            organization={org.name}
            entries={entries}
            accounts={accounts}
            budgets={budgets.data ?? []}
            manager={org.is_admin}
            closed={closing.data?.closed_through ?? null}
            save={save}
          />
        ) : view === "bank" ? (
          <Bank
            accounts={accounts}
            entries={entries}
            lines={bank.data ?? []}
            write={org.can_write}
            manager={org.is_admin}
            save={save}
          />
        ) : (
          <Team
            org={org}
            members={members.data ?? []}
            events={audit.data ?? []}
            save={save}
          />
        )}
      </fieldset>
    </section>
  );
}

function Report({
  organization,
  entries,
  accounts,
  budgets,
  manager,
  closed,
  save,
}: {
  entries: Entry[];
  accounts: Account[];
  budgets: Budget[];
  organization: string;
  manager: boolean;
  closed: string | null;
  save: Save;
}) {
  const [month, setMonth] = useState(today().slice(0, 7));
  const rows = entries.filter(
    (e) => !e.destination && e.settled.startsWith(month),
  );
  const end = new Date(
    Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0),
  )
    .toISOString()
    .slice(0, 10);
  const locked = !!closed && closed >= end;
  const byId = new Map(entries.map((e) => [e.id, e]));
  const budget = budgets.find((b) => b.period.startsWith(month));
  const grouped = new Map<string, Entry[]>();
  let income = 0n,
    expenses = 0n;
  const totals = new Map<string, bigint>();
  for (const e of rows) {
    const value = cents(e.amount);
    const original = e.reversal_of ? byId.get(e.reversal_of) : e;
    if (original && cents(original.amount) < 0n) expenses -= value;
    else income += value;
    totals.set(e.account_id, (totals.get(e.account_id) ?? 0n) + value);
    if (value < 0n && !e.reversed && !e.reversal_of) {
      const key = JSON.stringify([
        e.account_id,
        e.settled,
        e.amount,
        e.description.toLocaleLowerCase("pt-BR").trim(),
      ]);
      const group = grouped.get(key) ?? [];
      group.push(e);
      grouped.set(key, group);
    }
  }
  const duplicates = [...grouped.values()].filter((group) => group.length > 1);
  const history = new Map<string, bigint>();
  for (const entry of entries) {
    if (entry.destination) continue;
    const key = entry.settled.slice(0, 7);
    history.set(key, (history.get(key) ?? 0n) + cents(entry.amount));
  }
  const months = Array.from({ length: 6 }, (_, index) => {
    const first = new Date(month + "-01T00:00:00Z");
    first.setUTCMonth(first.getUTCMonth() - 5 + index);
    const key = first.toISOString().slice(0, 7);
    const label = first.toLocaleDateString("pt-BR", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
    return { key, label, value: history.get(key) };
  });
  const absolute = (n: bigint) => (n < 0n ? -n : n);
  const peak = months.reduce((max, row) => {
    const size = absolute(row.value ?? 0n);
    return size > max ? size : max;
  }, 1n);
  const difference = budget ? cents(budget.amount) - expenses : null;
  return (
    <>
      <section className="projection">
        <label>
          {t.month}
          <input
            type="month"
            value={month}
            onChange={(e) => {
              if (/^[1-9]\d{3}-\d{2}$/.test(e.target.value))
                setMonth(e.target.value);
            }}
          />
        </label>
        <div className="totals">
          {[
            [t.in, income],
            [t.out, expenses],
            [t.net, income - expenses],
          ].map(([name, total]) => (
            <div key={String(name)}>
              {name}
              <strong>{money(total as bigint)}</strong>
            </div>
          ))}
        </div>
        <small>
          {organization} · {months[5].label} · {t.basis}
        </small>
      </section>
      <section className="panel">
        <h2>{t.trend}</h2>
        <div className="history">
          {months.map(({ key, label, value }) => (
            <button
              key={key}
              aria-pressed={key === month}
              onClick={() => setMonth(key)}
            >
              <span>{label}</span>
              <span className="track" aria-hidden="true">
                <i
                  className={
                    value !== undefined && value < 0n ? "negative" : ""
                  }
                  style={{
                    width:
                      Number((absolute(value ?? 0n) * 5000n) / peak) / 100 +
                      "%",
                  }}
                />
              </span>
              <strong>{value === undefined ? t.unknown : money(value)}</strong>
            </button>
          ))}
        </div>
        <small>{t.trendHint}</small>
      </section>
      <section className="panel">
        <h2>{t.budget}</h2>
        <div className="totals">
          <div>
            {t.limit}
            <strong>{budget ? money(cents(budget.amount)) : t.noLimit}</strong>
          </div>
          {difference !== null && (
            <div className={difference < 0n ? "late" : ""}>
              {difference < 0n ? t.over : t.remaining}
              <strong>
                {money(difference < 0n ? -difference : difference)}
              </strong>
            </div>
          )}
        </div>
        {manager && !locked && (
          <form
            key={month}
            onSubmit={(e) => {
              e.preventDefault();
              const amount = String(
                new FormData(e.currentTarget).get("limit"),
              ).replace(",", ".");
              void save("budgets", { period: month + "-01", amount });
            }}
          >
            <input
              aria-label={t.limit}
              name="limit"
              inputMode="decimal"
              pattern="[0-9]{1,16}([,.][0-9]{1,2})?"
              required
              defaultValue={budget?.amount.replace(".", ",")}
            />
            <button className="primary">{t.saveBudget}</button>
          </form>
        )}
      </section>
      <section className="panel">
        <h2>{t.perAccount}</h2>
        {closed && (
          <p>
            {t.closed} {date(closed)}
          </p>
        )}
        {manager && !locked && end < today() && (
          <button
            className="secondary"
            onClick={() => {
              if (confirm(t.closePrompt + " " + date(end)))
                void save("closing", { through: end });
            }}
          >
            {t.closeMonth} · {date(end)}
          </button>
        )}
        {accounts.map((a) => (
          <div className="line" key={a.id}>
            <span>{a.name}</span>
            <strong>{money(totals.get(a.id) ?? 0n)}</strong>
          </div>
        ))}
      </section>
      <section className="panel">
        <h2>{t.duplicates}</h2>
        <p>{duplicates.length ? t.duplicateRule : t.noDuplicates}</p>
        {duplicates.map((group) => (
          <div className="line" key={group[0].id}>
            <span>
              {date(group[0].settled)} ·{" "}
              {accounts.find((a) => a.id === group[0].account_id)?.name} ·{" "}
              {group[0].description}
            </span>
            <strong>
              {group.length} × {money(cents(group[0].amount))}
            </strong>
          </div>
        ))}
      </section>
    </>
  );
}

function Bank({
  accounts,
  entries,
  lines,
  write,
  manager,
  save,
}: {
  accounts: Account[];
  entries: Entry[];
  lines: BankRow[];
  write: boolean;
  manager: boolean;
  save: Save;
}) {
  const [account, choose] = useState(accounts[0].id);
  const [preview, setPreview] = useState<Line[]>([]);
  const [error, setError] = useState(false);
  const [reading, setReading] = useState(false);
  const rows = lines.filter((line) => line.account_id === account);
  const linked = new Set(rows.map((r) => r.movement_id));
  async function read(file?: File) {
    setPreview([]);
    setError(false);
    if (!file) return;
    setReading(true);
    try {
      setPreview(await parseStatement(file));
    } catch {
      setError(true);
    } finally {
      setReading(false);
    }
  }
  return (
    <>
      <section className="panel">
        <label>
          {t.account}
          <select
            disabled={reading}
            value={account}
            onChange={(e) => {
              choose(e.target.value);
              setPreview([]);
              setError(false);
            }}
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        {write && (
          <>
            <label>
              {t.bankFile}
              <input
                disabled={reading}
                type="file"
                accept=".csv,.ofx"
                onChange={(e) => {
                  void read(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            <small>{t.format}</small>
            {error && <p role="alert">{t.badFile}</p>}
            {!!preview.length && (
              <>
                <h2>
                  {t.preview} ({preview.length})
                </h2>
                <div className="preview">
                  {preview.map((line) => (
                    <div className="line" key={line.externalId}>
                      <span>
                        {date(line.date)} · {line.description}
                      </span>
                      <strong>{money(cents(line.amount))}</strong>
                    </div>
                  ))}
                </div>
                <div className="actions">
                  <button
                    className="primary"
                    onClick={async () => {
                      if (
                        await save(
                          "bank",
                          { account, lines: preview },
                          t.imported,
                        )
                      )
                        setPreview([]);
                    }}
                  >
                    {t.importLines}
                  </button>
                  <button onClick={() => setPreview([])}>{t.cancel}</button>
                </div>
              </>
            )}
          </>
        )}
      </section>
      {write && !!rows.length && <p>{t.bankHint}</p>}
      <div className="account-list">
        {!rows.length && <p className="empty">{t.noBank}</p>}
        {rows.map((row) => {
          const matches = entries.filter(
            (e) =>
              !e.reversed &&
              !e.reversal_of &&
              !linked.has(e.id) &&
              e.settled === row.settled &&
              ((e.account_id === account &&
                cents(e.amount) === cents(row.amount)) ||
                (e.destination === account &&
                  -cents(e.amount) === cents(row.amount))),
          );
          const route = "bank/" + row.id;
          return (
            <article key={row.id}>
              <div>
                {row.description}
                <small>
                  {date(row.settled)} ·{" "}
                  {row.movement_id ? t.matched : t.pending}
                </small>
              </div>
              <strong>{money(cents(row.amount))}</strong>
              {write &&
                (row.movement_id ? (
                  <button
                    onClick={() => {
                      if (confirm(t.unlinkConfirm))
                        void save(route, { create: false });
                    }}
                  >
                    {t.unmatch}
                  </button>
                ) : (
                  <>
                    {!!matches.length && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void save(route, {
                            create: false,
                            movement: new FormData(e.currentTarget).get(
                              "movement",
                            ),
                          });
                        }}
                      >
                        <select
                          required
                          name="movement"
                          aria-label={t.chooseMatch}
                          defaultValue=""
                        >
                          <option value="">{t.chooseMatch}</option>
                          {matches.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.description} · {m.id.slice(0, 8)}
                            </option>
                          ))}
                        </select>
                        <button className="secondary">{t.match}</button>
                      </form>
                    )}
                    {manager && (
                      <button
                        onClick={() => {
                          if (confirm(t.newMatchConfirm))
                            void save(route, { create: true });
                        }}
                      >
                        {t.createMatch}
                      </button>
                    )}
                  </>
                ))}
            </article>
          );
        })}
      </div>
    </>
  );
}

function Team({
  org,
  members,
  events,
  save,
}: {
  org: Org;
  members: Member[];
  events: EventRow[];
  save: Save;
}) {
  const roles = (["portal", "reader", "writer", "admin"] as const).map(
    (role) => (
      <option key={role} value={role}>
        {t[role]}
      </option>
    ),
  );
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    if (await save("members", Object.fromEntries(new FormData(form))))
      form.reset();
  }
  return (
    <>
      <section className="panel">
        <h2>{t.newUser}</h2>
        <form onSubmit={add}>
          <label>
            {t.email}
            <input name="email" type="email" required autoComplete="off" />
          </label>
          <label>
            {t.password}
            <input
              name="password"
              type="password"
              required
              minLength={12}
              autoComplete="new-password"
            />
          </label>
          <label>
            {t.role}
            <select name="role" defaultValue="reader">
              {roles}
            </select>
          </label>
          <button className="primary">{t.addUser}</button>
        </form>
        <small>{t.passwordRule}</small>
        <p>{t.roleHint}</p>
      </section>
      <div className="account-list">
        {members.map((m) => (
          <article key={m.email}>
            <div>
              {m.email}
              {m.role === "remove" && <small>{t.revoked}</small>}
            </div>
            {m.email === org.email ? (
              t[m.role]
            ) : (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void save("members", {
                      email: m.email,
                      role: new FormData(e.currentTarget).get("role"),
                    });
                  }}
                >
                  <select
                    aria-label={t.role}
                    name="role"
                    defaultValue={m.role === "remove" ? "reader" : m.role}
                    key={m.role}
                  >
                    {roles}
                  </select>
                  <button className="secondary">
                    {m.role === "remove" ? t.restoreAccess : t.saveRole}
                  </button>
                </form>
                {m.role !== "remove" && (
                  <button
                    onClick={() => {
                      if (confirm(t.removeQuestion))
                        void save("members", {
                          email: m.email,
                          role: "remove",
                        });
                    }}
                  >
                    {t.remove}
                  </button>
                )}
              </>
            )}
          </article>
        ))}
      </div>
      <section className="panel">
        <h2>{t.audit}</h2>
        {!events.length && t.noAudit}
        {events.map((e) => (
          <div className="line" key={e.id}>
            <span>
              {e.actor} · {e.action}
            </span>
            <small>
              {new Date(e.recorded_at).toLocaleString("pt-BR", {
                timeZone: "America/Sao_Paulo",
              })}
            </small>
          </div>
        ))}
      </section>
    </>
  );
}
