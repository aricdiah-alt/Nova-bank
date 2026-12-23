/**
 * Branded Nova Bank transaction slip, drawn on a canvas so it can be
 * downloaded as a PNG or printed. Navy and gold branding, amount,
 * transfer rows, reference and date, with the small simulated-balances
 * disclosure at the foot.
 *
 * The layout is computed from the actual content before the canvas is
 * sized: long values wrap onto extra lines, the full reference is
 * always shown, and the footer sits below everything with bottom
 * padding, so nothing is truncated, overlapped or cut off.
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

const WIDTH = 900;
const PAD_X = 64;
const CONTENT_WIDTH = WIDTH - PAD_X * 2;
const HEADER_HEIGHT = 250;
const GOLD_RULE = 8;

type Measure = (text: string, font: string) => number;

interface SlipLine {
  text: string;
  x: number;
  /** Baseline y. */
  y: number;
  font: string;
  color: string;
  align: "left" | "right";
}

export interface SlipLayout {
  width: number;
  height: number;
  lines: SlipLine[];
  dividers: number[];
}

function font(weight: number, size: number, family = "Arial, sans-serif"): string {
  return `${weight} ${size}px ${family}`;
}

/** Largest size (down to `min`) at which `text` fits `maxWidth`. */
function fitFontSize(
  text: string,
  weight: number,
  start: number,
  min: number,
  family: string,
  maxWidth: number,
  measure: Measure,
): number {
  let size = start;
  while (size > min && measure(text, font(weight, size, family)) > maxWidth) {
    size -= 2;
  }
  return size;
}

/**
 * Wrap `text` to `maxWidth`, breaking on words and, for a single word
 * longer than the line (for example a reference), on characters.
 * Never truncates.
 */
function wrapText(
  text: string,
  maxWidth: number,
  textFont: string,
  measure: Measure,
): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let current = "";
  const pushWord = (word: string) => {
    let rest = word;
    while (measure(rest, textFont) > maxWidth && rest.length > 1) {
      let cut = rest.length - 1;
      while (cut > 1 && measure(rest.slice(0, cut), textFont) > maxWidth) {
        cut -= 1;
      }
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    current = rest;
  };
  for (const word of words) {
    if (!current) {
      pushWord(word);
    } else if (measure(`${current} ${word}`, textFont) <= maxWidth) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = "";
      pushWord(word);
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Compute the full slip layout (every text line and divider, plus the
 * total height) from the content. `measure` returns the rendered width
 * of a string in a given CSS font, so this can be tested outside a
 * browser with a stub measurer.
 */
export function computeSlipLayout(data: SlipData, measure: Measure): SlipLayout {
  const lines: SlipLine[] = [];
  const dividers: number[] = [];
  const labelFont = font(600, 27);
  let y = HEADER_HEIGHT + GOLD_RULE + 52;

  const addLine = (
    text: string,
    top: number,
    size: number,
    textFont: string,
    color: string,
    align: "left" | "right" = "left",
  ) => {
    lines.push({
      text,
      x: align === "right" ? WIDTH - PAD_X : PAD_X,
      y: top + size,
      font: textFont,
      color,
      align,
    });
  };

  // Title: shrink to fit, wrap if it is still too long at minimum size.
  const titleSize = fitFontSize(
    data.title, 800, 40, 26, "Arial, sans-serif", CONTENT_WIDTH, measure,
  );
  const titleFont = font(800, titleSize);
  for (const line of wrapText(data.title, CONTENT_WIDTH, titleFont, measure)) {
    addLine(line, y, titleSize, titleFont, "#0f766e");
    y += Math.round(titleSize * 1.3);
  }
  y += 16;

  // Amount: shrink to fit, wrap if needed.
  const amountSize = fitFontSize(
    data.amountText, 800, 76, 36, "Arial, sans-serif", CONTENT_WIDTH, measure,
  );
  const amountFont = font(800, amountSize);
  for (const line of wrapText(data.amountText, CONTENT_WIDTH, amountFont, measure)) {
    addLine(line, y, amountSize, amountFont, "#13294b");
    y += Math.round(amountSize * 1.22);
  }
  y += 34;
  dividers.push(y);
  y += 32;

  /**
   * One label/value row. Short values sit right-aligned on the label
   * line; long values stack under the label and wrap over as many
   * lines as they need. Returns nothing, advances `y`.
   */
  const addRow = (
    label: string,
    value: string,
    valueWeight = 700,
    valueStartSize = 30,
    valueFamily = "Arial, sans-serif",
    shrinkValueToFit = false,
  ) => {
    let valueSize = valueStartSize;
    if (shrinkValueToFit) {
      const room = CONTENT_WIDTH - measure(label, labelFont) - 40;
      valueSize = fitFontSize(
        value, valueWeight, valueStartSize, 20, valueFamily, room, measure,
      );
    }
    const valueFont = font(valueWeight, valueSize, valueFamily);
    const fitsOneLine =
      measure(label, labelFont) + 40 + measure(value, valueFont) <= CONTENT_WIDTH;
    if (fitsOneLine) {
      // Share the value baseline so label and value sit on one line.
      addLine(label, y, Math.max(27, valueSize), labelFont, "#64748b");
      addLine(value, y, valueSize, valueFont, "#0f172a", "right");
      y += Math.max(34, Math.round(valueSize * 1.25));
    } else {
      addLine(label, y, 27, labelFont, "#64748b");
      y += 38;
      const wrapped = wrapText(value, CONTENT_WIDTH, valueFont, measure);
      for (const line of wrapped) {
        addLine(line, y, valueSize, valueFont, "#0f172a");
        y += Math.round(valueSize * 1.3);
      }
    }
    y += 18;
  };

  // The description stays in transaction history, never on the slip.
  for (const row of data.rows) {
    if (row.label.trim().toLowerCase() === "description") continue;
    addRow(row.label, row.value);
  }

  y += 6;
  dividers.push(y);
  y += 32;

  // Full reference, never truncated: shrinks, then wraps if required.
  addRow(
    "Reference",
    data.reference.toUpperCase(),
    700,
    28,
    "monospace",
    true,
  );
  addRow(
    "Date and time",
    data.date.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }),
    700,
    28,
  );

  y += 6;
  dividers.push(y);
  y += 30;

  // Footer disclosure, wrapped, small and faint, with clear bottom padding.
  const footerFont = font(400, 20);
  for (const sentence of [
    "Nova Bank is a digital banking demonstration platform.",
    "Balances are simulated and no real funds are held or moved.",
  ]) {
    for (const line of wrapText(sentence, CONTENT_WIDTH, footerFont, measure)) {
      addLine(line, y, 20, footerFont, "rgba(100, 116, 139, 0.45)");
      y += 28;
    }
  }
  y += 40;

  return { width: WIDTH, height: Math.ceil(y), lines, dividers };
}

function drawSlip(data: SlipData): HTMLCanvasElement {
  // Measure with a throwaway context so the canvas can be sized to
  // exactly fit the computed layout.
  const probe = document.createElement("canvas").getContext("2d");
  const measure: Measure = (text, textFont) => {
    if (!probe) return text.length * 14;
    probe.font = textFont;
    return probe.measureText(text).width;
  };
  const layout = computeSlipLayout(data, measure);
  const { width, height } = layout;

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
  ctx.fillRect(0, 0, width, HEADER_HEIGHT);
  // Gold rule under the header
  ctx.fillStyle = "#c9a227";
  ctx.fillRect(0, HEADER_HEIGHT, width, GOLD_RULE);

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
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 52px Arial, sans-serif";
  ctx.fillText("NOVA BANK", markX + markSize + 28, markY + 30);
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.font = "400 30px Arial, sans-serif";
  ctx.fillText("Transaction slip", markX + markSize + 28, markY + 78);

  // Dividers
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 2;
  for (const dividerY of layout.dividers) {
    ctx.beginPath();
    ctx.moveTo(PAD_X, dividerY);
    ctx.lineTo(width - PAD_X, dividerY);
    ctx.stroke();
  }

  // Every computed content line
  for (const line of layout.lines) {
    ctx.font = line.font;
    ctx.fillStyle = line.color;
    ctx.textAlign = line.align;
    ctx.fillText(line.text, line.x, line.y);
  }
  ctx.textAlign = "left";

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
    `<html><head><title>Nova Bank transaction slip</title>` +
      `<style>` +
      `@page { margin: 12mm; }` +
      `html, body { margin: 0; padding: 0; height: 100%; }` +
      `body { text-align: center; }` +
      `img { display: block; margin: 0 auto; max-width: 100%; ` +
      `max-height: 100vh; object-fit: contain; }` +
      `</style></head>` +
      `<body>` +
      `<img src="${url}" onload="window.focus();window.print();" />` +
      `</body></html>`,
  );
  doc.close();
  window.setTimeout(() => iframe.remove(), 60000);
}
