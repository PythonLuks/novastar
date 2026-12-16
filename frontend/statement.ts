import { today } from "./client";
export type Line = {
  externalId: string;
  date: string;
  description: string;
  amount: string;
};

function csvRow(line: string) {
  const fields: string[] = [];
  let value = "",
    quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === ";" && !quoted) {
      fields.push(value.trim());
      value = "";
    } else value += c;
  }
  if (quoted) throw Error();
  return [...fields, value.trim()];
}

export async function parseStatement(file: File): Promise<Line[]> {
  if (file.size > 2_000_000) throw Error();
  const bytes = await file.arrayBuffer();
  const ofx = file.name.toLowerCase().endsWith(".ofx");
  const encoding =
    ofx &&
    /CHARSET:\s*1252/i.test(new TextDecoder().decode(bytes.slice(0, 512)))
      ? "windows-1252"
      : "utf-8";
  const text = new TextDecoder(encoding, { fatal: true }).decode(bytes).trim();
  let lines: Line[];
  if (ofx) {
    const blocks = Array.from(
      text.matchAll(/<STMTTRN>([\s\S]*?)<\/STMTTRN>/gi),
    );
    if (
      blocks.length !== text.match(/<STMTTRN>/gi)?.length ||
      text.match(/<BANKTRANLIST>/gi)?.length !== 1 ||
      !/<CURDEF>\s*BRL\s*</i.test(text)
    )
      throw Error();
    lines = blocks.map(([, block]) => {
      const tag = (key: string) =>
        block.match(new RegExp("<" + key + ">([^<]*)", "i"))?.[1].trim() ?? "";
      const d = tag("DTPOSTED").slice(0, 8);
      return {
        externalId: tag("FITID"),
        date: d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6),
        description: (tag("MEMO") || tag("NAME") || tag("TRNTYPE")).replaceAll(
          "&amp;",
          "&",
        ),
        amount: tag("TRNAMT"),
      };
    });
  } else {
    const [header, ...rows] = text.split(/\r?\n/);
    if (csvRow(header).join(";").toLowerCase() !== "id;data;descricao;valor")
      throw Error();
    lines = rows.map((row) => {
      const fields = csvRow(row);
      if (fields.length !== 4) throw Error();
      const [externalId, date, description, amount] = fields;
      return { externalId, date, description, amount };
    });
  }
  const keys = new Set<string>();
  if (!lines.length || lines.length > 1000) throw Error();
  for (const line of lines) {
    if (
      !line.externalId ||
      keys.has(line.externalId) ||
      line.externalId.length > 200 ||
      !line.description ||
      line.description.length > 120 ||
      !/^\d{4}-\d\d-\d\d$/.test(line.date) ||
      new Date(line.date).toISOString().slice(0, 10) !== line.date ||
      line.date > today()
    )
      throw Error();
    keys.add(line.externalId);
    if (
      !/^[+-]?\d{1,16}([,.]\d{1,2})?$/.test(line.amount) ||
      !/[1-9]/.test(line.amount)
    )
      throw Error();
    const [units, decimal = ""] = line.amount.replace(/^\+/, "").split(/[,.]/);
    line.amount = units + "." + decimal.padEnd(2, "0");
  }
  return lines;
}
