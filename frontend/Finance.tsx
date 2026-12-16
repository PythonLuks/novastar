import { Classification } from "./Overview";
import { useState, type FormEvent, type CSSProperties } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Plus, ArrowRightLeft, X, Landmark, CalendarDays } from "lucide-react";
import { t } from "./pt-BR";
import { money, cents, request, today } from "./client";

export type Account = {
  id: string;
  name: string;
  balance: string | null;
  opening: string | null;
};
export type Bill = {
  category: string | null;
  cost_center: string | null;
  id: string;
  account_id: string;
  amount: string;
  due: string;
  description: string;
  payment: string | null;
  needs_approval: boolean;
  approved_by: string | null;
  requested_by: string | null;
};
type FormKind =
  "newAccount" | "setOpening" | "transferTitle" | "newBill" | "confirmToday";
type Props = {
  accounts: Account[];
  bills: Bill[];
  path: string;
  billFilter: string;
  setBillFilter: (value: string) => void;
  canWrite: boolean;
  manager: boolean;
  email: string;
  view: "accounts" | "bills";
  refresh: () => Promise<void>;
};
export function AccountSelect({
  accounts,
  label = t.account,
  name = "account",
  initial,
}: {
  accounts: Account[];
  label?: string;
  name?: string;
  initial?: string;
}) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={initial} required>
        {accounts.map((a) => (
          <option value={a.id} key={a.id}>
            {a.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Finance({
  accounts,
  bills,
  path,
  billFilter,
  setBillFilter,
  canWrite,
  manager,
  email,
  view,
  refresh,
}: Props) {
  const [frequency, setFrequency] = useState("once");
  const [dialog, setDialog] = useState<{ kind: FormKind; id: string } | null>(
    null,
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState(accounts[0]?.id);
  function open(kind: FormKind, id: string = crypto.randomUUID()) {
    setSource(accounts[0]?.id);
    setError("");
    setFrequency("once");
    setDialog({ kind, id });
  }
  const kind = dialog?.kind;
  const activeBill = bills.find((b) => b.id === dialog?.id);
  const [horizon, setHorizon] = useState(() => {
    const date = new Date(today() + "T12:00:00Z");
    date.setUTCDate(date.getUTCDate() + 30);
    return date.toISOString().slice(0, 10);
  });
  const balance = accounts.every((a) => a.balance !== null)
    ? accounts.reduce((sum, a) => sum + cents(a.balance!), 0n)
    : null;
  const filtered = bills.filter((b) => {
    switch (billFilter) {
      case "all":
        return true;
      case "approval":
        return !b.payment && b.needs_approval && !b.approved_by;
      case "overdue":
        return !b.payment && b.due < today();
      case "pending":
        return !b.payment;
      case "settled":
        return !!b.payment;
      default:
        return b.id === billFilter;
    }
  });
  const pending = bills
    .filter((b) => !b.payment && b.due <= horizon)
    .map((b) => cents(b.amount));
  const payable = pending.reduce(
    (total, n) => (n < 0n ? total - n : total),
    0n,
  );
  const receivable = pending.reduce(
    (total, n) => (n > 0n ? total + n : total),
    0n,
  );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dialog || busy) return;
    const form = new FormData(event.currentTarget);
    const { id, kind } = dialog;
    const amount = String(form.get("amount") ?? "").replace(",", ".");
    const account = form.get("account");
    const description = form.get("description");
    const date = form.get("date");
    let url = path;
    let payload: object;
    if (kind === "newAccount" || kind === "setOpening") {
      url += kind === "newAccount" ? "/accounts" : "/opening";
      payload = { id, name: form.get("name"), opening: amount };
    } else if (kind === "confirmToday") {
      url += "/bills/" + id + "/settle";
      payload = {};
    } else {
      if (!/[1-9]/.test(amount)) {
        setError(t.invalidValue);
        return;
      }
      if (kind === "transferTitle") {
        const destination = form.get("destination");
        if (destination === account) {
          setError(t.same);
          return;
        }
        payload = {
          id,
          account,
          destination,
          description: t.transferred,
          amount: "-" + amount,
          settled: date,
        };
      } else {
        url += "/bills";
        payload = {
          id,
          account,
          description,
          amount: (form.get("type") === "out" ? "-" : "") + amount,
          due: date,
          category: form.get("category"),
          costCenter: form.get("costCenter"),
          occurrences: Number(form.get("occurrences") ?? 1),
          split: frequency === "split",
        };
      }
    }
    setBusy(true);
    setError("");
    try {
      await request(url, JSON.stringify(payload));
      await refresh();
      if (kind === "newBill") setBillFilter("all");
      setDialog(null);
    } catch (e) {
      setError(
        e instanceof Error && e.message === t.conflict ? t.conflict : t.error,
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="heading">
        <h1>{t[view]}</h1>
        {canWrite && (
          <div className="actions">
            {view === "accounts" && accounts.length > 1 && (
              <button
                className="secondary"
                onClick={() => open("transferTitle")}
              >
                <ArrowRightLeft />
                {t.transfer}
              </button>
            )}
            <button
              className="primary"
              onClick={() =>
                open(view === "accounts" ? "newAccount" : "newBill")
              }
            >
              <Plus />
              {view === "accounts" ? t.newAccount : t.newBill}
            </button>
          </div>
        )}
      </div>
      {view === "accounts" ? (
        <div className="account-list">
          {accounts.map((a, i) => (
            <article key={a.id} style={{ "--row": i } as CSSProperties}>
              <Landmark />
              <div>
                {a.name}
                <small>
                  {a.opening === null
                    ? t.missingBalance
                    : t.opening + " " + money(cents(a.opening))}
                </small>
              </div>
              {a.balance === null ? (
                canWrite && (
                  <button onClick={() => open("setOpening", a.id)}>
                    {t.setOpening}
                  </button>
                )
              ) : (
                <div>
                  <small>{t.balance}</small>
                  <strong>{money(cents(a.balance))}</strong>
                </div>
              )}
            </article>
          ))}
        </div>
      ) : (
        <>
          <section className="projection">
            <label>
              {t.horizon}
              <input
                type="date"
                min={today()}
                value={horizon}
                onChange={(e) => {
                  if (e.target.value >= today()) setHorizon(e.target.value);
                }}
              />
            </label>
            <div className="totals">
              <div>
                {t.payable}
                <strong>{money(payable)}</strong>
              </div>
              <div>
                {t.receivable}
                <strong>{money(receivable)}</strong>
              </div>
              <div>
                {t.forecast}
                <strong>
                  {balance === null
                    ? t.unknown
                    : money(balance + receivable - payable)}
                </strong>
              </div>
            </div>
            <small>
              {balance === null ? t.forecastMissing : t.forecastHint}
            </small>
          </section>
          <div className="filters">
            <select
              aria-label={t.billFilter}
              value={billFilter}
              onChange={(e) => setBillFilter(e.target.value)}
            >
              <option value="all">{t.allBills}</option>
              <option value="pending">{t.pending}</option>
              <option value="overdue">{t.pastDue}</option>
              <option value="approval">{t.pendingApproval}</option>
              <option value="settled">{t.completed}</option>
              {bills
                .filter((b) => b.id === billFilter)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.description}
                  </option>
                ))}
            </select>
            {billFilter !== "all" && (
              <button onClick={() => setBillFilter("all")}>{t.clear}</button>
            )}
          </div>
          <div className="account-list">
            {!filtered.length && (
              <div className="empty">
                <CalendarDays />
                {t.emptyBills}
              </div>
            )}
            {filtered.map((b, i) => {
              const expense = cents(b.amount) < 0n;
              const late = !b.payment && b.due < today();
              return (
                <article key={b.id} style={{ "--row": i } as CSSProperties}>
                  <div>
                    {b.description}
                    <small>
                      {accounts.find((a) => a.id === b.account_id)?.name} ·{" "}
                      {b.due.split("-").reverse().join("/")}
                    </small>
                  </div>
                  <span className={late ? "late" : ""}>
                    {b.payment
                      ? expense
                        ? t.paid
                        : t.received
                      : late
                        ? t.overdue
                        : t.pending}
                  </span>
                  <strong>{money(cents(b.amount))}</strong>
                  {b.needs_approval && !b.approved_by && !b.payment ? (
                    <>
                      {manager && b.requested_by !== email ? (
                        <button
                          disabled={busy}
                          onClick={async () => {
                            if (!window.confirm(t.approvePrompt)) return;
                            setBusy(true);
                            setError("");
                            try {
                              await request(
                                path + "/bills/" + b.id + "/approve",
                                "{}",
                              );
                              await refresh();
                            } catch {
                              setError(t.error);
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          {t.approve}
                        </button>
                      ) : (
                        <small>{t.awaiting}</small>
                      )}
                    </>
                  ) : (
                    !b.payment &&
                    canWrite && (
                      <button onClick={() => open("confirmToday", b.id)}>
                        {expense ? t.settle : t.collect}
                      </button>
                    )
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}
      {error && !dialog && <p role="alert">{error}</p>}
      <Dialog.Root
        open={!!dialog}
        onOpenChange={(v) => {
          if (!v && !busy) setDialog(null);
        }}
      >
        {dialog && (
          <>
            <Dialog.Overlay className="overlay" />
            <Dialog.Content aria-describedby={undefined}>
              <form onSubmit={submit}>
                <div className="heading">
                  <Dialog.Title>{t[dialog.kind]}</Dialog.Title>
                  <Dialog.Close type="button" aria-label={t.close}>
                    <X />
                  </Dialog.Close>
                </div>
                {kind === "confirmToday" && activeBill && (
                  <p>
                    {activeBill.description} · {money(cents(activeBill.amount))}
                  </p>
                )}
                {kind === "newAccount" && (
                  <label>
                    {t.accountName}
                    <input
                      name="name"
                      required
                      maxLength={70}
                      pattern=".*\S.*"
                    />
                  </label>
                )}
                {kind === "setOpening" && (
                  <p>
                    {accounts.find((a) => a.id === dialog.id)?.name} ·{" "}
                    {t.openingHint}
                  </p>
                )}
                {kind === "transferTitle" && (
                  <>
                    <label>
                      {t.source}
                      <select
                        name="account"
                        value={source}
                        onChange={(e) => setSource(e.target.value)}
                      >
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <AccountSelect
                      name="destination"
                      label={t.destination}
                      accounts={accounts.filter((a) => a.id !== source)}
                    />
                  </>
                )}
                {kind === "newBill" && (
                  <>
                    <label>
                      {t.kind}
                      <select name="type">
                        <option value="out">{t.payable}</option>
                        <option value="in">{t.receivable}</option>
                      </select>
                    </label>
                    <AccountSelect accounts={accounts} />
                    <Classification />
                    <label>
                      {t.schedule}
                      <select
                        value={frequency}
                        onChange={(e) => setFrequency(e.target.value)}
                      >
                        <option value="once">{t.once}</option>
                        <option value="monthly">{t.monthly}</option>
                        <option value="split">{t.split}</option>
                      </select>
                    </label>
                    {frequency !== "once" && (
                      <label>
                        {t.occurrences}
                        <input
                          type="number"
                          name="occurrences"
                          min={2}
                          max={60}
                          defaultValue={3}
                          required
                        />
                        {frequency === "split" && (
                          <small>{t.installmentHint}</small>
                        )}
                      </label>
                    )}
                    <label>
                      {t.description}
                      <input
                        name="description"
                        required
                        maxLength={120}
                        pattern=".*\S.*"
                      />
                    </label>
                  </>
                )}
                {kind !== "confirmToday" && (
                  <label>
                    {kind === "setOpening" || kind === "newAccount"
                      ? t.opening
                      : t.amount}
                    <input
                      name="amount"
                      inputMode="decimal"
                      required
                      pattern={
                        (kind === "newAccount" || kind === "setOpening"
                          ? "-?"
                          : "") + "[0-9]{1,16}([,.][0-9]{1,2})?"
                      }
                      placeholder="0,00"
                    />
                  </label>
                )}
                {(kind === "transferTitle" || kind === "newBill") && (
                  <label>
                    {kind === "newBill" ? t.due : t.date}
                    <input
                      name="date"
                      required
                      type="date"
                      defaultValue={today()}
                      max={kind === "transferTitle" ? today() : undefined}
                    />
                  </label>
                )}
                {error && <p role="alert">{error}</p>}
                <button className="primary" disabled={busy}>
                  {busy
                    ? t.loading
                    : kind === "newAccount"
                      ? t.saveAccount
                      : kind === "setOpening"
                        ? t.saveOpening
                        : kind === "newBill"
                          ? t.saveBill
                          : kind === "transferTitle"
                            ? t.transfer
                            : activeBill && cents(activeBill.amount) < 0n
                              ? t.settle
                              : t.collect}
                </button>
              </form>
            </Dialog.Content>
          </>
        )}
      </Dialog.Root>
    </>
  );
}
