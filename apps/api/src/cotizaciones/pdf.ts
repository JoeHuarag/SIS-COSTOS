import PDFDocument from 'pdfkit';
import { AVISO, conMiles, type Documento, fechaLarga, tasaCorta } from './documento.js';

const IZQ = 42;
const DER = 553;
const PIE = 782;
const TINTA = '#16262e';
const TENUE = '#5b6b73';
const ACENTO = '#125e62';
const LINEA = '#cfd8dc';
const COL = { item: IZQ, nombre: 86, unidad: 330, metrado: 366, precio: 424, parcial: 484 } as const;

/** Las letras estándar del PDF solo tienen el alfabeto occidental: lo demás se omite. */
const limpio = (t: string) =>
  t
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/[^\n\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/gu, '');

/** Resumido: solo las partidas principales con su total. Detallado: también metrados y precios unitarios. */
export function crearPdf(d: Documento, detallado = false): Promise<Buffer> {
  const filas = d.filas.filter((f) => detallado || (f.tipo === 'seccion' && f.nivel === 1));
  const pdf = new PDFDocument({
    size: 'A4',
    margins: { top: 42, bottom: 0, left: IZQ, right: 595 - DER },
    bufferPages: true,
    lang: 'es-PE',
    info: { Title: limpio(`Cotización ${d.numero}`), Author: limpio(d.empresa.razonSocial), CreationDate: d.fecha },
  });
  const partes: Buffer[] = [];
  const listo = new Promise<Buffer>((bien, mal) => {
    pdf.on('data', (p: Buffer) => partes.push(p));
    pdf.on('end', () => bien(Buffer.concat(partes)));
    pdf.on('error', mal);
  });

  const letra = (negrita: boolean, tamano: number, color = TINTA) =>
    pdf.font(negrita ? 'Helvetica-Bold' : 'Helvetica').fontSize(tamano).fillColor(color);
  const alto = (t: string, width: number) => pdf.heightOfString(limpio(t), { width });
  const poner = (t: string, x: number, y: number, width: number, align: 'left' | 'right' | 'center' = 'left') =>
    pdf.text(limpio(t), x, y, { width, align });
  const raya = (y: number, color = LINEA, grosor = 0.6) =>
    pdf.moveTo(IZQ, y).lineTo(DER, y).lineWidth(grosor).strokeColor(color).stroke();
  let y = 42;

  // Encabezado
  const { empresa: e, cliente: c, proyecto: p } = d;
  letra(true, 14, ACENTO);
  const altoNombre = alto(e.razonSocial, 300);
  poner(e.razonSocial, IZQ, y, 300);
  letra(false, 8.5, TENUE);
  const datos = [e.ruc && `RUC ${e.ruc}`, e.direccion, [e.telefono, e.correo].filter(Boolean).join('  |  ')]
    .filter(Boolean)
    .join('\n');
  poner(datos, IZQ, y + altoNombre + 2, 300);
  const finEmpresa = y + altoNombre + 2 + (datos ? alto(datos, 300) : 0);
  letra(true, 14);
  poner('COTIZACIÓN', 353, y, 200, 'right');
  letra(true, 10);
  poner(d.numero, 353, y + 18, 200, 'right');
  letra(false, 8.5, TENUE);
  poner(`${fechaLarga(d.fecha)}\nVálida por ${d.validezDias} ${d.validezDias === 1 ? 'día' : 'días'}`, 353, y + 32, 200, 'right');
  y = Math.max(finEmpresa, y + 54) + 10;
  raya(y, ACENTO, 1.2);
  y += 10;

  // Cliente y obra
  const ficha = (filas: [string, string | null | false][], x: number, desde: number) => {
    let fila = desde;
    for (const [nombre, valor] of filas) {
      if (!valor) continue;
      letra(false, 8.5, TENUE);
      poner(nombre, x, fila, 58);
      letra(false, 8.5);
      poner(valor, x + 58, fila, 190);
      fila += alto(valor, 190) + 3;
    }
    return fila;
  };
  const areas = d.areas.map((a) => conMiles(Number(a).toFixed(2)));
  const iguales = new Set(areas).size === 1;
  const detalleAreas = iguales
    ? `${d.areas.length} de ${areas[0]} m²`
    : areas.length <= 12
      ? areas.map((a, i) => `Piso ${i + 1}: ${a} m²`).join(', ')
      : String(areas.length);
  y =
    Math.max(
      ficha(
        [
          ['Cliente', c.nombre],
          [c.tipoDocumento ?? '', c.documento],
          ['Atención', c.contacto],
          ['Dirección', c.direccion],
        ],
        IZQ,
        y,
      ),
      ficha(
        [
          ['Proyecto', p.nombre],
          ['Detalle', d.titulo],
          ['Ubicación', p.ubicacion],
          ['Tipo', p.tipoObra],
          ...(areas.length
            ? ([
                ['Pisos', detalleAreas],
                ['Área total', `${conMiles(d.areaTotal)} m²`],
              ] as [string, string][])
            : []),
        ],
        304,
        y,
      ),
    ) + 8;

  // Presupuesto
  const cabecera = () => {
    pdf.rect(IZQ, y, DER - IZQ, 18).fill(ACENTO);
    letra(true, 8, '#ffffff');
    poner('Ítem', COL.item + 4, y + 5, 40);
    poner('Descripción', COL.nombre, y + 5, 230);
    if (detallado) {
      poner('Und.', COL.unidad, y + 5, 34, 'center');
      poner('Metrado', COL.metrado, y + 5, 54, 'right');
      poner(`P. unit. ${d.simbolo}`, COL.precio, y + 5, 56, 'right');
    }
    poner(`Parcial ${d.simbolo}`, COL.parcial, y + 5, 65, 'right');
    y += 18;
  };
  const caben = (h: number, conCabecera: boolean) => {
    if (y + h <= PIE - 14) return;
    pdf.addPage();
    y = 42;
    if (conCabecera) cabecera();
  };
  cabecera();
  filas.forEach((f, i) => {
    if (!detallado && f.tipo === 'seccion') {
      letra(false, 9.5);
      const h = alto(f.nombre, 390) + 11;
      caben(h, true);
      letra(false, 9.5);
      poner(f.item, COL.item + 4, y + 6, 40);
      poner(f.nombre, COL.nombre, y + 6, 390);
      poner(conMiles(f.total), COL.parcial - 10, y + 6, 75, 'right');
      y += h;
      raya(y);
      return;
    }
    if (f.tipo === 'seccion') {
      letra(true, f.nivel === 1 ? 8.5 : 8);
      const h = alto(f.nombre, 390) + 7;
      // El título no queda solo al final de la hoja.
      const siguiente = filas[i + 1];
      caben(h + (siguiente?.tipo === 'seccion' ? 48 : 30), true);
      if (f.nivel === 1) pdf.rect(IZQ, y, DER - IZQ, h).fill('#e3eeee');
      letra(true, f.nivel === 1 ? 8.5 : 8);
      poner(f.item, COL.item + 4, y + 4, 40);
      poner(f.nombre, COL.nombre, y + 4, 390);
      poner(conMiles(f.total), COL.parcial, y + 4, 65, 'right');
      y += h;
      return;
    }
    letra(false, 8);
    const h = alto(f.nombre, 238) + 6;
    caben(h, true);
    letra(false, 8);
    poner(f.item, COL.item + 4, y + 3, 40);
    poner(f.nombre, COL.nombre, y + 3, 238);
    poner(f.unidad, COL.unidad, y + 3, 34, 'center');
    poner(conMiles(f.metrado), COL.metrado, y + 3, 54, 'right');
    poner(conMiles(f.precio), COL.precio, y + 3, 56, 'right');
    poner(conMiles(f.parcial), COL.parcial, y + 3, 65, 'right');
    y += h;
    raya(y);
  });

  // Totales
  const totales: [string, string, boolean?][] = [
    ['Costo directo', d.costoDirecto],
    ...d.adicionales.map((a): [string, string] => [`${a.nombre} (${tasaCorta(a.tasa)} %)`, a.importe]),
    ...(d.adicionales.length ? [['Subtotal', d.subtotal] as [string, string]] : []),
    ...(d.descuento
      ? ([
          [`Descuento${d.descuento.modo === 'PORCENTAJE' ? ` (${tasaCorta(d.descuento.valor)} %)` : ''}`, `-${d.descuento.importe}`],
          ['Base imponible', d.baseImponible],
        ] as [string, string][])
      : []),
    [`IGV (${tasaCorta(d.igv.tasa)} %)`, d.igv.importe],
  ];
  caben(totales.length * 14 + 62, false);
  y += 10;
  for (const [nombre, valor] of totales) {
    letra(false, 9);
    poner(nombre, 340, y, 130);
    poner(conMiles(valor), 470, y, 79, 'right');
    y += 14;
  }
  pdf.rect(334, y, DER - 334, 21).fill(ACENTO);
  letra(true, 11, '#ffffff');
  poner(`TOTAL ${d.simbolo}`, 340, y + 5.5, 110);
  poner(conMiles(d.total), 440, y + 5.5, 109, 'right');
  y += 29;
  letra(false, 8.5);
  poner(`Son: ${d.letras}`, IZQ, y, DER - IZQ);
  y += alto(`Son: ${d.letras}`, DER - IZQ) + 12;

  if (d.condiciones) {
    caben(40, false);
    letra(true, 9.5);
    poner('Condiciones', IZQ, y, 300);
    y += 15;
    for (const linea of d.condiciones.split(/\r?\n/)) {
      letra(false, 8.5);
      const h = linea.trim() ? alto(linea, DER - IZQ) : 6;
      caben(h, false);
      letra(false, 8.5);
      if (linea.trim()) poner(linea, IZQ, y, DER - IZQ);
      y += h + 2;
    }
  }
  if (d.estado === 'APROBADA') {
    const { count: hojas } = pdf.bufferedPageRange();
    caben(82, false);
    // En una hoja aparte, las firmas dicen qué se está firmando.
    if (pdf.bufferedPageRange().count > hojas) {
      letra(true, 9.5);
      poner(`Cotización ${d.numero}, ${p.nombre}. Total ${d.simbolo} ${conMiles(d.total)}`, IZQ, y, DER - IZQ);
      y += 20;
    }
    y += 52;
    pdf.moveTo(IZQ, y).lineTo(IZQ + 200, y).lineWidth(0.6).strokeColor(TENUE).stroke();
    letra(false, 8.5);
    poner(e.representanteLegal ?? d.aprobadoPor ?? '', IZQ, y + 5, 200, 'center');
    letra(false, 8, TENUE);
    poner(e.razonSocial, IZQ, y + 17, 200, 'center');
    pdf.moveTo(DER - 200, y).lineTo(DER, y).lineWidth(0.6).strokeColor(TENUE).stroke();
    letra(false, 8.5);
    poner('Conformidad del cliente', DER - 200, y + 5, 200, 'center');
  }

  // Pie y marca de cada hoja
  const { count } = pdf.bufferedPageRange();
  const aviso = AVISO[d.estado];
  for (let i = 0; i < count; i++) {
    pdf.switchToPage(i);
    if (aviso) {
      pdf.save().rotate(-52, { origin: [297, 421] }).fillOpacity(0.1);
      pdf.font('Helvetica-Bold').fontSize(92).fillColor('#b3261e');
      pdf.text(aviso, 0, 380, { width: 595, align: 'center', lineBreak: false });
      pdf.restore().fillOpacity(1);
    }
    raya(PIE);
    letra(false, 7.5, TENUE);
    poner(`${d.numero}${aviso ? ', sin valor comercial' : ''}`, IZQ, PIE + 7, 300);
    poner(`Página ${i + 1} de ${count}`, DER - 150, PIE + 7, 150, 'right');
  }
  pdf.end();
  return listo;
}
