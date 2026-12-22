/**
 * Branded Nova Bank transaction slip, drawn on a canvas so it can be
 * downloaded as a PNG or printed. Navy and gold branding, amount,
 * transfer rows, reference and date, with the small simulated-balances
 * disclosure at the foot.
 */

export interface SlipRow {
  label: string;
  value: string;
}

export interface SlipData {
  title: string;
  amountText: string;
  rows: SlipRow[];
  reference: string;
  date: Date;
}

export function maskAccountNumber(accountNumber: string): string {
  const clean = accountNumber.replace(/\s+/g, "");
  if (clean.length <= 4) return clean;
  return `•••• ${clean.slice(-4)}`;
}

function drawSlip(data: SlipData): HTMLCanvasElement {
  const width = 900;
  const rowHeight = 74;
  const headerHeight = 250;
  const amountHeight = 190;
  const footerHeight = 170;
  const height =
    headerHeight + amountHeight + data.rows.length * rowHeight + footerHeight;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  // Background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  // Navy header band
  ctx.fillStyle = "#13294b";
  ctx.fillRect(0, 0, width, headerHeight);
  // Gold rule under the header
  ctx.fillStyle = "#c9a227";
  ctx.fillRect(0, headerHeight, width, 8);

  // Logo mark: gold rounded square with a navy N
  const markX = 64;
  const markY = 58;
  const markSize = 84;
  ctx.fillStyle = "#c9a227";
  ctx.beginPath();
  ctx.roundRect(markX, markY, markSize, markSize, 20);
  ctx.fill();
  ctx.fillStyle = "#13294b";
  ctx.font = "800 56px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("N", markX + markSize / 2, markY + markSize / 2 + 3);

  ctx.textAlign = "left";
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 52px Arial, sans-serif";
  ctx.fillText("NOVA BANK", markX + markSize + 28, markY + 30);
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.font = "400 30px Arial, sans-serif";
  ctx.fillText("Transaction slip", markX + markSize + 28, markY + 78);

  // Title and amount
  let y = headerHeight + 78;
  ctx.fillStyle = "#0f766e";
  ctx.font = "800 40px Arial, sans-serif";
  ctx.fillText(data.title, 64, y);
  y += 86;
  ctx.fillStyle = "#13294b";
  ctx.font = "800 76px Arial, sans-serif";
  ctx.fillText(data.amountText, 64, y);
  y += 56;

  // Divider
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(64, y);
  ctx.lineTo(width - 64, y);
  ctx.stroke();
  y += 30;

  // Rows
  for (const row of data.rows) {
    y += 34;
    ctx.fillStyle = "#64748b";
    ctx.font = "600 27px Arial, sans-serif";
    ctx.fillText(row.label, 64, y);
    ctx.fillStyle = "#0f172a";
    ctx.font = "700 30px Arial, sans-serif";
    ctx.textAlign = "right";
    const value =
      row.value.length > 34 ? `${row.value.slice(0, 33)}...` : row.value;
    ctx.fillText(value, width - 64, y);
    ctx.textAlign = "left";
    y += rowHeight - 34;
  }

  // Reference and date
  y += 16;
  ctx.strokeStyle = "#e2e8f0";
  ctx.beginPath();
  ctx.moveTo(64, y);
  ctx.lineTo(width - 64, y);
  ctx.stroke();
  y += 52;
  ctx.fillStyle = "#64748b";
  ctx.font = "600 26px Arial, sans-serif";
  ctx.fillText("Reference", 64, y);
  ctx.fillStyle = "#0f172a";
  ctx.font = "700 28px monospace";
  ctx.textAlign = "right";
  ctx.fillText(data.reference.slice(0, 18).toUpperCase(), width - 64, y);
  ctx.textAlign = "left";
  y += 46;
  ctx.fillStyle = "#64748b";
  ctx.font = "600 26px Arial, sans-serif";
  ctx.fillText("Date and time", 64, y);
  ctx.fillStyle = "#0f172a";
  ctx.font = "700 28px Arial, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(
    data.date.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }),
    width - 64,
    y,
  );
  ctx.textAlign = "left";

  // Footer disclosure
  ctx.fillStyle = "#94a3b8";
  ctx.font = "400 23px Arial, sans-serif";
  ctx.fillText(
    "Nova Bank is a digital banking demonstration platform.",
    64,
    height - 74,
  );
  ctx.fillText(
    "Balances are simulated and no real funds are held or moved.",
    64,
    height - 40,
  );

  return canvas;
}

export function downloadSlip(data: SlipData): void {
  const canvas = drawSlip(data);
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `nova-bank-slip-${data.reference.slice(0, 8).toLowerCase()}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }, "image/png");
}

export function printSlip(data: SlipData): void {
  const canvas = drawSlip(data);
  const url = canvas.toDataURL("image/png");
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    downloadSlip(data);
    return;
  }
  doc.open();
  doc.write(
    `<html><head><title>Nova Bank transaction slip</title></head>` +
      `<body style="margin:0;text-align:center">` +
      `<img src="${url}" style="max-width:100%" ` +
      `onload="window.focus();window.print();" /></body></html>`,
  );
  doc.close();
  window.setTimeout(() => iframe.remove(), 60000);
}
