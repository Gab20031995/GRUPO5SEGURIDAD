// =====================================================================
//  generar_docs.js — Proyecto II · genera los documentos Word del SGSI
//    docs/01_documento_base.docx      docs/02_politica_cambios.docx
//    docs/05_informe_auditoria.docx   informe/Informe_Tecnico_Proyecto_II.docx
//  Uso:  node docs/fuente/generar_docs.js   (requiere: npm i docx)
//  Los campos [COMPLETAR: ...] (resaltados en amarillo) los llena el equipo
//  con los datos reales de su ejecución (números de ticket, horas, capturas).
// =====================================================================
const fs = require('fs');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType,
  AlignmentType, HeadingLevel, ShadingType, BorderStyle, LevelFormat, PageBreak,
  Header, Footer, PageNumber, TableOfContents, ImageRun,
} = require('docx');

const RAIZ = path.resolve(__dirname, '..', '..');
const FONT = 'Arial';
const AZUL = '1F3864';
const W = 9360; // ancho útil carta con márgenes de 1"

// ---------------------------------------------------------------- helpers
// Texto con marcas: **negrita**, [COMPLETAR: ...] resaltado
function runs(txt, base = {}) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|\[COMPLETAR:[^\]]*\])/g;
  let last = 0, m;
  while ((m = re.exec(txt))) {
    if (m.index > last) out.push(new TextRun({ text: txt.slice(last, m.index), ...base }));
    const t = m[0];
    if (t.startsWith('**')) out.push(new TextRun({ text: t.slice(2, -2), bold: true, ...base }));
    else out.push(new TextRun({ text: t, highlight: 'yellow', bold: true, ...base }));
    last = m.index + t.length;
  }
  if (last < txt.length) out.push(new TextRun({ text: txt.slice(last), ...base }));
  return out;
}
const P = (t, o = {}) => new Paragraph({ children: runs(t, o.run || {}), spacing: { after: 120 }, alignment: o.align, ...o.p });
const H1 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(t)] });
const H2 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(t)] });
const H3 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun(t)] });
const LI = (t, lvl = 0) => new Paragraph({ numbering: { reference: 'vinetas', level: lvl }, children: runs(t), spacing: { after: 60 } });
const NUM = (t, ref = 'pasos') => new Paragraph({ numbering: { reference: ref, level: 0 }, children: runs(t), spacing: { after: 60 } });
const BR = () => new Paragraph({ children: [new PageBreak()] });
const CAPTURA = (t) => new Paragraph({
  children: runs(`[COMPLETAR: Captura — ${t}]`),
  border: { top: { style: BorderStyle.DASHED, size: 6, color: '7F7F7F', space: 8 }, bottom: { style: BorderStyle.DASHED, size: 6, color: '7F7F7F', space: 8 },
            left: { style: BorderStyle.DASHED, size: 6, color: '7F7F7F', space: 8 }, right: { style: BorderStyle.DASHED, size: 6, color: '7F7F7F', space: 8 } },
  alignment: AlignmentType.CENTER, spacing: { before: 120, after: 200 },
});
// Captura ya tomada: imagen de evidencias_p2/ + pie numerado. Uso: ...FIG('archivo.png', 'texto')
let nFig = 0;
const FIG = (archivo, pie) => {
  const data = fs.readFileSync(path.join(RAIZ, 'evidencias_p2', archivo));
  const w = data.readUInt32BE(16), h = data.readUInt32BE(20); // encabezado PNG
  const ancho = 620;
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 160, after: 60 },
      children: [new ImageRun({ type: 'png', data, transformation: { width: ancho, height: Math.round(ancho * h / w) },
        altText: { name: archivo, title: pie, description: pie } })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 },
      children: [new TextRun({ text: `Figura ${++nFig}. ${pie}`, italics: true, size: 18, color: '595959' })] }),
  ];
};
const CODE = (t) => t.split('\n').map((l) => new Paragraph({
  children: [new TextRun({ text: l || ' ', font: 'Consolas', size: 17 })],
  shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F2F2F2' }, spacing: { after: 0 },
}));

const borde = { style: BorderStyle.SINGLE, size: 4, color: 'BFBFBF' };
const bordes = { top: borde, bottom: borde, left: borde, right: borde };
function tabla(encabezados, filas, anchos) {
  const total = anchos.reduce((a, b) => a + b, 0);
  const celda = (t, enc, w) => new TableCell({
    borders: bordes, width: { size: w, type: WidthType.DXA },
    shading: enc ? { type: ShadingType.CLEAR, color: 'auto', fill: AZUL } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: String(t).split('\n').map((l) => new Paragraph({ children: runs(l, enc ? { bold: true, color: 'FFFFFF', size: 18 } : { size: 18 }), spacing: { after: 40 } })),
  });
  return new Table({
    width: { size: total, type: WidthType.DXA }, columnWidths: anchos,
    rows: [
      new TableRow({ tableHeader: true, children: encabezados.map((e, i) => celda(e, true, anchos[i])) }),
      ...filas.map((f) => new TableRow({ children: f.map((c, i) => celda(c, false, anchos[i])) })),
    ],
  });
}
const ESP = () => new Paragraph({ children: [], spacing: { after: 120 } });

function documento(titulo, codigo, children, opciones = {}) {
  return new Document({
    creator: 'Grupo 5 · NutriAnimales S.A.', title: titulo,
    styles: {
      default: { document: { run: { font: FONT, size: 22 } } },
      paragraphStyles: [
        { id: 'Title', name: 'Title', basedOn: 'Normal', run: { font: FONT, size: 40, bold: true, color: AZUL }, paragraph: { spacing: { before: 0, after: 200 }, keepNext: true } },
        { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 30, bold: true, color: AZUL }, paragraph: { spacing: { before: 320, after: 140 }, keepNext: true, outlineLevel: 0 } },
        { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 25, bold: true, color: AZUL }, paragraph: { spacing: { before: 240, after: 100 }, keepNext: true, outlineLevel: 1 } },
        { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 22, bold: true, color: '404040' }, paragraph: { spacing: { before: 180, after: 80 }, keepNext: true, outlineLevel: 2 } },
      ],
    },
    numbering: { config: [
      { reference: 'vinetas', levels: [
        { level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 270 } } } },
        { level: 1, format: LevelFormat.BULLET, text: '◦', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 1080, hanging: 270 } } } }] },
      ...['pasos', 'pasos2', 'pasos3', 'pasos4'].map((r) => ({ reference: r, levels: [
        { level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 360 } } } }] })),
    ] },
    features: { updateFields: !!opciones.toc },
    sections: [{
      properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } } },
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `NutriAnimales S.A. · ${codigo}`, size: 16, color: '7F7F7F' })] })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [
        new TextRun({ text: 'Uso interno · Grupo 5 · BCD 9220 · Página ', size: 16, color: '7F7F7F' }),
        new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '7F7F7F' })] })] }) },
      children,
    }],
  });
}
function control(codigo, version, extra = []) {
  return tabla(['Campo', 'Valor'], [
    ['Código', codigo], ['Versión', version], ['Fecha', '7 de diciembre de 2026'],
    ['Elaborado por', 'Grupo 5: Malena Velasquez Villagra, Guadalupe Casco Garcia, Gabriel Corrales Mora, Fabian Montero Fallas y Guillermo Jiménez Varela'],
    ['Aprobado por', 'Gerencia General de NutriAnimales S.A. [COMPLETAR: nombre y fecha de aprobación]'],
    ['Clasificación', 'Uso interno'], ...extra,
  ], [2400, 6960]);
}

async function guardar(doc, rel) {
  const f = path.join(RAIZ, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, await Packer.toBuffer(doc));
  console.log('escrito', rel);
}

// =====================================================================
//  01 Documento base del SGSI
// =====================================================================
const RIESGOS = [
  ['R-01', 'Cambio no autorizado en sshd_config de nutrianimales-srv01', '3 × 5 = 15 Crítico', 'Mitigar: A.8.9 (C1) y A.8.32 (C2)', '8 Medio'],
  ['R-02', 'Acceso no autorizado a datos personales de clientes (Ley 8968)', '2 × 5 = 10 Alto', 'Mitigar: RBAC, TLS, auditoría (Proyecto I)', '5 Medio'],
  ['R-03', 'Incidente crítico no atendido dentro del SLA', '3 × 4 = 12 Alto', 'Mitigar: A.5.26, SLA 1 h y C3', '6 Medio'],
  ['R-04', 'CMDB incompleta o desactualizada', '3 × 3 = 9 Medio', 'Mitigar: A.5.9, CMDB en GLPI', '4 Bajo'],
  ['R-05', 'Filtración de tokens de API (GLPI, Telegram, webhook)', '2 × 4 = 8 Medio', 'Mitigar: .env fuera de git, cliente API por red', '3 Bajo'],
  ['R-06', 'Pérdida de disponibilidad del stack o de respaldos', '2 × 4 = 8 Medio', 'Mitigar: respaldos y alerta D3 (Proyecto I)', '6 Medio'],
];
const SOA = [
  ['A.5.9', 'Inventario de activos', 'Sin inventario no se puede vincular un incidente al activo afectado ni evaluar su impacto.', 'CMDB en GLPI: servidor nutrianimales-srv01, 7 contenedores (pestaña Virtualización) y appliance del stack.'],
  ['A.5.26', 'Respuesta a incidentes de seguridad', 'El cambio no autorizado es un evento de seguridad que debe atenderse con procedimiento y tiempo máximo.', 'Incidente automático con SLA crítico de 1 h (regla de GLPI), cierre automático, problema con causa raíz y alerta C3.'],
  ['A.8.9', 'Gestión de la configuración', 'sshd_config define la seguridad del acceso remoto; su configuración segura debe vigilarse.', 'Línea base SHA-256 en PostgreSQL, script/hash_sshd.sh y alerta C1.'],
  ['A.8.32', 'Gestión de cambios', 'Todo cambio a sistemas debe pasar por un procedimiento que impida cambios no autorizados.', 'Change en GLPI con aprobación de la Jefatura de TI y plan de reversión; verificación C2 automática.'],
];

const doc01 = documento('Documento base del SGSI', 'SGSI-DOC-01', [
  new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun('Documento base del Sistema de Gestión de Seguridad de la Información')] }),
  P('NutriAnimales S.A. · ISO/IEC 27001:2022, cláusulas 4, 5 y 6', { run: { color: '595959', italics: true } }),
  control('SGSI-DOC-01', '1.0'),

  H1('1. Propósito'),
  P('Este documento establece el contexto, el alcance, las partes interesadas, los requisitos legales y la política general del Sistema de Gestión de Seguridad de la Información (SGSI) de NutriAnimales S.A., y define cómo se planifica el tratamiento de los riesgos. Es la base de la Declaración de Aplicabilidad (04_SoA.xlsx), del registro de riesgos (03_registro_riesgos.xlsx) y de la política de control de cambios (02_politica_cambios.docx).'),

  H1('2. Contexto de la organización (cláusula 4.1)'),
  P('NutriAnimales S.A. es una empresa costarricense que fabrica y comercializa alimento balanceado para animales. Opera plantas de producción, controla lotes y calidad, y vende a distribuidores y clientes finales. Sus procesos dependen de una base de datos transaccional (PostgreSQL) que guarda productos, materias primas, lotes, control de calidad, ventas, gastos y **datos personales de clientes**.'),
  P('La plataforma de TI corre sobre Docker Compose en un servidor (nutrianimales-srv01): PostgreSQL, N8N para automatización y alertas por Telegram, pgAdmin, Nginx como único punto de entrada TLS, y desde este proyecto GLPI como herramienta de gestión de servicios (ITSM) y de configuración (CMDB).'),
  H3('Cuestiones internas'),
  LI('Equipo de TI pequeño: la detección y la respuesta deben automatizarse.'),
  LI('El Proyecto I ya detecta eventos (17 alertas), pero no existía un proceso formal para gestionar lo detectado.'),
  LI('Cambios de configuración hechos a mano sin registro ni aprobación.'),
  H3('Cuestiones externas'),
  LI('Obligaciones de la Ley 8968 de protección de datos personales y fiscalización de la PRODHAB.'),
  LI('Clientes y distribuidores que exigen continuidad del servicio de ventas y entregas.'),
  LI('Amenazas a servicios expuestos (fuerza bruta SSH, explotación de configuraciones débiles).'),

  H1('3. Partes interesadas (cláusula 4.2)'),
  tabla(['Parte interesada', 'Necesidades y expectativas', 'Cómo las atiende el SGSI'], [
    ['Gerencia General', 'Continuidad del negocio, cumplimiento legal, informes claros', 'Política (§6), aprobación de riesgos altos, informe de auditoría'],
    ['Clientes y distribuidores', 'Confidencialidad de sus datos personales y comerciales; servicio disponible', 'Controles de acceso, TLS, gestión de incidentes con SLA'],
    ['PRODHAB (Agencia de Protección de Datos de los Habitantes)', 'Cumplimiento de la Ley 8968 y su reglamento', 'Medidas de seguridad (art. 10), registro de incidentes y evidencia en GLPI'],
    ['Jefatura de TI', 'Control de los cambios, trazabilidad, carga operativa baja', 'Aprobación de Changes en GLPI, automatización N8N'],
    ['Equipo de TI', 'Procedimientos claros, alertas accionables', 'Alertas C1–C3 con acción sugerida, CMDB, plantillas de Change'],
    ['Auditoría interna / docente', 'Evidencia verificable del cumplimiento', 'Historial de tickets, SoA, informe de auditoría'],
    ['Proveedores (hosting, Telegram)', 'Uso adecuado de sus servicios', 'Tokens protegidos en .env, mínimo privilegio'],
  ], [2500, 3430, 3430]),

  H1('4. Alcance del SGSI (cláusula 4.3)'),
  P('**Incluye:** el servidor nutrianimales-srv01 y los contenedores del stack Docker (PostgreSQL, N8N, pgAdmin, Nginx, GLPI, base de datos de GLPI y el servicio SSH); la base de datos nutrianimales_db; los procesos de gestión de incidentes, problemas, cambios, configuración y niveles de servicio de TI; y la información de clientes, ventas y producción almacenada en esos sistemas.'),
  P('**Excluye:** estaciones de trabajo de usuarios, la red física de las plantas, sistemas de proveedores externos y la seguridad física de las instalaciones (controles A.7), que se tratarán en una fase posterior.'),
  P('**Interfaces:** acceso de administradores por HTTPS a través de Nginx (puertos 8443 y 8445); salida a Internet solo para Telegram; integración interna N8N ↔ GLPI ↔ PostgreSQL en la red Docker aislada.'),

  H1('5. Requisito legal: Ley 8968'),
  P('La **Ley N.º 8968, de Protección de la Persona frente al Tratamiento de sus Datos Personales** (7 de julio de 2011) y su reglamento (Decreto Ejecutivo N.º 37554-JP) aplican porque NutriAnimales S.A. almacena datos personales de clientes (nombre, contacto e historial de compras). La autoridad de control es la PRODHAB.'),
  tabla(['Obligación', 'Cómo la cumple NutriAnimales S.A.'], [
    ['Seguridad de los datos (art. 10): adoptar medidas técnicas y organizativas que eviten la alteración, pérdida, tratamiento o acceso no autorizado.', 'RBAC de 3 roles, TLS obligatorio, auditoría de cambios en datos (Proyecto I); control de configuración y de cambios (A.8.9, A.8.32).'],
    ['Consentimiento informado (art. 5) y calidad de la información (art. 6).', 'Formularios de venta con cláusula de consentimiento; datos limitados a lo necesario para la relación comercial.'],
    ['Derechos de acceso, rectificación y supresión del titular (art. 7).', 'Procedimiento de atención por medio de una solicitud en GLPI, con respuesta dentro del plazo legal.'],
    ['Gestión de vulneraciones de seguridad (reglamento, arts. 38 y 39).', 'Todo incidente de seguridad se registra en GLPI con SLA. Si compromete datos personales, la Gerencia informa a los titulares afectados dentro de los 5 días hábiles desde que ocurrió e inicia en ese plazo una revisión exhaustiva (art. 38). El aviso a los titulares y a la PRODHAB indica la naturaleza del incidente, los datos comprometidos, las acciones correctivas inmediatas y dónde obtener más información (art. 39).'],
  ], [4300, 5060]),
  P('Existen proyectos de ley para reformar integralmente la Ley 8968; el SGSI revisará este apartado si alguno se aprueba.', { run: { italics: true, size: 20 } }),

  H1('6. Liderazgo y política general de seguridad (cláusula 5)'),
  H2('6.1 Política general'),
  P('La Gerencia General de NutriAnimales S.A. se compromete a proteger la confidencialidad, integridad y disponibilidad de la información de la empresa y de sus clientes. Para ello:'),
  LI('Mantendrá un inventario de los activos de información (CMDB) y una configuración segura documentada y vigilada.'),
  LI('Todo cambio en los sistemas se registrará y aprobará antes de ejecutarse; los cambios no autorizados se tratarán como incidentes.'),
  LI('Los incidentes de seguridad se atenderán con niveles de servicio definidos: 1 hora para los críticos.'),
  LI('Cumplirá la Ley 8968 y demás requisitos legales y contractuales aplicables.'),
  LI('Asignará recursos, revisará esta política al menos una vez al año y promoverá la mejora continua del SGSI.'),
  H2('6.2 Roles y responsabilidades'),
  tabla(['Rol', 'Responsabilidad', 'Usuario en GLPI'], [
    ['Gerencia General', 'Aprueba la política y acepta riesgos con nivel residual ≥ 10', '—'],
    ['Jefatura de TI (aprobador de cambios)', 'Aprueba o rechaza los Changes; responsable de los riesgos técnicos', 'aprobador.ti'],
    ['Equipo de TI', 'Registra y ejecuta Changes, atiende incidentes y problemas, mantiene la CMDB', 'grupo5 / grupo Equipo TI NutriAnimales'],
    ['Servicio de automatización', 'Crea y cierra incidentes, registra problemas y envía alertas (sin acceso interactivo)', 'n8n-svc'],
    ['Auditor interno', 'Revisa evidencias y registra no conformidades', '[COMPLETAR: integrante asignado]'],
  ], [2700, 4560, 2100]),
  H2('6.3 Objetivos de seguridad medibles'),
  tabla(['Objetivo', 'Indicador', 'Meta', 'Fuente'], [
    ['Ningún cambio sin aprobación', '% de cambios de configuración con Change aprobado', '100 %', 'Alertas C2 / GLPI'],
    ['Respuesta oportuna', 'Incidentes críticos cerrados dentro de 1 hora', '≥ 95 %', 'SLA en GLPI / alertas C3'],
    ['Inventario completo', 'Contenedores del compose registrados en la CMDB', '100 %', 'CMDB vs docker-compose.yml'],
    ['Aprendizaje', 'Incidentes críticos con problema y causa raíz', '100 %', 'Problemas en GLPI'],
  ], [2600, 3300, 1200, 2260]),

  H1('7. Planificación: riesgos y oportunidades (cláusula 6)'),
  P('**Metodología:** cada riesgo se valora con probabilidad e impacto en escala de 1 a 5; el nivel es el producto (1–25). Crítico ≥ 15, Alto 10–14, Medio 5–9, Bajo 1–4. Los riesgos Crítico y Alto se tratan obligatoriamente; la Gerencia General acepta los riesgos residuales ≥ 10. El detalle está en 03_registro_riesgos.xlsx.'),
  tabla(['ID', 'Riesgo', 'Nivel inherente', 'Tratamiento', 'Residual'], RIESGOS, [700, 3460, 1500, 2500, 1200]),
  ESP(),
  P('**Controles seleccionados (6.1.3):** del tratamiento resultan cuatro controles del Anexo A, justificados en la Declaración de Aplicabilidad (04_SoA.xlsx):'),
  tabla(['Control', 'Nombre', 'Justificación', 'Implementación'], SOA, [900, 1900, 3280, 3280]),

  H1('8. Relación con las cláusulas 4, 5 y 6'),
  P('La **cláusula 4** se atiende con el contexto (§2), las partes interesadas (§3) y el alcance (§4), que delimitan qué protege el SGSI. La **cláusula 5** se cumple con la política general firmada por la Gerencia, los roles y los objetivos medibles (§6), que se reflejan como usuarios, grupo y aprobaciones en GLPI. La **cláusula 6** se cumple con la metodología y el registro de riesgos, cuyo tratamiento produce la SoA con los controles A.5.9, A.5.26, A.8.9 y A.8.32, implementados en GLPI y N8N y verificados en el estudio de caso.'),
]);

// =====================================================================
//  02 Política de control de cambios (1 página)
// =====================================================================
const doc02 = documento('Política de control de cambios', 'SGSI-POL-02', [
  new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun('Política de control de cambios')] }),
  P('NutriAnimales S.A. · ISO/IEC 27001:2022 A.8.32 y A.8.9 · ITIL 4 Habilitación de cambios · Versión 1.0 · 7 de diciembre de 2026', { run: { color: '595959', size: 18 } }),
  H2('1. Objetivo y alcance'),
  P('Evitar cambios no autorizados en los sistemas del alcance del SGSI. Aplica a todo cambio en la configuración del servidor nutrianimales-srv01, de sus contenedores, de sus archivos críticos (en especial sshd_config) y de la base de datos.', { run: { size: 20 } }),
  H2('2. Quién aprueba'),
  tabla(['Rol', 'Responsabilidad'], [
    ['Solicitante (Equipo de TI)', 'Registra el Change en GLPI, vinculado al activo, con justificación, plan de despliegue y plan de reversión.'],
    ['Aprobador (Jefatura de TI, usuario aprobador.ti)', 'Evalúa riesgo e impacto y aprueba o rechaza en la pestaña Aprobaciones. Nadie aprueba su propio Change.'],
    ['Implementador (Equipo de TI)', 'Ejecuta solo cambios aprobados, en la ventana definida, y documenta el resultado.'],
    ['Verificación automática (N8N)', 'Compara el hash de sshd_config con la línea base y consulta en GLPI si existe un Change aprobado (alertas C1 y C2).'],
  ], [3100, 6260]),
  H2('3. Cómo se registra'),
  NUM('Crear el Change en GLPI (categoría correspondiente, p. ej. Seguridad › Configuración SSH) y vincular el activo afectado.', 'pasos'),
  NUM('Completar análisis de impacto, plan de despliegue, **plan de reversión** y plan de pruebas.', 'pasos'),
  NUM('Solicitar la aprobación a aprobador.ti; el Change queda en estado "aprobado" (validación aceptada) antes de tocar el sistema.', 'pasos'),
  NUM('Ejecutar, ejecutar script/hash_sshd.sh y adjuntar la evidencia; si el cambio es permanente, el administrador de la BD actualiza la línea base con monitor.aceptar_hash_sshd() citando el número de Change.', 'pasos'),
  NUM('Marcar el Change como aplicado ("ejecutado") y cerrarlo tras la revisión.', 'pasos'),
  H2('4. Tipos de cambio'),
  P('**Normal:** requiere aprobación previa (regla general). **Estándar:** cambios repetitivos de bajo riesgo preaprobados por la Jefatura de TI y listados en GLPI. **Emergencia:** puede ejecutarse con aprobación verbal de la Jefatura de TI, pero el Change debe registrarse y aprobarse en GLPI dentro de las 24 horas siguientes.', { run: { size: 20 } }),
  H2('5. Cambios no autorizados'),
  P('Un cambio sin Change aprobado es un **incidente de seguridad**: N8N abre automáticamente un incidente crítico en GLPI (SLA de 1 hora) y envía las alertas C1 y C2. Se revierte el cambio bajo un Change aprobado y se registra un problema con su causa raíz. La reincidencia se informa a la Gerencia General.', { run: { size: 20 } }),
]);

// =====================================================================
//  05 Informe de auditoría interna
// =====================================================================
const doc05 = documento('Informe de auditoría interna', 'SGSI-AUD-05', [
  new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun('Informe de auditoría interna del SGSI')] }),
  P('NutriAnimales S.A. · ISO/IEC 27001:2022, cláusulas 9.2 y 10.2', { run: { color: '595959', italics: true } }),
  control('SGSI-AUD-05', '1.0', [['Auditor(es)', '[COMPLETAR: integrante(s) que auditan; no deben haber ejecutado el estudio de caso]'], ['Fecha de la auditoría', '7 de diciembre de 2026, 17:41 (sobre el ensayo general del estudio de caso en GCP)']]),
  H1('1. Objetivo y alcance'),
  P('Verificar que el ciclo del estudio de caso (detección, incidente, cambio, remediación y cierre de un cambio no autorizado en sshd_config) se ejecutó conforme a la política de control de cambios y a los controles A.5.9, A.5.26, A.8.9 y A.8.32 de la SoA, usando como evidencia los registros de GLPI.'),
  H1('2. Criterios y método'),
  LI('Criterios: 01_documento_base.docx, 02_politica_cambios.docx, 04_SoA.xlsx y SLA crítico de 1 hora.'),
  LI('Método: revisión del incidente, del Change, del problema y del SLA en GLPI; revisión del historial (línea de tiempo) y de las alertas en Telegram; muestreo del 100 % de los tickets del estudio de caso.'),
  H1('3. Evidencia revisada'),
  tabla(['Evidencia', 'Registro en GLPI / origen', 'Resultado'], [
    ['Activo en la CMDB con contenedores y relaciones', 'Computadora nutrianimales-srv01 (7 contenedores, appliance del stack)', 'Conforme'],
    ['Incidente creado automáticamente con hash y SLA crítico', 'Incidente #1 (creado por n8n-svc a las 17:34:51; prioridad Mayor; SLA 1 h, vence 18:34:51)', 'Conforme'],
    ['Seguimiento C2: no existía Change aprobado', 'Seguimiento "Verificación C2" en el incidente #1 (0 Changes vinculados)', 'Conforme (evidencia de NC-01)'],
    ['Change con aprobador, fecha de aprobación, plan de reversión y estado ejecutado', 'Change #1 (creado por grupo5 17:36:40; aprobado por aprobador.ti 17:36:41; estado Aplicado)', 'Conforme'],
    ['Cierre automático por N8N dentro del SLA', 'Historial del incidente (apertura 17:34:51 y cierre 17:40:54)', 'Conforme: 6,1 min de 60'],
    ['Problema vinculado con causa raíz', 'Problema #1 (creado por N8N 17:40:54, vinculado al incidente #1)', 'Conforme (ver NC-02)'],
    ['Alertas C1, C2 y C3 con hora y número de ticket', 'Telegram: C1 y C2 17:34:50, C3 17:40:45 (umbral reducido a 2 min), cierre 17:40:54; todas con ticket #1', 'Conforme'],
  ], [3600, 3360, 2400]),
  P('**Verificación solicitada por el enunciado:** el cambio aprobado y el cierre del incidente quedaron documentados en GLPI: **Sí**. Change #1 aprobado a las 17:36:41 y marcado como aplicado; incidente #1 cerrado por N8N a las 17:40:54.'),
  H1('4. No conformidades'),
  P('Cada no conformidad se registró en GLPI como **Problema** en la categoría "Auditoría interna", con su acción correctiva como tarea del problema (o Change vinculado).'),
  H2('NC-01 · Cambio de configuración ejecutado sin Change aprobado'),
  tabla(['Campo', 'Detalle'], [
    ['Requisito incumplido', 'ISO/IEC 27001 A.8.32 y política de control de cambios §3: el cambio debe aprobarse antes de ejecutarse.'],
    ['Evidencia', 'Incidente #1 creado a las 17:34:51 con alertas C1 y C2; el Change #1 se registró a las 17:36:40 y se aprobó a las 17:36:41, después del cambio en PermitRootLogin (17:34:50).'],
    ['Clasificación', 'Mayor: el control preventivo no impidió el cambio; solo funcionó el control de detección.'],
    ['Causa', 'Los administradores pueden editar sshd_config directamente; no hay un control técnico que exija un Change antes de la modificación.'],
    ['Acción correctiva', '1) Restringir la escritura de srv01/conf a la cuenta de despliegue; 2) exigir el número de Change en el mensaje de commit (gancho de git) para cambios en srv01/conf; 3) recordar la política al equipo de TI con firma de enterado.'],
    ['Responsable y fecha', '[COMPLETAR: responsable] · [COMPLETAR: fecha compromiso]'],
    ['Registro en GLPI', 'Problema #2 (categoría Auditoría interna) con la acción correctiva como tarea; vinculado al incidente #1 y al Change #1'],
    ['Verificación de eficacia', 'Repetir el estudio de caso: un cambio sin Change debe quedar bloqueado o registrado antes de aplicarse.'],
  ], [2400, 6960]),
  H2('NC-02 · Análisis de causa raíz sin validación humana'),
  tabla(['Campo', 'Detalle'], [
    ['Requisito incumplido', 'ISO/IEC 27001 A.5.26 y cláusula 10.2 (acción correctiva): las causas del incidente deben analizarse y validarse.'],
    ['Evidencia', 'El Problema #1 fue creado por N8N con una causa raíz predefinida; a la fecha de la auditoría no tenía responsable asignado ni análisis revisado por el equipo.'],
    ['Clasificación', 'Menor.'],
    ['Causa', 'La automatización registra el problema, pero el procedimiento no define quién completa y aprueba el análisis ni en qué plazo.'],
    ['Acción correctiva', '1) Asignar el problema al grupo "Equipo TI NutriAnimales" con un responsable; 2) completar causa raíz, impacto y lecciones aprendidas; 3) definir un plazo de 5 días hábiles para cerrar problemas de seguridad y agregarlo al documento base.'],
    ['Responsable y fecha', '[COMPLETAR: responsable] · [COMPLETAR: fecha compromiso]'],
    ['Registro en GLPI', 'Problema #3 (categoría Auditoría interna) con la acción correctiva como tarea; vinculado al incidente #1'],
    ['Verificación de eficacia', 'Revisar que los problemas de seguridad cerrados en el siguiente mes tengan responsable y análisis aprobado.'],
  ], [2400, 6960]),
  H1('5. Conclusión'),
  P('Los controles de detección (A.8.9), gestión de incidentes (A.5.26) e inventario (A.5.9) funcionaron según lo diseñado: el cambio se detectó, se creó el incidente con SLA crítico y se cerró automáticamente dentro de la hora del SLA (6,1 minutos). El control preventivo de gestión de cambios (A.8.32) requiere las acciones correctivas de NC-01, y el proceso de problemas, las de NC-02. Se recomienda una auditoría de seguimiento en [COMPLETAR: fecha].'),
  ESP(),
  P('Firma del auditor: ______________________        Firma de la Jefatura de TI: ______________________'),
]);

// =====================================================================
//  Informe técnico (7 secciones)
// =====================================================================
const informe = documento('Informe técnico · Proyecto II', 'Informe técnico Proyecto II', [
  // 1. Portada
  new Paragraph({ spacing: { before: 2000 }, children: [] }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'LEAD UNIVERSITY · BCD 9220 · SEGURIDAD DE SISTEMAS DIGITALES', size: 20, color: '595959' })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 400, after: 200 }, children: [new TextRun({ text: 'Proyecto de Investigación Aplicada II', size: 28, color: AZUL })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 400 }, children: [new TextRun({ text: 'Implementación de GLPI para la gestión de servicios de TI (ITSM), configuración (CMDB) y cumplimiento ISO/IEC 27001 en NutriAnimales S.A.', size: 40, bold: true, color: AZUL })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Profesor: MSc. Joshua Vargas Salas', size: 22 })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Grupo 5: Malena Velasquez Villagra, Guadalupe Casco Garcia, Gabriel Corrales Mora, Fabian Montero Fallas y Guillermo Jiménez Varela', size: 22 })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'III cuatrimestre 2026 · Entrega y exposición: 14 de diciembre de 2026', size: 22 })] }),
  BR(),
  new TableOfContents('Contenido', { hyperlink: true, headingStyleRange: '1-2' }),
  BR(),

  // 2. Contexto y alcance
  H1('2. Contexto y alcance'),
  P('El Proyecto I resolvió **qué está pasando** en la infraestructura de NutriAnimales S.A.: monitoreo de PostgreSQL, 17 alertas y notificación por Telegram con N8N sobre Docker. El Proyecto II resuelve **cómo se gestiona** lo detectado conforme a un estándar: GLPI es la herramienta central de ITSM y CMDB, integrada con N8N y Telegram para crear y cerrar incidentes automáticamente, y respaldada por un núcleo documental basado en ISO/IEC 27001:2022 e ITIL 4.'),
  P('**Objetivo general:** implementar GLPI como herramienta ITSM y CMDB, integrarla con N8N y Telegram para automatizar la creación y el cierre de incidentes, y respaldarla con un núcleo documental ISO/IEC 27001 e ITIL 4.'),
  P('**Alcance técnico:** el stack Docker del Proyecto I (PostgreSQL, N8N, pgAdmin, Nginx) más GLPI 11.0.14 con MySQL 8.4 y un servidor SSH dedicado (nutrianimales-srv01) cuyo sshd_config es el archivo crítico vigilado. Todo se levanta con docker compose up -d desde el repositorio del grupo.'),
  H2('2.1 Arquitectura'),
  ...CODE(`hash_sshd.sh --HTTPS+token--> Nginx :8443 --> N8N
                                              |
                              +--> PostgreSQL (linea base)
                              +--> GLPI API REST (CMDB,
                              |    Changes, incidente, problema)
                              +--> Telegram (C1, C2, C3)
Equipo TI --HTTPS--> Nginx :8445 --> GLPI (interfaz)`),
  ESP(),
  tabla(['Componente', 'Versión / imagen', 'Rol'], [
    ['GLPI', 'glpi/glpi:11.0.14 + mysql:8.4', 'ITSM y CMDB: incidentes, problemas, cambios, SLA y API REST'],
    ['N8N', 'n8nio/n8n (Proyecto I)', 'Recibe el JSON, consulta/escribe en GLPI y envía alertas'],
    ['PostgreSQL', 'nutrianimales/postgres:16-hardened', 'Línea base del hash y seguimiento de incidentes (esquema monitor)'],
    ['Nginx', 'nginx:1.27-alpine', 'Único punto de entrada TLS: 8443 (N8N/webhooks) y 8445 (GLPI)'],
    ['nutrianimales-srv01', 'Alpine + OpenSSH', 'Servicio SSH con sshd_config endurecido (archivo crítico)'],
    ['Telegram Bot API', '—', 'Canal de las alertas C1, C2 y C3'],
  ], [2200, 3000, 4160]),

  // 3. SGSI
  BR(),
  H1('3. SGSI: documento base y riesgos'),
  P('El documento base (docs/01_documento_base.docx) define el contexto, las partes interesadas, el alcance, el requisito legal de la Ley 8968, la política general, los roles y los objetivos medibles. La política de control de cambios (docs/02_politica_cambios.docx) establece quién aprueba (Jefatura de TI, usuario aprobador.ti) y cómo se registra un cambio en GLPI.'),
  H2('3.1 Registro de riesgos'),
  tabla(['ID', 'Riesgo', 'Nivel inherente', 'Tratamiento', 'Residual'], RIESGOS, [700, 3460, 1500, 2500, 1200]),
  P('Metodología: probabilidad × impacto (1–5); Crítico ≥ 15, Alto 10–14, Medio 5–9, Bajo 1–4. Detalle en docs/03_registro_riesgos.xlsx.', { run: { size: 18, italics: true } }),
  H2('3.2 Relación con las cláusulas 4, 5 y 6'),
  P('El contexto, las partes interesadas y el alcance del documento base cumplen la **cláusula 4** al delimitar qué protege el SGSI y para quién. La política firmada por la Gerencia, los roles y los objetivos medibles cumplen la **cláusula 5** y se reflejan en GLPI como usuarios, grupo y aprobaciones. La metodología y el registro de riesgos cumplen la **cláusula 6**: el tratamiento del riesgo crítico R-01 y de los riesgos R-03 y R-04 produce la selección de los controles A.8.9, A.8.32, A.5.26 y A.5.9 que se justifican en la SoA y se demuestran en el estudio de caso.'),

  // 4. SoA
  BR(),
  H1('4. Declaración de Aplicabilidad (SoA)'),
  P('La norma incluye 93 controles en el Anexo A. Este proyecto mapea cuatro, porque son los que la infraestructura del curso puede evidenciar directamente. Todos aplican.'),
  tabla(['Código', 'Nombre', 'Justificación', 'Evidencia en el proyecto'], [
    ['A.5.9', 'Inventario de activos', SOA[0][2], 'CMDB en GLPI con el servidor y sus 7 contenedores (pestaña Virtualización) y el appliance del stack.'],
    ['A.5.26', 'Respuesta a incidentes de seguridad', SOA[1][2], 'Incidentes automáticos con SLA crítico de 1 h, historial, problema con causa raíz y alerta C3.'],
    ['A.8.9', 'Gestión de la configuración', SOA[2][2], 'Línea base SHA-256 de sshd_config y detección de cambios (alerta C1).'],
    ['A.8.32', 'Gestión de cambios', SOA[3][2], 'Change aprobado antes de modificar la configuración; verificación automática (alerta C2).'],
  ], [900, 1900, 3280, 3280]),
  ...FIG('20261207-1801_cmdb_virtualizacion.png', 'Control A.5.9 en GLPI: nutrianimales-srv01 con sus 7 contenedores (pestaña Virtualización)'),

  // 5. ITIL
  BR(),
  H1('5. ITIL 4 en GLPI'),
  P('Se implementaron las **cinco** prácticas ITIL de la tabla del enunciado. La configuración inicial es reproducible: glpi/bootstrap/bootstrap.sh activa la API REST y la zona horaria y ejecuta glpi_bootstrap.php dentro del contenedor.'),
  tabla(['Práctica ITIL', 'Implementación en GLPI', 'Dónde se ve'], [
    ['Gestión de la configuración', 'Activo nutrianimales-srv01 (tipo Servidor Docker, estado En producción) con los 7 contenedores como máquinas virtuales y el appliance "Stack Docker NutriAnimales".', 'Activos › Computadoras › nutrianimales-srv01'],
    ['Gestión de incidentes', 'N8N crea el incidente con el hash detectado y lo vincula al activo; lo cierra con seguimiento y solución cuando el hash vuelve a la línea base.', 'Asistencia › Tickets › historial'],
    ['Gestión de niveles de servicio', 'Calendario 24x7, SLM "SLM NutriAnimales": crítico 1 h de resolución y 15 min de atención; alto 4 h, medio 8 h, bajo 24 h. Una regla de negocio asigna el SLA crítico y la prioridad mayor a los incidentes de la categoría Seguridad › Configuración SSH. C3 avisa al superar 1 h.', 'Configuración › Niveles de servicio; pestaña SLA del ticket'],
    ['Gestión de problemas', 'Al cerrar el incidente, N8N registra un problema con síntomas, causa raíz e impacto, vinculado al incidente y al activo.', 'Asistencia › Problemas › pestaña Tickets'],
    ['Habilitación de cambios', 'Change vinculado al activo con plan de despliegue, plan de reversión y aprobación de aprobador.ti; N8N verifica su existencia (C2).', 'Asistencia › Cambios › pestaña Aprobaciones'],
  ], [2200, 4700, 2460]),
  H2('5.1 API REST'),
  P('La API REST está activa con un cliente de API propio ("N8N NutriAnimales") limitado a la red Docker 172.28.0.0/16 y con App-Token, y un usuario de servicio (n8n-svc, perfil Technician) con token personal y permisos sobre Ticket, Change y Problem. Los tokens se guardan en .env (no versionado) y en la credencial "GLPI API NutriAnimales" de N8N; GLPI los almacena cifrados.'),
  ...FIG('20261207-1803_api_cliente_n8n.png', 'API REST activa y cliente de API "N8N NutriAnimales"'),
  ...FIG('20261207-1801_cmdb_appliances.png', 'CMDB: nutrianimales-srv01 vinculado al appliance Stack Docker NutriAnimales (contenedores en la Figura 1)'),
  ...FIG('20261207-1801_slm_sla_critico_1h.png', 'SLM NutriAnimales: SLA crítico de 1 hora y SLA de las demás severidades'),
  ...FIG('20261207-1803_incidente1_sla.png', 'Incidente #1 creado por N8N, con el SLA crítico de 1 hora asignado (Service levels)'),
  ...FIG('20261207-1804_problema1_causa_raiz.png', 'Problema #1: impacto, causa raíz y síntomas'),
  ...FIG('20261207-1802_problema1_incidente_vinculado.png', 'Problema #1 vinculado al incidente #1'),
  ...FIG('20261207-1802_change1_aprobaciones.png', 'Change #1: aprobación concedida por la Jefatura de TI'),
  ...FIG('20261207-1804_change1_plan_reversion.png', 'Change #1: plan de despliegue, plan de reversión (Backup plan) y lista de verificación'),

  // 6. Automatización
  BR(),
  H1('6. Automatización y alertas C1 a C3'),
  H2('6.1 Script de hash'),
  P('script/hash_sshd.sh calcula el SHA-256 de srv01/conf/sshd_config y lo envía por HTTPS (Nginx, certificado autofirmado) al webhook de N8N con el header X-Webhook-Token. Funciona en macOS, Linux y WSL2 y se programa con cron cada 5 minutos o se ejecuta a mano en la demostración. Formato enviado:'),
  ...CODE('{\n  "hash_sshd": "<sha256 de sshd_config>",\n  "timestamp": "2026-12-10T10:00:00Z",\n  "host": "nutrianimales-srv01"\n}'),
  ESP(),
  H2('6.2 Flujo de N8N (n8n_workflow.json)'),
  P('El flujo tiene 38 nodos generados por n8n/generar_flujo_glpi.py; contiene los cuatro nodos que pide el enunciado (Webhook, comparación de hash, HTTP a GLPI y Telegram) y la lógica de decisión:'),
  NUM('**Webhook** con autenticación por header y **validación** estricta del JSON (hash de 64 hexadecimales, host y fecha).', 'pasos'),
  NUM('**Comparación de hash** en PostgreSQL (monitor.comparar_hash_sshd): registra la línea base la primera vez y devuelve IGUAL o DISTINTO, si es la primera detección y si hay un incidente abierto. N8N solo puede ejecutar estas funciones; no puede modificar la línea base.', 'pasos'),
  NUM('**Cambio detectado:** HTTP a GLPI para iniciar sesión, buscar el activo en la CMDB y listar sus Changes. Si ninguno está aprobado (validación aceptada o estado Aceptado), crea el incidente (la regla de GLPI le pone categoría, SLA crítico y prioridad mayor), agrega el seguimiento "Verificación C2" y envía **C1** y **C2**. Si hay un Change aprobado, envía una C1 informativa y no abre incidente.', 'pasos'),
  NUM('**Hash restaurado con incidente abierto:** agrega seguimiento y solución, cierra el incidente (estado Cerrado), registra el **problema** con causa raíz vinculado al incidente y avisa del cierre indicando si fue dentro del SLA.', 'pasos'),
  NUM('**Cada 5 minutos:** consulta los incidentes abiertos que superan el umbral (60 min; se puede bajar para la demostración) y, si siguen abiertos en GLPI, envía **C3** una sola vez y lo anota en el ticket.', 'pasos'),
  ...FIG('20261207-1831_n8n_flujo_completo.png', 'Flujo de N8N completo y publicado'),
  H2('6.3 Alertas'),
  tabla(['Alerta', 'Qué detecta', 'Norma', 'Umbral', 'Contenido del mensaje'], [
    ['C1', 'Hash de sshd_config distinto de la línea base', 'ISO A.8.9', 'Hash ≠ línea base', 'Tipo, fecha, host, hash detectado y de línea base, severidad, ticket, acción sugerida'],
    ['C2', 'Cambio sin Change aprobado en GLPI', 'ISO A.8.32 · ITIL cambios', 'Hash ≠ línea base y sin Change aprobado', 'Tipo, fecha, host, Changes revisados, severidad, ticket, acción sugerida'],
    ['C3', 'Incidente crítico abierto más de 1 hora', 'ISO A.5.26 · ITIL SLA', 'Abierto > 60 min', 'Tipo, fecha, minutos abierto y vencimiento en GLPI, severidad, ticket, acción sugerida'],
  ], [800, 2300, 1700, 1900, 2660]),
  CAPTURA('Telegram: alerta C1 con hora y número de ticket'),
  CAPTURA('Telegram: alerta C2 con hora y número de ticket'),
  CAPTURA('Telegram: alerta C3 con hora y número de ticket'),
  H2('6.4 Prueba de integración'),
  P('El stack completo se desplegó el 7 de diciembre de 2026 en una VM de Google Cloud (Compute Engine, Ubuntu 24.04, e2-standard-2) con GLPI 11.0.14, N8N 3.4.5, PostgreSQL 16 y el bot real de Telegram. La VM no expone puertos a Internet: el acceso es solo por túnel de Google IAP y UFW está activo. Ahí se ejecutó el ensayo general del estudio de caso (sección 7.1): línea base registrada; C1 y C2 en Telegram en 1 segundo con el número de ticket; el ticket recibió categoría, prioridad Mayor y vencimiento a 1 hora por la regla de GLPI; C3 se disparó con el umbral reducido a 2 minutos y quedó anotada en el ticket; al revertir, N8N cerró el incidente en 6,1 minutos (dentro del SLA) y registró el problema vinculado. Durante la puesta en marcha se corrigió el formato de los mensajes del flujo (parse_mode HTML: el guion bajo de sshd_config rompía el Markdown de Telegram).'),

  // 7. Estudio de caso, auditoría y conclusiones
  BR(),
  H1('7. Estudio de caso, auditoría y conclusiones'),
  H2('7.1 Estudio de caso: ciclo completo en 5 pasos'),
  P('Ejecución: ensayo general del 7 de diciembre de 2026 en el despliegue de GCP (horas de Costa Rica). El umbral de C3 se bajó a 2 minutos para demostrarla sin esperar una hora y se restauró a 60 al terminar.'),
  tabla(['#', 'Qué ocurre', 'Hora', 'Evidencia'], [
    ['1', 'Línea base: el script registra el hash de sshd_config; la CMDB lista el servidor y los contenedores.', '16:48:06', 'Hash inicial dd22da78104b… y captura de la CMDB'],
    ['2', 'Cambio no autorizado: PermitRootLogin yes en srv01/conf/sshd_config, sin Change en GLPI.', '17:34:50', 'Captura del cambio (git diff)'],
    ['3', 'Detección: C1 y C2 en Telegram; incidente #1 con SLA de 1 hora (hash detectado d18968f7c218…).', '17:34:51', 'Alertas y ticket'],
    ['4', 'Remediación: Change #1 creado por grupo5 y aprobado por aprobador.ti; se revierte la configuración y se repite el script.', '17:36:41 (aprobación) · 17:40:53 (reversión)', 'Change aprobado y hash recuperado'],
    ['5', 'Cierre: N8N cierra el incidente y registra el problema #1 con causa raíz. C3 enviada a las 17:40:45 con el umbral reducido.', '17:40:54', 'Incidente cerrado y problema registrado'],
  ], [500, 4300, 1600, 2960]),
  ESP(),
  tabla(['Indicador', 'Valor'], [
    ['Tiempo de detección (cambio → C1/C2 e incidente)', '1 segundo'],
    ['Tiempo de aprobación del Change', '1 min 50 s desde la apertura del incidente (1 s entre solicitud y aprobación)'],
    ['Tiempo total del incidente (apertura → cierre automático)', '6,1 min · SLA 60 min · dentro'],
  ], [5600, 3760]),
  ...FIG('20261207-1832_caso-paso1_linea_base_n8n.png', 'Paso 1: N8N registra la línea base con el hash inicial, 16:48:06 (22:48:06 UTC). CMDB en la Figura 1'),
  CAPTURA('paso 2: git diff de sshd_config con PermitRootLogin yes'),
  ...FIG('20261207-1800_caso-paso3_incidente1.png', 'Paso 3: incidente #1 con el hash detectado y la verificación C2 (alertas de Telegram en la sección 6.3)'), ...FIG('20261207-1800_caso-paso4_change1_aplicado.png', 'Paso 4: Change #1 aprobado y en estado Aplicado (Applied)'),
  ...FIG('20261207-1832_caso-paso4_hash_recuperado_n8n.png', 'Paso 4: N8N recibe el hash recuperado, IGUAL a la línea base, 17:40:53 (23:40:53 UTC)'),
  ...FIG('20261207-1804_caso-paso5_historial_incidente1.png', 'Paso 5: historial del incidente #1 con el Change vinculado, el cierre hecho por N8N y el problema registrado'),
  H2('7.2 Auditoría interna'),
  P('El ciclo se auditó contra la política de cambios y la SoA (docs/05_informe_auditoria.docx). Se registraron en GLPI, en la categoría Auditoría interna, dos no conformidades con su acción correctiva: **NC-01** (Problema #2), cambio de configuración ejecutado sin Change aprobado (A.8.32), y **NC-02** (Problema #3), análisis de causa raíz sin validación humana (A.5.26 / 10.2).'),
  ...FIG('20261207-1804_auditoria_nc01.png', 'NC-01 (Problema #2) con su acción correctiva'),
  ...FIG('20261207-1804_auditoria_nc02.png', 'NC-02 (Problema #3) con su acción correctiva'),
  H2('7.3 Conclusiones'),
  LI('GLPI pasó a ser la herramienta central: cada evento detectado queda como un incidente con SLA, vinculado al activo de la CMDB, con historial completo y problema asociado.'),
  LI('La automatización une la detección (hash), la decisión (Change aprobado o no), la gestión (GLPI) y la notificación (Telegram) sin intervención manual; la intervención humana se concentra en aprobar el cambio y revertir.'),
  LI('El control de detección funciona, pero la auditoría muestra que hace falta un control preventivo que impida editar la configuración sin un Change (NC-01).'),
  LI('Trabajo futuro: integrar las 17 alertas del Proyecto I como incidentes de GLPI, ampliar la SoA y automatizar la actualización de la línea base al cerrar un Change.'),
  P('[COMPLETAR: conclusiones propias del grupo tras la exposición]'),
], { toc: true });

(async () => {
  await guardar(doc01, 'docs/01_documento_base.docx');
  await guardar(doc02, 'docs/02_politica_cambios.docx');
  await guardar(doc05, 'docs/05_informe_auditoria.docx');
  await guardar(informe, 'informe/Informe_Tecnico_Proyecto_II.docx');
})();
