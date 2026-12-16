import { Corporate, Portal } from "./Corporate";
import { Overview, Classification } from "./Overview";
import { AccountSelect, Finance, type Account, type Bill } from "./Finance";
import { money, cents, request, today } from "./client";
import { Operations } from "./Operations";
import {
  LayoutDashboard,
  FileText,
  Briefcase,
  BookOpen,
  Trash2,
  Landmark,
  List,
  CalendarClock,
  Users,
  ChartColumn,
  ArrowLeftRight,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import * as Dialog from "@radix-ui/react-dialog";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  ChevronDown,
  Mail,
  LockKeyhole,
  ArrowRight,
  CalendarDays,
  Sun,
  Moon,
  Eye,
  EyeOff,
  LogOut,
  Plus,
  Search,
  Download,
  X,
  ReceiptText,
} from "lucide-react";
import "@fontsource-variable/source-sans-3";
import "./style.css";
import { t } from "./pt-BR";

export type Org = {
  portal_only: boolean;
  is_admin: boolean;
  email: string;
  id: string;
  name: string;
  can_write: boolean;
};
export type Entry = {
  category: string | null;
  cost_center: string | null;
  id: string;
  description: string;
  settled: string;
  amount: string;
  actor: string;
  account_id: string;
  destination: string | null;
  reversal_of: string | null;
  reversed: boolean;
};
const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 0 } },
});
function App() {
  const [dark, setDark] = useState(localStorage.theme !== "light");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [chosen, choose] = useState("");
  const orgs = useQuery<Org[] | null>({
    queryKey: ["organizations"],
    queryFn: () => request("organizations"),
  });
  const current = orgs.data?.find((o) => o.id === chosen) ?? orgs.data?.[0];
  async function session(e?: FormEvent<HTMLFormElement>) {
    e?.preventDefault();
    setBusy(true);
    setError("");
    try {
      const form = e && new FormData(e.currentTarget);
      await request(
        form ? "login" : "logout",
        form
          ? new URLSearchParams({
              username: String(form.get("email")),
              password: String(form.get("password")),
            })
          : new URLSearchParams(),
      );
      setVisible(false);
      choose("");
      client.removeQueries({ queryKey: ["ledger"] });
      await orgs.refetch();
    } catch (err) {
      setError(
        err instanceof Error && err.message === t.invalid ? t.invalid : t.error,
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main
      className={[dark ? "dark" : "", orgs.data ? "account" : "guest"].join(
        " ",
      )}
    >
      <header>
        <strong>
          <i className="mark" aria-hidden="true">
            <i />
            <i />
            <i />
          </i>
          {t.title}
        </strong>
        <nav>
          {current && orgs.data && (
            <div className="company">
              <Building2 />{" "}
              <select
                aria-label={t.org}
                value={current.id}
                onChange={(e) => choose(e.target.value)}
              >
                {orgs.data.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </div>
          )}
          <button
            aria-label={t.theme}
            onClick={() => {
              localStorage.theme = dark ? "light" : "dark";
              setDark(!dark);
            }}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          {orgs.data && (
            <button disabled={busy} onClick={() => session()}>
              <LogOut />
              {t.logout}
            </button>
          )}
        </nav>
      </header>
      {orgs.isPending ? (
        <p role="status">{t.loading}</p>
      ) : orgs.isError ? (
        <button onClick={() => orgs.refetch()}>
          {t.error} {t.retry}
        </button>
      ) : !orgs.data ? (
        <section className="login">
          <form onSubmit={session}>
            <div className="intro">
              <h1>{t.login}</h1>
              <p>{t.welcome}</p>
            </div>
            <label>
              {t.email}
              <span className="field">
                <Mail />
                <input
                  placeholder={t.emailHint}
                  name="email"
                  type="email"
                  autoComplete="username"
                  required
                />
              </span>
            </label>
            <label>
              {t.password}
              <span className="field">
                <LockKeyhole />
                <input
                  placeholder={t.passwordHint}
                  name="password"
                  type={visible ? "text" : "password"}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  aria-label={visible ? t.hide : t.show}
                  onClick={() => setVisible(!visible)}
                >
                  {visible ? <EyeOff /> : <Eye />}
                </button>
              </span>
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy}>
              {busy ? t.loading : t.enter}
              <ArrowRight />
            </button>
          </form>
        </section>
      ) : (
        <section className="workspace">
          {error && <p role="alert">{error}</p>}
          {current ? (
            <>
              {current.portal_only ? (
                <Portal org={current} key={current.id} />
              ) : (
                <Ledger key={current.id} org={current} />
              )}
            </>
          ) : (
            t.missing
          )}
        </section>
      )}
    </main>
  );
}

function Ledger({ org }: { org: Org }) {
  const path = "ledger/" + org.id;
  const data = useQuery<Entry[]>({
    queryKey: ["ledger", org.id],
    queryFn: () => request(path),
  });
  const [view, setView] = useState<
    | "overview"
    | "ledger"
    | "accounts"
    | "bills"
    | "bank"
    | "report"
    | "team"
    | "people"
    | "documents"
    | "statementDre"
  >("overview");
  const [billFilter, setBillFilter] = useState("all");
  const [account, selectAccount] = useState("");
  const accounts = useQuery<Account[]>({
    queryKey: ["ledger", org.id, "accounts"],
    queryFn: () => request(path + "/accounts"),
  });
  const bills = useQuery<Bill[]>({
    queryKey: ["ledger", org.id, "bills"],
    queryFn: () => request(path + "/bills"),
  });
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ["ledger", org.id] });
  };
  const accountName = (id: string) =>
    accounts.data?.find((a) => a.id === id)?.name;
  const [search, searchFor] = useState("");
  const [month, selectMonth] = useState("");
  const [dialog, open] = useState<Entry | "new" | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [key, setKey] = useState(() => crypto.randomUUID());
  const period = (data.data ?? [])
    .filter(
      (e) =>
        e.settled.startsWith(month) &&
        (!account || e.account_id === account || e.destination === account),
    )
    .map((e) =>
      account && e.destination === account
        ? {
            ...e,
            amount: e.amount.startsWith("-")
              ? e.amount.slice(1)
              : "-" + e.amount,
          }
        : e,
    );
  const rows = period.filter((e) =>
    [e.description, e.category, e.cost_center].some((value) =>
      value?.toLowerCase().includes(search.toLowerCase()),
    ),
  );
  const amounts = period
    .filter((e) => account || !e.destination)
    .map((e) => cents(e.amount));
  const incoming = amounts.reduce((a, b) => (b > 0n ? a + b : a), 0n);
  const outgoing = amounts.reduce((a, b) => (b < 0n ? a - b : a), 0n);
  function close() {
    open(null);
    setConfirm(false);
    setDeleting(false);
    setError("");
    setKey(crypto.randomUUID());
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dialog || busy) return;
    if (dialog !== "new" && !confirm && !deleting) {
      setConfirm(true);
      return;
    }
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      if (dialog === "new") {
        const value = String(form.get("amount")).replace(",", ".");
        if (!/[1-9]/.test(value)) {
          setError(t.invalidValue);
          return;
        }
        await request(
          path,
          JSON.stringify({
            id: key,
            account: form.get("account"),
            amount: (form.get("type") === "out" ? "-" : "") + value,
            description: form.get("description"),
            settled: form.get("date"),
            category: form.get("category"),
            costCenter: form.get("costCenter"),
          }),
        );
      } else
        await request(
          path + "/" + dialog.id + (deleting ? "/void" : "/reverse"),
          "{}",
        );
      close();
      await refresh();
    } catch (e) {
      setError(
        e instanceof Error && e.message === t.locked ? t.locked : t.error,
      );
    } finally {
      setBusy(false);
    }
  }
  function download() {
    const cell = (value: string) =>
      '"' + value.replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"';
    const lines = rows.map((e) =>
      [
        e.settled,
        cell(e.description),
        cell(e.category ?? ""),
        cell(e.cost_center ?? ""),
        cell(accountName(e.account_id) ?? ""),
        cell(e.destination ? (accountName(e.destination) ?? "") : ""),
        e.amount.replace(".", ","),
      ].join(";"),
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        [
          "\uFEFF" +
            [
              [
                t.date,
                t.description,
                t.category,
                t.center,
                t.account,
                t.destination,
                t.value,
              ].join(";"),
              ...lines,
            ].join("\r\n"),
        ],
        { type: "text/csv" },
      ),
    );
    a.download = "movimentacoes.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <>
      <datalist id="categories">
        {[
          ...new Set(
            [...(data.data ?? []), ...(bills.data ?? [])].map(
              (e) => e.category,
            ),
          ),
        ].map((v) => v && <option key={v} value={v} />)}
      </datalist>
      <datalist id="centers">
        {[
          ...new Set(
            [...(data.data ?? []), ...(bills.data ?? [])].map(
              (e) => e.cost_center,
            ),
          ),
        ].map((v) => v && <option key={v} value={v} />)}
      </datalist>
      <nav className="tabs">
        {(
          [
            ["overview", LayoutDashboard],
            ["ledger", List],
            ["accounts", Landmark],
            ["bills", CalendarClock],
            ["bank", ArrowLeftRight],
            ["report", ChartColumn],
            ["statementDre", BookOpen],
            ["people", Briefcase],
            ["documents", FileText],
            ["team", Users],
          ] as const
        )
          .filter(
            ([name]) => (name !== "team" && name !== "people") || org.is_admin,
          )
          .map(([name, Icon]) => (
            <button
              key={name}
              aria-current={name === view ? "page" : undefined}
              onClick={() => {
                setBillFilter("all");
                setView(name);
              }}
            >
              <Icon />
              {t[name]}
            </button>
          ))}
      </nav>
      <div className="page" key={view}>
        {accounts.isError || bills.isError ? (
          <button onClick={refresh}>
            {t.error} {t.retry}
          </button>
        ) : !accounts.data || !bills.data ? (
          <p>{t.loading}</p>
        ) : view === "people" ||
          view === "documents" ||
          view === "statementDre" ? (
          <Corporate view={view} org={org} entries={data.data ?? []} />
        ) : view === "overview" ? (
          data.isError ? (
            <button onClick={refresh}>{t.retry}</button>
          ) : data.data ? (
            <Overview
              accounts={accounts.data}
              entries={data.data}
              bills={bills.data}
              navigate={setView}
              showBills={(filter) => {
                setBillFilter(filter);
                setView("bills");
              }}
            />
          ) : (
            <p>{t.loading}</p>
          )
        ) : view === "report" || view === "bank" || view === "team" ? (
          data.isError ? (
            <button onClick={refresh}>{t.retry}</button>
          ) : !data.data ? (
            <p>{t.loading}</p>
          ) : (
            <Operations
              view={view}
              org={org}
              accounts={accounts.data}
              entries={data.data}
              refresh={refresh}
            />
          )
        ) : view !== "ledger" ? (
          <Finance
            accounts={accounts.data}
            bills={bills.data}
            path={path}
            billFilter={billFilter}
            setBillFilter={setBillFilter}
            canWrite={view === "accounts" ? org.is_admin : org.can_write}
            manager={org.is_admin}
            email={org.email}
            view={view}
            refresh={refresh}
          />
        ) : (
          <>
            <div className="heading">
              <h1>{t.statement}</h1>
              {org.can_write && (
                <button className="primary" onClick={() => open("new")}>
                  <Plus />
                  {t.add}
                </button>
              )}
            </div>
            {data.isPending ? (
              <p>{t.loading}</p>
            ) : data.isError ? (
              <button onClick={() => data.refetch()}>
                {t.error} {t.retry}
              </button>
            ) : (
              <>
                <section className="summary">
                  <div className="result">
                    <span>{t.net}</span>
                    <strong key={month + account}>
                      {period.length ? money(incoming - outgoing) : "—"}
                    </strong>
                    <label className="period">
                      <CalendarDays />
                      {month
                        ? new Intl.DateTimeFormat("pt-BR", {
                            month: "long",
                            year: "numeric",
                          }).format(new Date(month + "-01T12:00:00"))
                        : t.all}
                      <ChevronDown />
                      <input
                        type="month"
                        aria-label={t.filter}
                        value={month}
                        onChange={(e) => selectMonth(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="flow">
                    <span>
                      <ArrowDownLeft />
                      {t.in}
                    </span>
                    <strong>{period.length ? money(incoming) : "—"}</strong>
                  </div>
                  <div className="flow out">
                    <span>
                      <ArrowUpRight />
                      {t.out}
                    </span>
                    <strong>{period.length ? money(outgoing) : "—"}</strong>
                  </div>
                </section>
                <section className="records">
                  <div className="filters">
                    <span className="field">
                      <Search />
                      <input
                        type="search"
                        placeholder={t.searchMore}
                        aria-label={t.search}
                        value={search}
                        onChange={(e) => searchFor(e.target.value)}
                      />
                    </span>
                    <select
                      aria-label={t.account}
                      value={account}
                      onChange={(e) => selectAccount(e.target.value)}
                    >
                      <option value="">{t.allAccounts}</option>
                      {accounts.data.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                    {(month || search || account) && (
                      <button
                        onClick={() => {
                          selectMonth("");
                          searchFor("");
                          selectAccount("");
                        }}
                      >
                        {t.clear}
                      </button>
                    )}
                    <button disabled={!rows.length} onClick={download}>
                      <Download />
                      {t.export}
                    </button>
                  </div>
                  <table>
                    <thead>
                      <tr>
                        <th>{t.date}</th>
                        <th>{t.description}</th>
                        <th className="kind">{t.kind}</th>
                        <th>{t.value}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((e) => (
                        <tr key={e.id}>
                          <td>{e.settled.split("-").reverse().join("/")}</td>
                          <td>
                            <button onClick={() => open(e)}>
                              {e.description}
                            </button>
                            <small>
                              {accountName(e.account_id)}
                              {e.destination &&
                                " → " + accountName(e.destination)}
                            </small>
                            <small>
                              {[e.category, e.cost_center]
                                .filter(Boolean)
                                .join(" · ")}
                            </small>
                            {e.reversed && <small>{t.reversed}</small>}
                          </td>
                          <td className="kind">
                            {e.reversal_of
                              ? t.reversal
                              : e.destination
                                ? t.transferType
                                : cents(e.amount) > 0n
                                  ? t.income
                                  : t.expense}
                          </td>
                          <td
                            className={cents(e.amount) > 0n ? "positive" : ""}
                          >
                            <div className="row-amount">
                              {money(cents(e.amount))}
                              {org.is_admin && (
                                <button
                                  className="delete-entry"
                                  title={t.deleteEntry}
                                  aria-label={
                                    t.deleteEntry + " · " + e.description
                                  }
                                  onClick={() => {
                                    setDeleting(true);
                                    open(e);
                                  }}
                                >
                                  <Trash2 />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!rows.length && (
                    <div className="empty">
                      <ReceiptText />
                      {month || search ? t.filtered : t.empty}
                    </div>
                  )}
                </section>
              </>
            )}
          </>
        )}
      </div>
      <Dialog.Root
        open={!!dialog}
        onOpenChange={(v) => {
          if (!v && !busy) close();
        }}
      >
        {dialog && (
          <>
            <Dialog.Overlay className="overlay" />
            <Dialog.Content aria-describedby={undefined}>
              <form onSubmit={submit}>
                <div className="heading">
                  <Dialog.Title>
                    {dialog === "new"
                      ? t.add
                      : deleting
                        ? t.deleteEntry
                        : t.detail}
                  </Dialog.Title>
                  <Dialog.Close type="button" aria-label={t.close}>
                    <X />
                  </Dialog.Close>
                </div>
                {dialog === "new" ? (
                  <>
                    <Classification />
                    <AccountSelect
                      accounts={accounts.data ?? []}
                      initial={account || undefined}
                    />
                    <label>
                      {t.kind}
                      <select name="type">
                        <option value="in">{t.income}</option>
                        {org.is_admin && (
                          <option value="out">{t.expense}</option>
                        )}
                      </select>
                    </label>
                    <label>
                      {t.description}
                      <input
                        required
                        pattern=".*\S.*"
                        maxLength={120}
                        name="description"
                      />
                    </label>
                    <label>
                      {t.amount}
                      <input
                        required
                        inputMode="decimal"
                        pattern="[0-9]{1,16}([,.][0-9]{1,2})?"
                        name="amount"
                        placeholder="0,00"
                      />
                    </label>
                    <label>
                      {t.date}
                      <input
                        required
                        type="date"
                        max={today()}
                        defaultValue={today()}
                        name="date"
                      />
                    </label>
                    <button className="primary" disabled={busy}>
                      {busy ? t.loading : t.save}
                    </button>
                  </>
                ) : (
                  <>
                    <h2>{dialog.description}</h2>
                    <p>
                      {[dialog.category, dialog.cost_center]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <p>
                      {accountName(dialog.account_id)}
                      {dialog.destination &&
                        " → " + accountName(dialog.destination)}
                    </p>
                    <p>
                      {money(cents(dialog.amount))} ·{" "}
                      {dialog.settled.split("-").reverse().join("/")}
                    </p>
                    <p>
                      {t.by} {dialog.actor}
                    </p>
                    {org.is_admin &&
                      (deleting ? (
                        <>
                          <p>
                            {dialog.reversed || dialog.reversal_of
                              ? t.deletePair
                              : t.deleteImpact}
                          </p>
                          <div className="actions">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={close}
                            >
                              {t.cancel}
                            </button>
                            <button
                              type="submit"
                              className="primary danger"
                              disabled={busy}
                            >
                              {busy ? t.loading : t.confirmDelete}
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          {!dialog.reversed && !dialog.reversal_of && (
                            <button
                              type="submit"
                              className="secondary"
                              disabled={busy}
                            >
                              {confirm ? t.confirm : t.reverse}
                            </button>
                          )}
                          <button
                            className="primary danger"
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setDeleting(true);
                              setConfirm(false);
                              setError("");
                            }}
                          >
                            <Trash2 />
                            {t.deleteEntry}
                          </button>
                        </>
                      ))}
                  </>
                )}
                {error && <p role="alert">{error}</p>}
              </form>
            </Dialog.Content>
          </>
        )}
      </Dialog.Root>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <App />
  </QueryClientProvider>,
);
