import PizZip = require('pizzip');

// Inserta el contenido de una caratula (.docx ya rellenada) al inicio de un documento generado.
// El documento base conserva su formato (estilos, margenes, numeracion, indice).
// Limitacion: se copian textos, tablas e imagenes; se ignoran bordes de pagina y encabezados de la caratula.

function mapaRels(xml: string) {
  const out: Record<string, { target: string; external: boolean; type: string }> = {};
  for (const m of xml.matchAll(/<Relationship\b[^>]*>/g)) {
    const t = m[0];
    const id = /\bId="([^"]+)"/.exec(t)?.[1];
    const target = /\bTarget="([^"]+)"/.exec(t)?.[1];
    const type = /\bType="([^"]+)"/.exec(t)?.[1] || '';
    if (id && target) out[id] = { target, external: /TargetMode="External"/.test(t), type };
  }
  return out;
}

function cuerpoSinSeccion(xml: string): string {
  const a = xml.indexOf('<w:body>');
  const b = xml.lastIndexOf('</w:body>');
  if (a === -1 || b === -1) throw new Error('document.xml invalido');
  let inner = xml.slice(a + '<w:body>'.length, b);
  inner = inner.replace(/<w:sectPr[\s\S]*?<\/w:sectPr>\s*$/, '').replace(/<w:sectPr[^>]*\/>\s*$/, '');
  return inner;
}

export function insertarPortada(cuerpo: Buffer, portada: Buffer): Buffer {
  const zb = new PizZip(cuerpo);
  const zp = new PizZip(portada);

  let docB = zb.file('word/document.xml')!.asText();
  const docP = zp.file('word/document.xml')!.asText();
  let inner = cuerpoSinSeccion(docP);

  // 1) Declarar los espacios de nombres de la caratula que falten en el documento base
  const rootP = /<w:document\b[^>]*>/.exec(docP)?.[0] || '';
  const rootB = /<w:document\b[^>]*>/.exec(docB)?.[0] || '';
  let nuevoRoot = rootB;
  for (const m of rootP.matchAll(/xmlns:(\w+)="([^"]+)"/g)) {
    if (!rootB.includes(`xmlns:${m[1]}=`)) nuevoRoot = nuevoRoot.replace(/>$/, ` xmlns:${m[1]}="${m[2]}">`);
  }
  if (nuevoRoot !== rootB) docB = docB.replace(rootB, nuevoRoot);

  // 2) Copiar imagenes y enlaces de la caratula y reasignar sus identificadores
  let relsB = zb.file('word/_rels/document.xml.rels')!.asText();
  let ct = zb.file('[Content_Types].xml')!.asText();
  const relsP = zp.file('word/_rels/document.xml.rels') ? mapaRels(zp.file('word/_rels/document.xml.rels')!.asText()) : {};
  const nuevos: Record<string, string> = {};
  let n = 0;
  inner = inner.replace(/r:(embed|id|link)="([^"]+)"/g, (m, attr, id) => {
    if (nuevos[id]) return `r:${attr}="${nuevos[id]}"`;
    const rel = relsP[id];
    if (!rel) return m;
    const nid = `rIdPortada${++n}`;
    if (rel.external) {
      relsB = relsB.replace('</Relationships>', `<Relationship Id="${nid}" Type="${rel.type}" Target="${rel.target}" TargetMode="External"/></Relationships>`);
    } else {
      const origen = 'word/' + rel.target.replace(/^\//, '').replace(/^word\//, '');
      const f = zp.file(origen);
      if (!f) return m;
      const ext = (origen.split('.').pop() || 'png').toLowerCase();
      const destino = `media/portada_${n}.${ext}`;
      zb.file('word/' + destino, f.asNodeBuffer());
      if (!new RegExp(`Extension="${ext}"`, 'i').test(ct)) {
        const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'svg' ? 'image/svg+xml' : `image/${ext}`;
        ct = ct.replace('<Override', `<Default ContentType="${mime}" Extension="${ext}"/><Override`);
      }
      relsB = relsB.replace('</Relationships>', `<Relationship Id="${nid}" Type="${rel.type}" Target="${destino}"/></Relationships>`);
    }
    nuevos[id] = nid;
    return `r:${attr}="${nid}"`;
  });
  zb.file('word/_rels/document.xml.rels', relsB);
  zb.file('[Content_Types].xml', ct);

  // 3) Copiar los estilos de la caratula que el documento base no tenga
  const stP = zp.file('word/styles.xml')?.asText() || '';
  let stB = zb.file('word/styles.xml')!.asText();
  const usados = new Set<string>();
  for (const m of inner.matchAll(/<w:(?:pStyle|rStyle|tblStyle) w:val="([^"]+)"/g)) usados.add(m[1]);
  let extra = '';
  for (const m of stP.matchAll(/<w:style\b[^>]*w:styleId="([^"]+)"[\s\S]*?<\/w:style>/g)) {
    if (usados.has(m[1]) && !stB.includes(`w:styleId="${m[1]}"`)) extra += m[0];
  }
  if (extra) {
    stB = stB.replace('</w:styles>', extra + '</w:styles>');
    zb.file('word/styles.xml', stB);
  }

  // 4) Insertar la caratula + salto de pagina al inicio del cuerpo
  const salto = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
  docB = docB.replace('<w:body>', '<w:body>' + inner + salto);

  // 5) La primera pagina (caratula) va sin numero de pagina
  const i = docB.lastIndexOf('<w:sectPr');
  if (i !== -1 && !docB.slice(i).includes('<w:titlePg')) {
    const resto = docB.slice(i);
    const conTitle = resto.includes('<w:docGrid') ? resto.replace('<w:docGrid', '<w:titlePg/><w:docGrid') : resto.replace('</w:sectPr>', '<w:titlePg/></w:sectPr>');
    docB = docB.slice(0, i) + conTitle;
  }
  zb.file('word/document.xml', docB);
  return zb.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}
