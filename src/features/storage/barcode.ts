// Minimal Code128-B encoder for product labels (printable, scannable).
const PATTERNS = [
  '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
  '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
  '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
  '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
  '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
  '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
  '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
  '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
  '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
  '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
  '114131','311141','411131','211412','211214','211232','2331112',
];

export interface BarcodeBar {
  readonly x: number;
  readonly width: number;
}

/** Returns bars (in module units) and total width in modules. */
export function code128b(value: string): {bars: BarcodeBar[]; width: number} {
  const clean = (value || '').split('').map((ch) => {
    const code = ch.charCodeAt(0);
    return code >= 32 && code <= 126 ? code - 32 : 0;
  });
  const start = 104;
  const stop = 106;
  const values = [start, ...clean];
  const checksum = values.reduce((sum, v, index) => sum + v * index, start) % 103;
  values.push(checksum, stop);

  const bars: BarcodeBar[] = [];
  let x = 0;
  for (const code of values) {
    const pattern = PATTERNS[code] ?? PATTERNS[0];
    for (let i = 0; i < pattern.length; i += 1) {
      const w = Number(pattern[i]);
      if (i % 2 === 0) bars.push({x, width: w});
      x += w;
    }
  }
  return {bars, width: x};
}

export function barcodeSvg(value: string, options?: {height?: number; showText?: boolean}): string {
  const {bars, width} = code128b(value);
  const height = options?.height ?? 48;
  const textHeight = options?.showText === false ? 0 : 14;
  const rects = bars
    .map((bar) => `<rect x="${bar.x}" y="0" width="${bar.width}" height="${height}" fill="#000"/>`)
    .join('');
  const text = options?.showText === false
    ? ''
    : `<text x="${width / 2}" y="${height + 11}" text-anchor="middle" font-family="monospace" font-size="11" fill="#000">${escapeHtml(value)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height + textHeight}" width="100%" height="${height + textHeight}" preserveAspectRatio="none">${rects}${text}</svg>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function openPrintWindow(title: string, html: string, pageSize = 'A4'): void {
  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) {
    window.alert('يرجى السماح بالنوافذ المنبثقة للطباعة.');
    return;
  }
  const sizeRule = pageSize === 'thermal'
    ? '@page { size: 50mm 25mm; margin: 1mm; } body { margin: 0; }'
    : '@page { size: A4; margin: 10mm; } body { margin: 0; font-family: Arial, sans-serif; }';
  win.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
  <style>${sizeRule}
    * { box-sizing: border-box; }
    .labels { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4mm; }
    .label { border: 1px solid #cbd5e1; border-radius: 2mm; padding: 2mm; text-align: center; break-inside: avoid; }
    .label .company { font-size: 9px; color: #475569; }
    .label .client { font-size: 9px; color: #64748b; }
    .label .name { font-size: 11px; font-weight: 700; margin: 1mm 0; }
    .label .code { font-size: 10px; font-family: monospace; }
    .thermal .labels { display: block; }
    .thermal .label { border: 0; padding: 0; width: 48mm; height: 23mm; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px; text-align: right; }
    h1 { font-size: 16px; margin: 0 0 8px; }
    .meta { display: grid; grid-template-columns: repeat(2, 1fr); gap: 4px 16px; font-size: 12px; margin-bottom: 10px; }
    .sign { display: flex; justify-content: space-between; margin-top: 28px; font-size: 12px; }
  </style></head><body class="${pageSize === 'thermal' ? 'thermal' : ''}">${html}</body></html>`);
  win.document.close();
  win.focus();
  window.setTimeout(() => win.print(), 250);
}
