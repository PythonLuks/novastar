import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight, ChevronRight } from "lucide-react";
import { cents, money, today } from "./client";
import type { Entry } from "./main";
import type { Account, Bill } from "./Finance";
import { t } from "./pt-BR";

export function Classification() {
  return (
    <div className="classify">
      <label>
        {t.category}
        <input name="category" maxLength={60} list="categories" />
      </label>
      <label>
        {t.center}
        <input name="costCenter" maxLength={60} list="centers" />
      </label>
    </div>
  );
}

export function Overview({
  accounts,
  bills,
  entries,
  navigate,
  showBills,
}: {
  accounts: Account[];
  bills: Bill[];
  entries: Entry[];
  showBills: (filter: string) => void;
  navigate: (tab: "accounts" | "bills" | "ledger" | "report") => void;
}) {
  const [group, setGroup] = useState<"category" | "cost_center">("cost_center");
  const current = today();
  const month = current.slice(0, 7);
  const label = new Date(current + "T12:00:00").toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });
  const balance = accounts.every((a) => a.balance !== null)
    ? accounts.reduce((s, a) => s + cents(a.balance!), 0n)
    : null;
  const pending = bills.filter((b) => !b.payment);
  const overdue = pending.filter((b) => b.due < current);
  const approvals = pending.filter((b) => b.needs_approval && !b.approved_by);
  const byId = new Map(entries.map((e) => [e.id, e]));
  const groups = new Map<string, bigint>();
  let income = 0n,
    expense = 0n;
  for (const row of entries) {
    if (row.destination || !row.settled.startsWith(month)) continue;
    const original = (row.reversal_of && byId.get(row.reversal_of)) || row;
    if (cents(original.amount) > 0n) {
      income += cents(row.amount);
      continue;
    }
    expense -= cents(row.amount);
    const key = row[group] || t.other;
    groups.set(key, (groups.get(key) ?? 0n) - cents(row.amount));
  }
  const ranked = [...groups.entries()].sort((a, b) =>
    a[1] === b[1] ? 0 : a[1] > b[1] ? -1 : 1,
  );
  const peak = ranked[0]?.[1] ?? 0n;
  return (
    <section className="overview">
      <div className="heading">
        <h1>{t.overview}</h1>
        <span>{label}</span>
      </div>
      <div className="summary">
        <div className="result">
          <span>{t.cash}</span>
          <strong>{balance === null ? t.unknown : money(balance)}</strong>
          <button onClick={() => navigate("accounts")}>
            {balance === null ? t.setOpening : t.seeAccounts}
            <ChevronRight />
          </button>
        </div>
        <div className="flow">
          <span>
            <ArrowDownLeft />
            {t.monthIn}
          </span>
          <strong>{money(income)}</strong>
        </div>
        <div className="flow out">
          <span>
            <ArrowUpRight />
            {t.monthOut}
          </span>
          <strong>{money(expense)}</strong>
        </div>
      </div>
      <div className="overview-grid">
        <section>
          <div className="heading">
            <h2>{t.spending}</h2>
            <select
              aria-label={t.group}
              value={group}
              onChange={(e) =>
                setGroup(
                  e.target.value === "category" ? "category" : "cost_center",
                )
              }
            >
              <option value="cost_center">{t.center}</option>
              <option value="category">{t.category}</option>
            </select>
          </div>
          {!ranked.length && <p>{t.noExpenses}</p>}
          {ranked.map(([name, value]) => (
            <div className="allocation" key={name}>
              <span>{name}</span>
              <strong>{money(value)}</strong>
              <div>
                <i
                  style={{
                    width:
                      (peak > 0n && value > 0n
                        ? Number((value * 10000n) / peak) / 100
                        : 0) + "%",
                  }}
                />
              </div>
            </div>
          ))}
          <button onClick={() => navigate("report")}>
            {t.seeReport}
            <ChevronRight />
          </button>
        </section>
        <section>
          <h2>{t.priorities}</h2>
          <div className="alerts">
            <button onClick={() => showBills("overdue")}>
              <strong>{overdue.length}</strong>
              {t.pastDue}
            </button>
            <button onClick={() => showBills("approval")}>
              <strong>{approvals.length}</strong>
              {t.pendingApproval}
            </button>
          </div>
          {pending.slice(0, 5).map((b) => (
            <button
              className="bill-link"
              key={b.id}
              onClick={() => showBills(b.id)}
            >
              <span>
                <small className={b.due < current ? "late" : ""}>
                  {b.due.split("-").reverse().join("/")}
                </small>
                {b.description}
              </span>
              <strong>{money(cents(b.amount))}</strong>
            </button>
          ))}
          {!pending.length && <p>{t.emptyBills}</p>}
        </section>
      </div>
    </section>
  );
}
