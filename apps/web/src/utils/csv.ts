function csvCell(value: unknown): string {
  let text = String(value ?? "");
  if (/^\s*[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: unknown[][],
): void {
  const csv = [headers, ...rows]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.hidden = true;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function currentDateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export function stockValue(quantity: string, unitCost: string): string {
  const scaled = (value: string, places: number) => {
    const [whole = "0", fraction = ""] = value.split(".");
    return (
      BigInt(whole) * 10n ** BigInt(places) +
      BigInt((fraction + "0".repeat(places)).slice(0, places) || "0")
    );
  };
  const product = scaled(quantity, 3) * scaled(unitCost, 2);
  const whole = product / 100_000n;
  const fraction = (product % 100_000n)
    .toString()
    .padStart(5, "0")
    .replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}
