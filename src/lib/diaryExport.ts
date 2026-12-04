/// <reference lib="es2022.intl" />

const pageWidth = 1080;
const pageHeight = 1440;
const margin = 96;
const textWidth = pageWidth - margin * 2;
const bodyFont = "36px Georgia, serif";
const lineHeight = 52;
const linesPerPage = 19;

const graphemes = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

export function paginateDiaryText(text: string, measure: (value: string) => number, width = textWidth, pageSize = linesPerPage) {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r\n?|\n/)) {
    let line = "";
    for (const word of paragraph.trim().split(/\s+/).filter(Boolean)) {
      const joined = line ? `${line} ${word}` : word;
      if (measure(joined) <= width) {
        line = joined;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      if (measure(word) <= width) {
        line = word;
        continue;
      }

      const symbols = graphemes ? Array.from(graphemes.segment(word), ({ segment }) => segment) : Array.from(word);
      for (const symbol of symbols) {
        if (line && measure(line + symbol) > width) {
          lines.push(line);
          line = "";
        }
        line += symbol;
      }
    }
    lines.push(line);
  }

  const pages: string[][] = [];
  for (let index = 0; index < lines.length; index += pageSize) {
    pages.push(lines.slice(index, index + pageSize));
  }
  return pages;
}

function diaryCanvas() {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Image export is unavailable in this browser.");
  return { canvas, context };
}

export function layoutDiaryExport(content: string) {
  const { context } = diaryCanvas();
  context.font = bodyFont;
  return paginateDiaryText(content.trim() || "This page was saved without text.", (text) => context.measureText(text).width);
}

export async function renderDiaryImage({
  title,
  displayDate,
  entryDate,
  entryIndex,
  lines,
  page,
  pageCount,
}: {
  title: string;
  displayDate: string;
  entryDate: string;
  entryIndex: number;
  lines: string[];
  page: number;
  pageCount: number;
}) {
  const { canvas, context } = diaryCanvas();
  canvas.width = pageWidth;
  canvas.height = pageHeight;
  const background = context.createLinearGradient(0, 0, pageWidth, pageHeight);
  background.addColorStop(0, "#fff6e6");
  background.addColorStop(1, "#ead8b8");
  context.fillStyle = background;
  context.fillRect(0, 0, pageWidth, pageHeight);

  context.fillStyle = "rgba(105, 76, 42, 0.19)";
  for (let y = 311; y < 1320; y += lineHeight) context.fillRect(margin - 12, y, textWidth + 24, 1);
  context.fillStyle = "rgba(149, 79, 67, 0.30)";
  context.fillRect(margin - 20, 286, 2, 1032);

  context.fillStyle = "#654a32";
  context.font = "600 27px Arial, sans-serif";
  context.fillText("MangDiary", margin, 104);

  context.fillStyle = "#302215";
  context.font = "700 50px Georgia, serif";
  context.fillText(title.replace(/\s+/g, " "), margin, 186, textWidth);

  context.fillStyle = "#654a32";
  context.font = "27px Arial, sans-serif";
  context.fillText(displayDate, margin, 238, textWidth);

  context.fillStyle = "#302215";
  context.font = bodyFont;
  lines.forEach((line, index) => context.fillText(line, margin, 351 + index * lineHeight));

  context.fillStyle = "#654a32";
  context.font = "24px Arial, sans-serif";
  context.textAlign = "right";
  context.fillText(`Page ${page} of ${pageCount}`, pageWidth - margin, 1372);

  try {
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => result ? resolve(result) : reject(new Error("Could not create this diary image.")), "image/png");
    });
    const suffix = pageCount > 1 ? `-page-${page}` : "";
    return new File([blob], `mangdiary-${entryDate}-${entryIndex}${suffix}.png`, { type: "image/png" });
  } finally {
    canvas.width = canvas.height = 0;
  }
}
