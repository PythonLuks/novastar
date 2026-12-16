import { t } from "./pt-BR";
export async function request(
  path: string,
  body?: URLSearchParams | string | FormData,
) {
  const options: RequestInit = {};
  if (body !== undefined) {
    const csrf = await fetch("/api/csrf").then((r) => r.json());
    options.method = "POST";
    options.body = body;
    options.headers = {
      [csrf.headerName]: csrf.token,
      ...(typeof body === "string"
        ? { "Content-Type": "application/json" }
        : {}),
    };
  }
  const response = await fetch("/api/" + path, options);
  if (response.status === 401 && path !== "login") {
    if (path === "organizations") return null;
    location.reload();
  }
  if ([413, 415].includes(response.status)) throw new Error(t.badUpload);
  if (response.status === 423) throw new Error(t.locked);
  if (response.status === 409) throw new Error(t.conflict);
  if (!response.ok)
    throw new Error(response.status === 401 ? t.invalid : t.error);
  if (!options.method) return response.json();
}
export const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(
    new Date(),
  );
export const cents = (amount: string) => BigInt(amount.replace(".", ""));
export function money(n: bigint) {
  const absolute = n < 0n ? -n : n;
  return (
    (n < 0n ? "−" : "") +
    "R$ " +
    (absolute / 100n).toLocaleString("pt-BR") +
    "," +
    String(absolute % 100n).padStart(2, "0")
  );
}
