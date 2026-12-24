import { strToU8, zipSync } from 'fflate';
import { AVISO, type Documento, fechaLarga, tasaCorta } from './documento.js';

const escapar = (t: string) =>
  t
    // Caracteres que un XML no admite.
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Índices de `cellXfs`, en el mismo orden que ESTILOS. */
const E = {
  normal: 0, titulo: 1, tenue: 2, cabecera: 3, seccion: 4, seccionImporte: 5, sub: 6, subImporte: 7,
  texto: 8, centro: 9, metrado: 10, importe: 11, rotulo: 12, tasa: 13, total: 14, totalImporte: 15, parrafo: 16,
  cabeceraNumero: 17,
} as const;
const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.000"/><numFmt numFmtId="165" formatCode="0.00&quot; %&quot;"/></numFmts>
<fonts count="5"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="14"/><color rgb="FF125E62"/><name val="Arial"/></font><font><sz val="10"/><color rgb="FF5B6B73"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF125E62"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE3EEEE"/></patternFill></fill></fills>
<borders count="2"><border/><border><bottom style="thin"><color rgb="FFCFD8DC"/></bottom></border></borders>
<cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="18">
<xf fontId="0"/>
<xf fontId="1" applyFont="1"/>
<xf fontId="2" applyFont="1"/>
<xf fontId="3" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left"/></xf>
<xf fontId="4" fillId="3" applyFont="1" applyFill="1"/>
<xf numFmtId="4" fontId="4" fillId="3" applyFont="1" applyFill="1" applyNumberFormat="1"/>
<xf fontId="4" applyFont="1"/>
<xf numFmtId="4" fontId="4" applyFont="1" applyNumberFormat="1"/>
<xf fontId="0" borderId="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf fontId="0" borderId="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="164" fontId="0" borderId="1" applyBorder="1" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="4" fontId="0" borderId="1" applyBorder="1" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf fontId="0"/>
<xf numFmtId="165" fontId="0" applyNumberFormat="1"/>
<xf fontId="3" fillId="2" applyFont="1" applyFill="1"/>
<xf numFmtId="4" fontId="3" fillId="2" applyFont="1" applyFill="1" applyNumberFormat="1"/>
<xf fontId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf fontId="3" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="right"/></xf>
</cellXfs></styleSheet>`;

type Celda = { t: string } | { n: string } | { f: string; n: string };
const COLUMNAS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
type Columna = (typeof COLUMNAS)[number];

/** Hoja con fórmulas: al cambiar un metrado o un precio, Excel recalcula el total. */
export function crearExcel(d: Documento): Buffer {
  const filas: string[] = [];
  const uniones: string[] = [];
  let n = 0;
  const fila = (celdas: Partial<Record<Columna, [Celda | null, number]>>, alto?: number) => {
    n++;
    const xml = COLUMNAS.flatMap((c) => {
      const celda = celdas[c];
      if (!celda) return [];
      const [v, s] = celda;
      const r = `r="${c}${n}" s="${s}"`;
      if (!v) return [`<c ${r}/>`];
      // Siempre como texto: un nombre que empieza con «=» no se ejecuta.
      if ('t' in v) return [`<c ${r} t="inlineStr"><is><t xml:space="preserve">${escapar(v.t)}</t></is></c>`];
      return [`<c ${r}>${'f' in v ? `<f>${v.f}</f>` : ''}<v>${v.n}</v></c>`];
    });
    filas.push(`<row r="${n}"${alto ? ` ht="${alto}" customHeight="1"` : ''}>${xml.join('')}</row>`);
    return n;
  };
  const linea = (nombre: string, valor: string | null) => {
    if (valor) fila({ A: [{ t: nombre }, E.tenue], B: [{ t: valor }, E.normal] });
  };
  const parrafo = (t: string) => {
    const renglones = t.split(/\r?\n/).reduce((s, l) => s + Math.max(1, Math.ceil(l.length / 105)), 0);
    fila({ A: [{ t }, E.parrafo] }, Math.min(400, renglones * 13.5));
    uniones.push(`A${n}:F${n}`);
  };

  const { empresa: e, cliente: c, proyecto: p } = d;
  const aviso = AVISO[d.estado];
  fila({ A: [{ t: e.razonSocial }, E.titulo] });
  linea('RUC', e.ruc);
  fila({});
  fila({ A: [{ t: `Cotización ${d.numero}${aviso ? `. ${aviso}, SIN VALOR COMERCIAL` : ''}` }, E.titulo] });
  linea('Fecha', fechaLarga(d.fecha));
  linea('Validez', `${d.validezDias} ${d.validezDias === 1 ? 'día' : 'días'}`);
  linea('Cliente', c.nombre);
  linea(c.tipoDocumento ?? 'Documento', c.documento);
  linea('Proyecto', p.nombre);
  linea('Detalle', d.titulo);
  linea('Ubicación', p.ubicacion);
  linea('Tipo', p.tipoObra);
  linea('Áreas', d.areas.map((a, i) => `Piso ${i + 1}: ${a} m²`).join(', '));
  fila({});
  const cabecera = fila({
    A: [{ t: 'Ítem' }, E.cabecera],
    B: [{ t: 'Descripción' }, E.cabecera],
    C: [{ t: 'Und.' }, E.cabecera],
    D: [{ t: 'Metrado' }, E.cabeceraNumero],
    E: [{ t: `P. unit. ${d.simbolo}` }, E.cabeceraNumero],
    F: [{ t: `Parcial ${d.simbolo}` }, E.cabeceraNumero],
  });

  // Cada especialidad suma sus partidas y sus subespecialidades, sin contar dos veces.
  const primera = n + 1;
  const principales: string[] = [];
  d.filas.forEach((f, i) => {
    if (f.tipo === 'partida') {
      const r = n + 1;
      fila({
        A: [{ t: f.item }, E.texto],
        B: [{ t: f.nombre }, E.texto],
        C: [{ t: f.unidad }, E.centro],
        D: [{ n: f.metrado }, E.metrado],
        E: [{ n: f.precio }, E.importe],
        F: [{ f: `ROUND(D${r}*E${r},2)`, n: f.parcial }, E.importe],
      });
      return;
    }
    const resto = d.filas.slice(i + 1);
    const hasta = resto.findIndex((x) => x.tipo === 'seccion' && x.nivel <= f.nivel);
    const dentro = hasta < 0 ? resto : resto.slice(0, hasta);
    const hijas = dentro.flatMap((x, k) => (x.tipo === 'seccion' ? [`F${primera + i + 1 + k}`] : []));
    const propias = dentro.findIndex((x) => x.tipo === 'seccion');
    const cuantas = propias < 0 ? dentro.length : propias;
    const rango = cuantas ? `SUM(F${primera + i + 1}:F${primera + i + cuantas})` : '';
    if (f.nivel === 1) principales.push(`F${primera + i}`);
    const [t, v] = f.nivel === 1 ? [E.seccion, E.seccionImporte] : [E.sub, E.subImporte];
    fila({
      A: [{ t: f.item }, t],
      B: [{ t: f.nombre }, t],
      C: [null, t],
      D: [null, t],
      E: [null, t],
      F: [{ f: [rango, ...hijas].filter(Boolean).join('+'), n: f.total }, v],
    });
  });
  fila({});
  const total = (nombre: string, tasa: string | null, f: string, valor: string) =>
    fila({
      B: [{ t: nombre }, E.rotulo],
      ...(tasa === null ? {} : { E: [{ n: tasaCorta(tasa) }, E.tasa] as [Celda, number] }),
      F: [{ f, n: valor }, E.importe],
    });
  const directo = total('Costo directo', null, principales.join('+') || '0', d.costoDirecto);
  for (const a of d.adicionales) total(a.nombre, a.tasa, `ROUND(F${directo}*E${n + 1}/100,2)`, a.importe);
  let base = d.adicionales.length ? total('Subtotal', null, `SUM(F${directo}:F${n})`, d.subtotal) : directo;
  if (d.descuento) {
    const { modo, valor, importe } = d.descuento;
    const sub = base;
    const des =
      modo === 'PORCENTAJE'
        ? total('Descuento', valor, `-ROUND(F${sub}*E${n + 1}/100,2)`, `-${importe}`)
        : fila({ B: [{ t: 'Descuento' }, E.rotulo], F: [{ n: `-${importe}` }, E.importe] });
    base = total('Base imponible', null, `F${sub}+F${des}`, d.baseImponible);
  }
  const igv = total('IGV', d.igv.tasa, `ROUND(F${base}*E${n + 1}/100,2)`, d.igv.importe);
  fila({
    B: [{ t: `TOTAL ${d.simbolo}` }, E.total],
    C: [null, E.total],
    D: [null, E.total],
    E: [null, E.total],
    F: [{ f: `F${base}+F${igv}`, n: d.total }, E.totalImporte],
  });
  if (d.condiciones) {
    fila({});
    fila({ A: [{ t: 'Condiciones' }, E.sub] });
    parrafo(d.condiciones);
  }

  const hoja = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="${cabecera}" topLeftCell="A${cabecera + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="11" customWidth="1"/><col min="2" max="2" width="58" customWidth="1"/><col min="3" max="3" width="8" customWidth="1"/><col min="4" max="5" width="14" customWidth="1"/><col min="6" max="6" width="17" customWidth="1"/></cols><sheetData>${filas.join('')}</sheetData>${uniones.length ? `<mergeCells count="${uniones.length}">${uniones.map((u) => `<mergeCell ref="${u}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="0.5" right="0.5" top="0.5" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" fitToHeight="0"/><headerFooter><oddFooter>&amp;L${d.numero}&amp;RPágina &amp;P de &amp;N</oddFooter></headerFooter></worksheet>`;
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const M = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const P = 'http://schemas.openxmlformats.org/package/2006';
  const archivos = {
    '[Content_Types].xml': `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${M}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${M}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${M}.styles+xml"/></Types>`,
    '_rels/.rels': `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${X}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${R}"><sheets><sheet name="Presupuesto" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">Presupuesto!$${cabecera}:$${cabecera}</definedName></definedNames></workbook>`,
    'xl/_rels/workbook.xml.rels': `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': ESTILOS,
    'xl/worksheets/sheet1.xml': hoja,
  };
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(archivos).map(([k, v]) => [k, strToU8(v)]))));
}
