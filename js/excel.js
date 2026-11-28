// Exporta todo a un Excel DECORADO con la marca VI CONCEPMI (ExcelJS, vendor/exceljs.min.js, MIT; se carga solo al usarlo):
//   · Dashboard: banner con logo, indicadores, podio, gráfico de la Copa (imagen dibujada en un canvas) y guía de hojas.
//   · Copa general: tabla con grupos (académicos, culturales, talleres, charlas), medallas y barras en el total.
//   · Una hoja por concurso: resultados + «Puntaje de cada jurado» (matriz con escala de color) y hoja de detalle por criterio.
//   · Talleres, Charlas, Todos los votos, Borrados, Jurados y Talleristas (con códigos).
import { CONCURSOS } from "./concursos.js?v=202611281740";
import { resultados, copaGeneral, textoGymkana } from "./calculo.js?v=202611281740";
import { TALLERES, PUNTOS_TALLER, tallerPorId } from "./talleres.js?v=202611281740";
import { CHARLAS, PUNTOS_CHARLA } from "./charlas.js?v=202611281740";

// ---------- Marca ----------
const C = {
  noche: "FF170D56", indigo: "FF24107A", morado: "FF4A17B5", violeta: "FF6E2BE6", lila: "FFA98BFF", lilaSuave: "FFF3EEFF", lilaLinea: "FFD9CCFF",
  celeste: "FF1FCBEA", naranja: "FFFF6A1F", coral: "FFFD443F", verde: "FF3BE08F", oro: "FFFFC23D", plata: "FFD7DCEA", bronce: "FFE08A4A",
  blanco: "FFFFFFFF", tinta: "FF1E1546", gris: "FF6B6489",
  oroSuave: "FFFFF3CC", plataSuave: "FFEEF1F8", bronceSuave: "FFFBE3D2",
};
const hex = (argb) => `#${argb.slice(2)}`;
const GRUPOS = [
  { id: "academico", txt: "Concursos académicos", color: C.celeste },
  { id: "cultural", txt: "Eventos culturales", color: C.naranja },
  { id: "talleres", txt: "Talleres", color: C.violeta },
  { id: "charlas", txt: "Charlas (trivia)", color: C.oro },
];
const FUENTE = "Calibri";
const fill = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const linea = { style: "thin", color: { argb: C.lilaLinea } };
const bordes = { top: linea, left: linea, bottom: linea, right: linea };
const sancion = (aj) => (aj?.descalificado ? "Descalificado" : aj?.walkover ? "Walkover" : aj?.retraso ? "Entrega tardía (−10 % escrita)" : "");
const r2 = (x) => (x == null || x === "" ? null : Math.round(x * 100) / 100);
const nombreHoja = (s, usadas) => { let n = s.replace(/[\\/?*[\]:]/g, "").slice(0, 31), k = 2; while (usadas.has(n)) n = `${n.slice(0, 28)} ${k++}`; usadas.add(n); return n; };
const fecha = (d) => (d ? new Date(d).toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short" }) : "");

// ---------- Carga de librerías e imágenes ----------
const cargarExcelJS = () => window.ExcelJS ? Promise.resolve(window.ExcelJS) : new Promise((res, rej) => {
  const s = document.createElement("script"); s.src = "vendor/exceljs.min.js";
  s.onload = () => res(window.ExcelJS); s.onerror = () => rej(new Error("No se pudo cargar el generador de Excel")); document.head.append(s);
});
const imagenBase64 = async (ruta) => {
  try { const b = await (await fetch(ruta)).blob();
    return await new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => res(null); r.readAsDataURL(b); });
  } catch { return null; }
};

// ---------- Piezas de diseño ----------
// Banner superior: fila 1 título (noche), fila 2 subtítulo (morado), fila 3 respiro
function banner(wb, ws, logo, titulo, subtitulo, ncol, color = C.noche) {
  ws.getRow(1).height = 46; ws.getRow(2).height = 24; ws.getRow(3).height = 8;
  ws.mergeCells(1, 1, 1, ncol); ws.mergeCells(2, 1, 2, ncol);
  const t = ws.getCell(1, 1); t.value = titulo; t.fill = fill(color);
  t.font = { name: FUENTE, size: 20, bold: true, color: { argb: C.blanco } }; t.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  const s = ws.getCell(2, 1); s.value = subtitulo; s.fill = fill(C.morado);
  s.font = { name: FUENTE, size: 11, italic: true, color: { argb: C.blanco } }; s.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  for (let c = 1; c <= ncol; c++) { ws.getCell(1, c).fill = fill(color); ws.getCell(2, c).fill = fill(C.morado); }
  if (logo != null) {
    const px = (i) => Math.round((ws.getColumn(i).width || 12) * 7 + 5);
    const total = Array.from({ length: ncol }, (_, i) => px(i + 1)).reduce((a, b) => a + b, 0);
    const w = Math.min(230, Math.max(120, total * 0.3)), h = w * 167 / 1200;
    let falta = w + 14, col = ncol;
    while (col > 1 && falta > px(col)) { falta -= px(col); col--; }
    ws.addImage(logo, { tl: { col: col - 1 + Math.max(0, (px(col) - falta) / px(col)), row: 0.5 - h / 92 }, ext: { width: w, height: h } });
  }
}
const nota = (ws, fila, texto, ncol, { color = C.gris, negrita = false, tam = 10, alto } = {}) => {
  ws.mergeCells(fila, 1, fila, ncol); const c = ws.getCell(fila, 1); c.value = texto;
  c.font = { name: FUENTE, size: tam, bold: negrita, color: { argb: color } }; c.alignment = { wrapText: true, vertical: "middle", indent: 1 };
  ws.getRow(fila).height = alto || Math.max(18, Math.ceil(String(texto).length / (ncol * 11)) * 15);
  return fila + 1;
};
const seccion = (ws, fila, texto, ncol, color = C.morado) => {
  ws.mergeCells(fila, 1, fila, ncol); const c = ws.getCell(fila, 1); c.value = texto;
  c.font = { name: FUENTE, size: 13, bold: true, color: { argb: color } }; c.alignment = { vertical: "bottom", indent: 0 };
  c.border = { bottom: { style: "medium", color: { argb: color } } };
  for (let k = 2; k <= ncol; k++) ws.getCell(fila, k).border = { bottom: { style: "medium", color: { argb: color } } };
  ws.getRow(fila).height = 24; return fila + 1;
};

// Tabla con encabezado de marca, filas cebra, medallas en el puesto y barras opcionales.
// cols: [{ h, v: (fila) => valor, w, fmt, al, negrita, barra, escala }]
function tabla(ws, fila, cols, filas, { medallas = false, colorCab = C.morado, filtro = false } = {}) {
  const lineas = Math.max(1, ...cols.map((col) => String(col.h).split("\n").reduce((n, t) => n + Math.max(1, Math.ceil(t.length / Math.max(6, (col.w || 12) * 0.95))), 0)));
  const cab = ws.getRow(fila); cab.height = Math.max(30, lineas * 14 + 8);
  cols.forEach((col, i) => {
    const c = cab.getCell(i + 1); c.value = col.h; c.fill = fill(col.cab || colorCab);
    c.font = { name: FUENTE, size: 10, bold: true, color: { argb: col.cabTinta || C.blanco } };
    c.alignment = { vertical: "middle", horizontal: "center", wrapText: true }; c.border = bordes;
    if (col.w) ws.getColumn(i + 1).width = Math.max(ws.getColumn(i + 1).width || 0, col.w);
  });
  const ini = fila + 1;
  filas.forEach((f, k) => {
    const r = ws.getRow(ini + k);
    const lin = Math.max(1, ...cols.filter((col) => col.wrap).map((col) => { const v = col.v(f); return v == null ? 1 : Math.ceil(String(v).length / Math.max(6, (col.w || 12) * 1.05)); }));
    r.height = Math.min(110, Math.max(20, lin * 13 + 6));
    const p = medallas ? f.__puesto : null, med = p === 1 ? C.oroSuave : p === 2 ? C.plataSuave : p === 3 ? C.bronceSuave : null;
    cols.forEach((col, i) => {
      const c = r.getCell(i + 1); const v = col.v(f); c.value = v === undefined ? null : v;
      c.font = { name: FUENTE, size: 10, bold: !!col.negrita, color: { argb: col.tinta || C.tinta } };
      c.alignment = { vertical: "middle", horizontal: col.al || (typeof v === "number" ? "center" : "left"), wrapText: !!col.wrap, indent: col.al === "left" || (!col.al && typeof v !== "number") ? 1 : 0 };
      c.fill = fill(med || (k % 2 ? C.lilaSuave : C.blanco)); c.border = bordes;
      if (col.fmt) c.numFmt = col.fmt;
    });
    if (medallas && p >= 1 && p <= 3) { const c = r.getCell(1); c.value = `${["🥇", "🥈", "🥉"][p - 1]} ${p}`; c.font = { name: FUENTE, size: 11, bold: true, color: { argb: C.tinta } }; }
  });
  const fin = ini + filas.length - 1;
  if (filas.length) cols.forEach((col, i) => {
    const ref = `${ws.getColumn(i + 1).letter}${ini}:${ws.getColumn(i + 1).letter}${fin}`;
    if (col.barra) ws.addConditionalFormatting({ ref, rules: [{ type: "dataBar", priority: 1, gradient: true, cfvo: [{ type: "num", value: 0 }, { type: "max" }], color: { argb: col.barra } }] });
    if (col.escala) ws.addConditionalFormatting({ ref, rules: [{ type: "colorScale", priority: 1, cfvo: [{ type: "min" }, { type: "percentile", value: 50 }, { type: "max" }], color: [{ argb: "FFFDE2E2" }, { argb: "FFFFF6D5" }, { argb: "FFCFF7E4" }] }] });
  });
  if (filtro && filas.length) ws.autoFilter = { from: { row: fila, column: 1 }, to: { row: fin, column: cols.length } };
  return (filas.length ? fin : fila) + 2;
}
const anchos = (ws, cols) => cols.forEach((col, i) => { if (col.w) ws.getColumn(i + 1).width = Math.max(ws.getColumn(i + 1).width || 0, col.w); });
const vacioFila = (ws, fila, ncol, texto) => nota(ws, fila, texto, ncol, { color: C.gris, tam: 10 });
const hojaNueva = (wb, usadas, nombre, color, { congelar = 0, ancho = true } = {}) => {
  const ws = wb.addWorksheet(nombreHoja(nombre, usadas), { properties: { tabColor: { argb: color } }, views: [{ showGridLines: false, ...(congelar ? { state: "frozen", ySplit: congelar } : {}) }] });
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } };
  if (ancho) ws.properties.defaultColWidth = 12;
  return ws;
};

// ---------- Gráfico de la Copa (canvas → PNG) ----------
function graficoCopa(copa, grupoDe) {
  const N = Math.max(copa.length, 1), barH = 26, gap = 12, top = 96, izq = 250, der = 90, ancho = 1300;
  const alto = top + N * (barH + gap) + 40;
  const cv = document.createElement("canvas"); cv.width = ancho * 2; cv.height = alto * 2;
  const g = cv.getContext("2d"); g.scale(2, 2);
  g.fillStyle = "#FFFFFF"; g.fillRect(0, 0, ancho, alto);
  g.fillStyle = hex(C.noche); g.font = "bold 22px Calibri, Arial, sans-serif"; g.fillText("Copa CONCEPMI · puntos por delegación", 24, 38);
  g.font = "13px Calibri, Arial, sans-serif"; g.fillStyle = hex(C.gris); g.fillText("Cada barra suma lo que ganó la delegación en concursos académicos, culturales, talleres y charlas.", 24, 60);
  let lx = 24; g.font = "bold 13px Calibri, Arial, sans-serif";
  for (const gr of GRUPOS) { g.fillStyle = hex(gr.color); g.fillRect(lx, 72, 14, 14); g.fillStyle = hex(C.tinta); g.fillText(gr.txt, lx + 20, 84); lx += g.measureText(gr.txt).width + 48; }
  const max = Math.max(1, ...copa.map((f) => f.total)), escala = (ancho - izq - der) / max;
  copa.forEach((f, i) => {
    const y = top + i * (barH + gap);
    const med = f.puesto === 1 ? "🥇 " : f.puesto === 2 ? "🥈 " : f.puesto === 3 ? "🥉 " : `${f.puesto}.  `;
    g.fillStyle = hex(C.tinta); g.font = `${f.puesto <= 3 ? "bold " : ""}14px Calibri, Arial, sans-serif`; g.textAlign = "right";
    const nom = `${med}${f.delegacion.siglas || f.delegacion.nombre}`; g.fillText(nom.length > 32 ? `${nom.slice(0, 31)}…` : nom, izq - 14, y + barH / 2 + 5); g.textAlign = "left";
    g.fillStyle = "#F3EEFF"; g.fillRect(izq, y, ancho - izq - der, barH);
    let x = izq;
    for (const gr of GRUPOS) { const v = grupoDe(f)[gr.id] || 0; if (!v) continue; const w = v * escala; g.fillStyle = hex(gr.color); g.fillRect(x, y, w, barH);
      if (w > 34) { g.fillStyle = gr.id === "charlas" ? hex(C.tinta) : "#FFFFFF"; g.font = "bold 12px Calibri, Arial, sans-serif"; g.textAlign = "center"; g.fillText(String(v), x + w / 2, y + barH / 2 + 4); g.textAlign = "left"; }
      x += w; }
    g.fillStyle = hex(C.noche); g.font = "bold 15px Calibri, Arial, sans-serif"; g.fillText(`${f.total} pts`, x + 8, y + barH / 2 + 5);
  });
  return { base64: cv.toDataURL("image/png"), ancho, alto };
}

// =================== Exportar ===================
export async function exportarExcel(data) {
  const ExcelJS = await cargarExcelJS();
  const wb = new ExcelJS.Workbook(); wb.creator = "Panel Maestro · VI CONCEPMI 2026"; wb.created = new Date();
  const usadas = new Set();
  const logoB64 = await imagenBase64("img/concepmi-vi-logo.png");
  const logo = logoB64 ? wb.addImage({ base64: logoB64, extension: "png" }) : null;
  const jur = new Map(data.jurados.map((j) => [j.id, j])), del = new Map(data.delegaciones.map((d) => [d.id, d]));
  const ahora = new Date(), cuando = ahora.toLocaleString("es-PE", { dateStyle: "long", timeStyle: "short" });
  const sub = `PMI Lima Perú Chapter Student Club · 24 y 26/11/2026 · UNMSM · generado el ${cuando}`;

  const copa = copaGeneral(data);
  const grupoDe = (f) => {
    const o = { academico: 0, cultural: 0, talleres: 0, charlas: 0 };
    for (const c of CONCURSOS) o[c.tipo === "cultural" ? "cultural" : "academico"] += f.pts[c.id] || 0;
    for (const t of TALLERES) o.talleres += f.pts[t.id] || 0;
    for (const c of CHARLAS) o.charlas += f.pts[c.id] || 0;
    return o;
  };
  const resPor = Object.fromEntries(CONCURSOS.map((c) => [c.id, resultados(c.id, data)]));
  const conResultados = CONCURSOS.filter((c) => resPor[c.id].some((f) => f.copa > 0 || f.puesto));
  const hojasConcurso = {};

  // =================== 1 · DASHBOARD ===================
  {
    const ws = hojaNueva(wb, usadas, "Dashboard", C.naranja);
    const N = 12; for (let i = 1; i <= N; i++) ws.getColumn(i).width = 11.5;
    banner(wb, ws, logo, "VI CONCEPMI 2026 · Resultados oficiales", sub, N);
    let fila = 4;
    // Indicadores
    const kpis = [
      { n: data.delegaciones.length, t: "Delegaciones", c: C.morado },
      { n: `${conResultados.length} / ${CONCURSOS.length}`, t: "Concursos con resultados", c: C.celeste },
      { n: data.calificaciones.length, t: "Calificaciones de jurados", c: C.naranja },
      { n: data.jurados.length + (data.talleristas || []).length, t: "Jurados y talleristas", c: C.violeta },
    ];
    kpis.forEach((k, i) => {
      const c1 = i * 3 + 1, c2 = c1 + 2;
      ws.mergeCells(fila, c1, fila + 1, c2); ws.mergeCells(fila + 2, c1, fila + 2, c2);
      const a = ws.getCell(fila, c1); a.value = k.n; a.font = { name: FUENTE, size: 26, bold: true, color: { argb: C.blanco } }; a.alignment = { horizontal: "center", vertical: "middle" };
      const b = ws.getCell(fila + 2, c1); b.value = k.t.toUpperCase(); b.font = { name: FUENTE, size: 9, bold: true, color: { argb: C.blanco } }; b.alignment = { horizontal: "center", vertical: "top" };
      for (let r = fila; r <= fila + 2; r++) for (let c = c1; c <= c2; c++) { ws.getCell(r, c).fill = fill(k.c); ws.getCell(r, c).border = { left: { style: "medium", color: { argb: C.blanco } }, right: { style: "medium", color: { argb: C.blanco } } }; }
    });
    ws.getRow(fila).height = 22; ws.getRow(fila + 1).height = 22; ws.getRow(fila + 2).height = 18;
    fila += 4;
    // Podio
    fila = seccion(ws, fila, "🏆  Podio de la Copa CONCEPMI", N);
    const podio = [2, 1, 3].map((p) => copa.filter((f) => f.puesto === p));
    const estilos = { 1: [C.oro, "1.er LUGAR", 30], 2: [C.plata, "2.º LUGAR", 24], 3: [C.bronce, "3.er LUGAR", 24] };
    [2, 1, 3].forEach((p, i) => {
      const c1 = i * 4 + 1, c2 = c1 + 3, [col, txt] = estilos[p], gente = podio[i];
      ws.mergeCells(fila, c1, fila, c2); ws.mergeCells(fila + 1, c1, fila + 2, c2); ws.mergeCells(fila + 3, c1, fila + 3, c2);
      const a = ws.getCell(fila, c1); a.value = `${["🥇", "🥈", "🥉"][p - 1]}  ${txt}`; a.font = { name: FUENTE, size: 11, bold: true, color: { argb: C.tinta } };
      const b = ws.getCell(fila + 1, c1); b.value = gente.length ? gente.map((f) => f.delegacion.nombre).join(" · ") : "—"; b.font = { name: FUENTE, size: p === 1 ? 15 : 13, bold: true, color: { argb: C.noche } };
      const d = ws.getCell(fila + 3, c1); d.value = gente.length ? `${gente[0].total} puntos` : ""; d.font = { name: FUENTE, size: 12, bold: true, color: { argb: C.morado } };
      for (const x of [a, b, d]) x.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      for (let r = fila; r <= fila + 3; r++) for (let c = c1; c <= c2; c++) { ws.getCell(r, c).fill = fill(r === fila ? col : p === 1 ? C.oroSuave : p === 2 ? C.plataSuave : C.bronceSuave); ws.getCell(r, c).border = { left: { style: "medium", color: { argb: C.blanco } }, right: { style: "medium", color: { argb: C.blanco } } }; }
    });
    for (let r = fila; r <= fila + 3; r++) ws.getRow(r).height = r === fila + 1 || r === fila + 2 ? 22 : 20;
    fila += 5;
    // Gráfico
    fila = seccion(ws, fila, "📊  Gráfico de la Copa", N);
    if (copa.length) {
      const gr = graficoCopa(copa, grupoDe), anchoPx = 12 * 11.5 * 7.3, altoPx = anchoPx * gr.alto / gr.ancho, filas = Math.ceil(altoPx / 20);
      for (let r = fila; r < fila + filas; r++) ws.getRow(r).height = 15; // 15 pt = 20 px
      ws.addImage(wb.addImage({ base64: gr.base64, extension: "png" }), { tl: { col: 0, row: fila - 1 }, ext: { width: anchoPx, height: altoPx } });
      fila += filas + 1;
    } else fila = vacioFila(ws, fila, N, "Aún no hay delegaciones registradas.");
    // Campeones por concurso
    fila = seccion(ws, fila, "🎖️  Campeones de cada concurso", N);
    const camp = CONCURSOS.map((c) => { const r = resPor[c.id].filter((f) => f.puesto); const p = (n) => r.filter((f) => f.puesto === n).map((f) => f.delegacion.siglas || f.delegacion.nombre).join(" · ") || "—";
      return { c, p1: p(1), p2: p(2), p3: p(3) }; });
    for (let i = 1; i <= N; i++) ws.getColumn(i).width = 11.5;
    const colsCamp = [{ h: "Tipo", v: (x) => (x.c.tipo === "cultural" ? "Cultural" : "Académico") }, { h: "Concurso", v: (x) => x.c.nombre, negrita: true }, { h: "Máx. Copa", v: (x) => x.c.maxCopa }, { h: "🥇 1.º", v: (x) => x.p1, negrita: true }, { h: "🥈 2.º", v: (x) => x.p2 }, { h: "🥉 3.º", v: (x) => x.p3 }];
    // usamos 2 columnas por dato para que quepa en el ancho del dashboard
    const ini = fila; const cab = ws.getRow(fila); cab.height = 26;
    const pares = [[1, 2], [3, 5], [6, 6], [7, 8], [9, 10], [11, 12]];
    colsCamp.forEach((col, i) => { const [a, b] = pares[i]; if (b > a) ws.mergeCells(fila, a, fila, b); const c = ws.getCell(fila, a); c.value = col.h; c.fill = fill(C.morado); c.font = { name: FUENTE, size: 10, bold: true, color: { argb: C.blanco } }; c.alignment = { horizontal: "center", vertical: "middle" }; });
    camp.forEach((x, k) => { const r = fila + 1 + k; ws.getRow(r).height = 20;
      colsCamp.forEach((col, i) => { const [a, b] = pares[i]; if (b > a) ws.mergeCells(r, a, r, b); const c = ws.getCell(r, a); c.value = col.v(x);
        c.font = { name: FUENTE, size: 10, bold: !!col.negrita, color: { argb: i === 0 ? (x.c.tipo === "cultural" ? C.naranja : C.morado) : C.tinta } };
        c.alignment = { horizontal: i === 1 ? "left" : "center", vertical: "middle", indent: i === 1 ? 1 : 0, wrapText: true };
        for (let q = a; q <= b; q++) { ws.getCell(r, q).fill = fill(i === 3 && x.p1 !== "—" ? C.oroSuave : k % 2 ? C.lilaSuave : C.blanco); ws.getCell(r, q).border = bordes; } }); });
    fila = ini + camp.length + 3;
    // Guía
    fila = seccion(ws, fila, "📘  Cómo leer este Excel", N);
    const guia = [
      ["Copa general", "Tabla oficial de la Copa: lo que ganó cada delegación en cada concurso, taller y charla, y el TOTAL. Las barras moradas comparan los totales."],
      ["Una hoja por concurso", "Puesto, promedio de los jurados, sanciones y puntos a la Copa. En los concursos con rúbrica, abajo está la tabla «Puntaje de cada jurado» (verde = más alto, rojo = más bajo)."],
      ["Hojas «· jurados»", "El detalle de cada calificación: qué puso cada jurado en cada criterio, el total y su comentario."],
      ["Talleres y Charlas", "Equipos ganadores de los talleres (+40 por delegación) y podio de la trivia de cada charla (+20, +10, +5)."],
      ["Todos los votos / Borrados", "Respaldo completo: todas las calificaciones guardadas y las que se borraron, con su motivo."],
      ["Jurados / Talleristas", "Lista con sus códigos de acceso. ⚠️ Es información privada: no compartas esas hojas."],
      ["Reglas", "El puntaje de rúbrica es el promedio de los jurados redondeado a entero. Los empates comparten el promedio de los puntos. Walkover o descalificado = 0."],
    ];
    guia.forEach(([t, d], k) => { const r = fila + k; ws.mergeCells(r, 1, r, 3); ws.mergeCells(r, 4, r, N);
      const a = ws.getCell(r, 1); a.value = t; a.font = { name: FUENTE, size: 10, bold: true, color: { argb: C.morado } }; a.alignment = { vertical: "middle", indent: 1, wrapText: true };
      const b = ws.getCell(r, 4); b.value = d; b.font = { name: FUENTE, size: 10, color: { argb: C.tinta } }; b.alignment = { vertical: "middle", wrapText: true, indent: 1 };
      for (let c = 1; c <= N; c++) { ws.getCell(r, c).fill = fill(k % 2 ? C.lilaSuave : C.blanco); ws.getCell(r, c).border = { bottom: linea }; }
      ws.getRow(r).height = 32; });
    fila += guia.length + 1;
    nota(ws, fila, "VI Congreso Nacional de Comunidades Estudiantiles del PMI · «Conecta · Inspira · Potencia»", N, { color: C.lila, tam: 9 });
  }

  // =================== 2 · COPA GENERAL ===================
  {
    const ws = hojaNueva(wb, usadas, "Copa general", C.morado, { congelar: 6 });
    const cols = [
      { h: "Puesto", v: (f) => f.puesto, w: 9, al: "center", negrita: true },
      { h: "Delegación", v: (f) => f.delegacion.nombre, w: 34, negrita: true, wrap: true },
      { h: "Siglas", v: (f) => f.delegacion.siglas || "", w: 10, al: "center" },
    ];
    const grupoCols = [];
    const add = (g, h, v) => { cols.push({ h, v, w: 13, cab: g.color, cabTinta: g.id === "charlas" ? C.tinta : C.blanco }); grupoCols.push(g); };
    for (const c of CONCURSOS.filter((x) => x.tipo !== "cultural")) add(GRUPOS[0], `${c.nombre}\n(máx ${c.maxCopa})`, (f) => f.pts[c.id] ?? null);
    for (const c of CONCURSOS.filter((x) => x.tipo === "cultural")) add(GRUPOS[1], `${c.nombre}\n(máx ${c.maxCopa})`, (f) => f.pts[c.id] ?? null);
    for (const t of TALLERES) add(GRUPOS[2], `Taller ${t.num}\n(${PUNTOS_TALLER})`, (f) => f.pts[t.id] ?? null);
    for (const c of CHARLAS) add(GRUPOS[3], `Charla ${c.num}\n(1.º ${PUNTOS_CHARLA})`, (f) => f.pts[c.id] ?? null);
    cols.push({ h: "TOTAL\nCOPA", v: (f) => f.total, w: 16, negrita: true, cab: C.noche, barra: C.violeta, tinta: C.noche });
    const N = cols.length; anchos(ws, cols);
    banner(wb, ws, logo, "🏆 Copa CONCEPMI · Tabla general", sub, N);
    nota(ws, 4, "Suma de los puntos que cada delegación ganó en los 8 concursos, los 4 talleres y las 3 charlas. Celda vacía = no participó o aún no hay resultado. Las filas doradas, plateadas y bronce son el podio.", N);
    // fila 5: grupos
    let c0 = 4; ws.getRow(5).height = 20;
    for (const g of GRUPOS) { const n = grupoCols.filter((x) => x === g).length; if (!n) continue;
      ws.mergeCells(5, c0, 5, c0 + n - 1); const c = ws.getCell(5, c0); c.value = g.txt.toUpperCase(); c.fill = fill(g.color);
      c.font = { name: FUENTE, size: 10, bold: true, color: { argb: g.id === "charlas" ? C.tinta : C.blanco } }; c.alignment = { horizontal: "center", vertical: "middle" }; c0 += n; }
    tabla(ws, 6, cols, copa.map((f) => ({ ...f, __puesto: f.puesto })), { medallas: true, filtro: true });
  }

  // =================== 3 · HOJAS POR CONCURSO ===================
  for (const c of CONCURSOS) {
    const filas = resPor[c.id], color = c.tipo === "cultural" ? C.naranja : C.celeste;
    const ws = hojaNueva(wb, usadas, c.nombre, color); hojasConcurso[c.id] = ws;
    let cols;
    const P = { h: "Puesto", v: (f) => f.puesto ?? null, w: 9, al: "center", negrita: true };
    const D = { h: "Delegación", v: (f) => f.delegacion.nombre, w: 34, negrita: true, wrap: true };
    if (c.modo === "rubrica") {
      cols = [P, D];
      for (const sp of c.subpruebas) {
        cols.push({ h: c.subpruebas.length > 1 ? `${sp.nombre}\npromedio (máx ${sp.max})` : `Promedio rúbrica\n(máx ${sp.max})`, v: (f) => r2(f.porSub[sp.id]?.promedio), fmt: "0.00", w: 16 });
        cols.push({ h: c.subpruebas.length > 1 ? `Votos\n${sp.nombre.split(" ")[0]} ${sp.nombre.split(" ")[1] || ""}` : "Votos", v: (f) => f.porSub[sp.id]?.votos ?? 0, w: 10 });
      }
      cols.push({ h: "Penalidad", v: (f) => r2(f.penal) || null, w: 11, fmt: "0.00", tinta: C.coral }, { h: "Sanción", v: (f) => sancion(f.ajuste), w: 18, wrap: true, tinta: C.coral },
        { h: "Puntaje final\n(entero)", v: (f) => f.rubrica ?? null, w: 13, negrita: true, barra: C.celeste }, { h: "Puntos\nCopa", v: (f) => f.copa ?? null, w: 11, negrita: true, cab: C.noche, tinta: C.noche });
    } else if (c.modo === "gymkana") {
      cols = [P, D];
      for (const sp of c.subpruebas) {
        cols.push({ h: `${sp.corto}\nregistro`, v: (f) => (f.det[sp.id]?.datos ? textoGymkana(sp, f.det[sp.id].datos) : ""), w: 16, wrap: true });
        cols.push({ h: `${sp.corto}\npts (máx ${sp.max})`, v: (f) => f.det[sp.id]?.pts ?? null, w: 11 });
      }
      cols.push({ h: "Sanción", v: (f) => sancion(f.ajuste), w: 16, tinta: C.coral }, { h: "Total\nGymkana", v: (f) => f.copa ?? null, w: 12, negrita: true, cab: C.noche, barra: C.naranja });
    } else if (c.id === "conocimientos") {
      const rv = (x) => (x?.rival ? del.get(x.rival)?.nombre || x.rival : "");
      cols = [P, D, { h: "Enfrentamiento 1\npuntos", v: (f) => f.datos.e1?.puntos ?? null, w: 15 }, { h: "Enf. 1 rival", v: (f) => rv(f.datos.e1), w: 26, wrap: true },
        { h: "Enfrentamiento 2\npuntos", v: (f) => f.datos.e2?.puntos ?? null, w: 15 }, { h: "Enf. 2 rival", v: (f) => rv(f.datos.e2), w: 26, wrap: true },
        { h: "No se\npresentó", v: (f) => (f.ajuste.walkover ? "Sí" : ""), w: 10, al: "center", tinta: C.coral }, { h: "Puntos\nCopa", v: (f) => f.copa ?? null, w: 11, negrita: true, cab: C.noche, barra: C.celeste }];
    } else {
      cols = [P, D, { h: "Likes\nTikTok", v: (f) => f.datos.tiktok ?? null, w: 12, fmt: "#,##0" }, { h: "Likes\nInstagram", v: (f) => f.datos.instagram ?? null, w: 12, fmt: "#,##0" },
        { h: "Total\nlikes", v: (f) => (f.ajuste.walkover ? null : f.likes), w: 12, fmt: "#,##0", negrita: true, barra: C.naranja }, { h: "Desempate", v: (f) => f.desempate || "", w: 12 },
        { h: "No presentó\nvideo", v: (f) => (f.ajuste.walkover ? "Sí" : ""), w: 12, al: "center", tinta: C.coral }, { h: "Puntos\nCopa", v: (f) => f.copa ?? null, w: 11, negrita: true, cab: C.noche }];
    }
    const N = Math.max(cols.length, 8); anchos(ws, cols);
    banner(wb, ws, logo, `${c.nombre}${c.apodo ? ` · ${c.apodo}` : ""}`, `${c.tipo === "cultural" ? "Evento cultural" : "Concurso académico"} · hasta ${c.maxCopa} puntos para la Copa · generado el ${cuando}`, N, c.tipo === "cultural" ? C.indigo : C.noche);
    let fila = 4;
    if (c.nota) fila = nota(ws, fila, c.nota, N);
    fila = seccion(ws, fila + 1, "Resultados", N, color === C.naranja ? C.naranja : C.morado);
    fila = filas.length ? tabla(ws, fila, cols, filas.map((f) => ({ ...f, __puesto: f.puesto })), { medallas: true }) : vacioFila(ws, fila, N, "Sin resultados todavía.");

    if (c.modo === "rubrica") {
      const votos = data.calificaciones.filter((x) => x.concurso_id === c.id);
      for (const sp of c.subpruebas) {
        const vs = votos.filter((x) => x.subprueba === sp.id); if (!vs.length) continue;
        const jids = [...new Set(vs.map((x) => x.jurado_id))].sort((a, b) => (jur.get(a)?.nombre || "").localeCompare(jur.get(b)?.nombre || ""));
        fila = seccion(ws, fila, `Puntaje de cada jurado${c.subpruebas.length > 1 ? ` · ${sp.nombre}` : ""} (sobre ${sp.max})`, N);
        const mcols = [P, D,
          ...jids.map((j) => ({ h: jur.get(j)?.nombre || "Jurado", v: (f) => vs.find((x) => x.jurado_id === j && x.delegacion_id === f.delegacion.id)?.total ?? null, w: 15, escala: true, fmt: "0.##" })),
          { h: "Promedio", v: (f) => r2(f.porSub[sp.id]?.promedio), w: 12, fmt: "0.00", negrita: true, cab: C.noche }];
        fila = tabla(ws, fila, mcols, filas.filter((f) => vs.some((x) => x.delegacion_id === f.delegacion.id)).map((f) => ({ ...f, __puesto: f.puesto })), { colorCab: C.violeta, medallas: true });
      }
      // Hoja de detalle por criterio
      if (votos.length) {
        const wd = hojaNueva(wb, usadas, `${c.nombre} · jurados`, color, { congelar: 5 });
        const crit = c.subpruebas.flatMap((sp) => sp.criterios.map((k, i) => ({ sp, k, i })));
        const dcols = [{ h: "Delegación", v: (x) => del.get(x.delegacion_id)?.nombre || "", w: 30, negrita: true, wrap: true }, { h: "Jurado", v: (x) => jur.get(x.jurado_id)?.nombre || "", w: 24, wrap: true },
          ...(c.subpruebas.length > 1 ? [{ h: "Fase", v: (x) => c.subpruebas.find((s) => s.id === x.subprueba)?.nombre || x.subprueba, w: 18, wrap: true }] : []),
          ...crit.map(({ sp, k, i }) => ({ h: `${c.subpruebas.length > 1 ? `${sp.id[0].toUpperCase()}${i + 1}` : i + 1}. ${k.nombre}\n(máx ${k.max})`, v: (x) => (x.subprueba === sp.id ? x.datos?.[k.id] ?? null : null), w: 13, fmt: "0.##" })),
          { h: "Total", v: (x) => x.total, w: 10, negrita: true, cab: C.noche, barra: C.violeta, fmt: "0.##" }, { h: "Comentario", v: (x) => x.comentario || "", w: 48, wrap: true }, { h: "Última edición", v: (x) => fecha(x.actualizado), w: 17 }];
        anchos(wd, dcols); banner(wb, wd, logo, `${c.nombre} · calificación de cada jurado`, `Qué puso cada jurado en cada criterio de la rúbrica · ${sub}`, Math.min(dcols.length, 14));
        nota(wd, 4, "Una fila por calificación (delegación × jurado). Los números son los niveles elegidos por el jurado en cada criterio; el comentario es su justificación.", Math.min(dcols.length, 14));
        const orden = [...votos].sort((a, b) => (del.get(a.delegacion_id)?.nombre || "").localeCompare(del.get(b.delegacion_id)?.nombre || "") || (jur.get(a.jurado_id)?.nombre || "").localeCompare(jur.get(b.jurado_id)?.nombre || ""));
        tabla(wd, 5, dcols, orden, { filtro: true });
      }
    }
  }

  // =================== 4 · TALLERES ===================
  {
    const ws = hojaNueva(wb, usadas, "Talleres", C.violeta);
    const gan = []; for (const g of data.ganadores_talleres || []) for (const x of g.integrantes) gan.push({ g, x, t: tallerPorId(g.taller_id) });
    const cols = [{ h: "Taller", v: (r) => `Taller ${r.t?.num} · ${r.t?.nombre}`, w: 44, negrita: true, wrap: true }, { h: "Integrante", v: (r) => r.x.nombre, w: 32 },
      { h: "Delegación", v: (r) => del.get(r.x.delegacion)?.nombre || "", w: 32, wrap: true }, { h: "Tallerista", v: (r) => r.g.tallerista || "", w: 26 }, { h: "Registrado", v: (r) => fecha(r.g.actualizado), w: 17 }];
    anchos(ws, cols); banner(wb, ws, logo, "🛠️ Talleres · equipos ganadores", sub, cols.length);
    nota(ws, 4, `Cada delegación que tuvo al menos un integrante en el equipo ganador de un taller recibe ${PUNTOS_TALLER} puntos en la Copa (una sola vez por taller).`, cols.length);
    gan.length ? tabla(ws, 6, cols, gan, { colorCab: C.violeta, filtro: true }) : vacioFila(ws, 6, cols.length, "Sin ganadores todavía.");
  }

  // =================== 5 · CHARLAS ===================
  {
    const ws = hojaNueva(wb, usadas, "Charlas", C.oro);
    const filas = CHARLAS.flatMap((c) => { const r = (data.charlas || []).find((x) => x.id === c.id) || {};
      const base = { c, r }; if (!r.confirmado || !(r.podio || []).length) return [{ ...base, p: null }];
      return r.podio.map((p) => ({ ...base, p, __puesto: p.puesto })); });
    const cols = [{ h: "Charla", v: (x) => `Charla ${x.c.num} · ${x.c.nombre}`, w: 32, negrita: true, wrap: true }, { h: "Ponente", v: (x) => x.c.ponente, w: 26 },
      { h: "Preguntas", v: (x) => x.r.preguntas ?? null, w: 11 }, { h: "Jugaron", v: (x) => x.r.jugadores ?? null, w: 10 },
      { h: "Puesto", v: (x) => x.p?.puesto ?? null, w: 9, al: "center", negrita: true }, { h: "Ganador de la trivia", v: (x) => x.p?.nombre || "Sin podio confirmado", w: 32 },
      { h: "Delegación", v: (x) => (x.p ? del.get(x.p.delegacion_id)?.nombre || "" : ""), w: 30, wrap: true }, { h: "Aciertos", v: (x) => x.p?.aciertos ?? null, w: 10 }, { h: "Puntos\nCopa", v: (x) => x.p?.pts ?? null, w: 10, negrita: true, cab: C.noche }];
    anchos(ws, cols); banner(wb, ws, logo, "🎤 Charlas magistrales · trivia del auditorio", sub, cols.length);
    nota(ws, 4, "Al final de cada charla el público jugó la trivia desde su celular. El podio suma a su delegación: 1.º +20, 2.º +10 y 3.º +5.", cols.length);
    tabla(ws, 6, cols, filas, { colorCab: C.indigo });
  }

  // =================== 6 · RESPALDOS ===================
  {
    const ws = hojaNueva(wb, usadas, "Todos los votos", C.gris, { congelar: 5 });
    const nom = (id) => CONCURSOS.find((c) => c.id === id)?.nombre || id;
    const cols = [{ h: "Concurso", v: (x) => nom(x.concurso_id), w: 26, negrita: true }, { h: "Fase", v: (x) => x.subprueba, w: 12 }, { h: "Delegación", v: (x) => del.get(x.delegacion_id)?.nombre || "", w: 30, wrap: true },
      { h: "Jurado", v: (x) => jur.get(x.jurado_id)?.nombre || "", w: 24 }, { h: "Total", v: (x) => x.total, w: 9, negrita: true, fmt: "0.##" }, { h: "Comentario", v: (x) => x.comentario || "", w: 50, wrap: true },
      { h: "Fecha", v: (x) => fecha(x.actualizado), w: 17 }, { h: "Datos (respaldo técnico)", v: (x) => JSON.stringify(x.datos), w: 30 }];
    anchos(ws, cols); banner(wb, ws, logo, "🗂️ Todas las calificaciones", `Respaldo completo de los votos guardados · ${sub}`, cols.length, C.indigo);
    const votos = [...data.calificaciones].sort((a, b) => nom(a.concurso_id).localeCompare(nom(b.concurso_id)) || (del.get(a.delegacion_id)?.nombre || "").localeCompare(del.get(b.delegacion_id)?.nombre || ""));
    votos.length ? tabla(ws, 5, cols, votos, { filtro: true, colorCab: C.indigo }) : vacioFila(ws, 5, cols.length, "Sin votos todavía.");
    const borr = data.borrados || [];
    if (borr.length) {
      const wb2 = hojaNueva(wb, usadas, "Borrados", C.coral);
      const bc = [{ h: "Fecha", v: (b) => fecha(b.borrado), w: 17 }, { h: "Concurso", v: (b) => nom(b.concurso_id), w: 26 }, { h: "Fase", v: (b) => b.subprueba, w: 12 }, { h: "Jurado", v: (b) => b.jurado, w: 24 },
        { h: "Delegación", v: (b) => b.delegacion, w: 28 }, { h: "Valor", v: (b) => b.total, w: 9 }, { h: "Motivo", v: (b) => b.motivo, w: 50, wrap: true }];
      anchos(wb2, bc); banner(wb, wb2, logo, "🧾 Calificaciones borradas", `Historial con el motivo de cada borrado · ${sub}`, bc.length, C.indigo);
      tabla(wb2, 5, bc, borr, { colorCab: C.coral, filtro: true });
    }
    const js = data.jurados;
    if (js.length) {
      const w3 = hojaNueva(wb, usadas, "Jurados y códigos", C.noche);
      const jc = [{ h: "Nombre", v: (j) => j.nombre, w: 30, negrita: true }, { h: "Código", v: (j) => j.codigo || "", w: 14, al: "center" },
        { h: "Concursos", v: (j) => j.concursos.map((c) => nom(c)).join(", "), w: 40, wrap: true }, { h: "Calificaciones", v: (j) => data.calificaciones.filter((x) => x.jurado_id === j.id).length, w: 13, barra: C.violeta },
        { h: "Descripción", v: (j) => j.descripcion || "", w: 60, wrap: true }];
      anchos(w3, jc); banner(wb, w3, logo, "⚖️ Jurados", `⚠️ Contiene códigos de acceso: información privada · ${sub}`, jc.length);
      tabla(w3, 5, jc, [...js].sort((a, b) => a.nombre.localeCompare(b.nombre)), { filtro: true });
    }
    const ts = data.talleristas || [];
    if (ts.length) {
      const w4 = hojaNueva(wb, usadas, "Talleristas y códigos", C.noche);
      const tc = [{ h: "Nombre", v: (t) => t.nombre, w: 30, negrita: true }, { h: "Código", v: (t) => t.codigo || "", w: 14, al: "center" },
        { h: "Talleres", v: (t) => t.talleres.map((id) => `Taller ${tallerPorId(id)?.num || id}`).join(", "), w: 22 }, { h: "Descripción", v: (t) => t.descripcion || "", w: 60, wrap: true }];
      anchos(w4, tc); banner(wb, w4, logo, "🛠️ Talleristas", `⚠️ Contiene códigos de acceso: información privada · ${sub}`, tc.length);
      tabla(w4, 5, tc, [...ts].sort((a, b) => a.nombre.localeCompare(b.nombre)), { filtro: true });
    }
  }

  // ---------- Descargar ----------
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url; a.download = `VI-CONCEPMI-2026-resultados-${ahora.toISOString().slice(0, 10)}-${String(ahora.getHours()).padStart(2, "0")}${String(ahora.getMinutes()).padStart(2, "0")}.xlsx`;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
}
