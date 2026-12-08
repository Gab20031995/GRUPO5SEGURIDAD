#!/usr/bin/env python3
"""
Proyecto II — genera el flujo de N8N que integra sshd_config, GLPI y Telegram.

  n8n/workflows/04_glpi_sshd.json   (mismo estilo que 01..03 del Proyecto I)
  n8n_workflow.json                 (copia en la raíz: entregable del ZIP)

Ramas del flujo
  A. Webhook POST /webhook/hash-sshd (token X-Webhook-Token)
     -> valida JSON -> compara con la línea base en PostgreSQL -> decide:
       0 línea base registrada  -> aviso a Telegram
       1 cambio detectado       -> GLPI: CMDB + Changes del servidor (C2)
                                   sin Change aprobado: crea incidente (SLA 1 h
                                   por regla de GLPI) + seguimiento C2 + C1 y C2
                                   con Change aprobado: solo C1 informativa
       2 hash restaurado        -> GLPI: seguimiento, solución, cierre,
                                   problema con causa raíz vinculado -> aviso
  B. Cada 5 minutos -> incidentes abiertos más allá del umbral -> C3

Credenciales (se asignan en N8N al importar; no van en el JSON):
  PG Monitor (monitor_n8n) · Telegram Bot NutriAnimales · Token Webhook Host
  GLPI API NutriAnimales (Custom Auth: headers App-Token y Authorization)

Uso:  python3 n8n/generar_flujo_glpi.py
      GLPI_API_URL=http://otro/apirest.php python3 n8n/generar_flujo_glpi.py
"""
import json
import os
import uuid
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
OUT = RAIZ / "n8n" / "workflows"
OUT.mkdir(parents=True, exist_ok=True)
GLPI = os.environ.get("GLPI_API_URL", "http://glpi/apirest.php")

CRED = {
    "pg_monitor": {"postgres": {"id": "cred-pg-monitor", "name": "PG Monitor (monitor_n8n)"}},
    "telegram": {"telegramApi": {"id": "cred-telegram", "name": "Telegram Bot NutriAnimales"}},
    "webhook": {"httpHeaderAuth": {"id": "cred-webhook", "name": "Token Webhook Host"}},
    "glpi": {"httpCustomAuth": {"id": "cred-glpi", "name": "GLPI API NutriAnimales"}},
}


def nid():
    return str(uuid.uuid4())


def node(name, ntype, version, params, pos, creds=None, **extra):
    n = {"parameters": params, "id": nid(), "name": name, "type": ntype,
         "typeVersion": version, "position": pos}
    if creds:
        n["credentials"] = creds
    n.update(extra)
    return n


def code(name, js, pos, **extra):
    return node(name, "n8n-nodes-base.code", 2, {"jsCode": js.strip()}, pos, **extra)


def pg(name, query, pos, **extra):
    return node(name, "n8n-nodes-base.postgres", 2.5,
                {"operation": "executeQuery", "query": query, "options": {}},
                pos, CRED["pg_monitor"], **extra)


def telegram(name, pos):
    return node(name, "n8n-nodes-base.telegram", 1.2, {
        "chatId": "={{ $json.chat_id }}",
        "text": "={{ $json.texto }}",
        "additionalFields": {"appendAttribution": False},
    }, pos, CRED["telegram"])


def glpi(name, method, path, pos, sesion=None, body=None, query=None, **extra):
    """Nodo HTTP a la API REST de GLPI. `sesion` = nombre del nodo initSession."""
    p = {"method": method, "url": f"={GLPI}/{path}",
         "authentication": "genericCredentialType", "genericAuthType": "httpCustomAuth",
         "options": {}}
    if sesion:
        p["sendHeaders"] = True
        p["headerParameters"] = {"parameters": [
            {"name": "Session-Token", "value": f"={{{{ $('{sesion}').first().json.session_token }}}}"}]}
    if query:
        p["sendQuery"] = True
        p["queryParameters"] = {"parameters": [{"name": k, "value": v} for k, v in query]}
    if body:
        p["sendBody"] = True
        p["specifyBody"] = "json"
        p["jsonBody"] = body
    return node(name, "n8n-nodes-base.httpRequest", 4.2, p, pos, CRED["glpi"], **extra)


def switch(name, expr, salidas, pos):
    return node(name, "n8n-nodes-base.switch", 3.2,
                {"mode": "expression", "numberOutputs": salidas, "output": expr}, pos)


def link(conns, src, dst, salida=0):
    main = conns.setdefault(src, {"main": []})["main"]
    while len(main) <= salida:
        main.append([])
    main[salida].append({"node": dst, "type": "main", "index": 0})


# =====================================================================
#  Código de los nodos
# =====================================================================
VALIDAR = r"""
// Formato del enunciado: {"hash_sshd":"<sha256>","timestamp":"...Z","host":"..."}
// Solo pasan valores con forma estricta: así se pueden usar en SQL sin riesgo.
const out = [];
for (const item of $input.all()) {
  const b = item.json.body || {};
  const hash = String(b.hash_sshd || '').toLowerCase();
  const host = String(b.host || '');
  const ts = String(b.timestamp || '');
  if (!/^[0-9a-f]{64}$/.test(hash)) continue;
  if (!/^[A-Za-z0-9._-]{1,63}$/.test(host)) continue;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(ts)) continue;
  out.push({ json: { hash, host, ts } });
}
return out;
"""

FECHA = r"""
const fecha = (iso) => new Date(iso || Date.now()).toLocaleString('es-CR', {
  timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
"""

# Salidas del switch: 0 línea base, 1 cambio nuevo, 2 restaurado con ticket, 3 nada
DECIDIR = (
    "={{ $json.estado === 'BASELINE_REGISTRADA' ? 0"
    " : ($json.estado === 'DISTINTO' && $json.primera_deteccion && !$json.ticket_abierto) ? 1"
    " : ($json.estado === 'IGUAL' && $json.ticket_abierto) ? 2 : 3 }}"
)

MSG_BASE = FECHA + r"""
const c = $json;
const s = $('Validar JSON del script').first().json;
return [{ json: { chat_id: c.chat_id, texto:
`ℹ️ Línea base registrada · sshd_config
Fecha: ${fecha(s.ts)}
Host: ${c.host}
Hash SHA-256: ${c.hash_esperado}
Control: ISO 27001 A.8.9 (gestión de la configuración)
Acción: ninguna. Desde ahora cualquier cambio dispara C1.` } }];
"""

EVALUAR_C2 = r"""
// C2 (A.8.32): ¿existe un Change APROBADO vinculado al servidor?
// Aprobado = validación global aceptada (3) o estado "Aceptado" (7), y aún
// NO ejecutado: aplicado (5), cerrado (6), rechazado (13) y cancelado (14)
// ya no autorizan cambios nuevos.
const c = $('Comparar con línea base').first().json;
const srv = ($('GLPI · buscar servidor en CMDB').first().json) || {};
const srvId = Array.isArray(srv) ? (srv[0]||{}).id : srv.id;
const vinculados = new Set($('GLPI · Changes del servidor').all()
  .map(i => i.json).flat().filter(x => x && x.changes_id).map(x => Number(x.changes_id)));
const changes = $('GLPI · listar Changes').all().map(i => i.json).flat().filter(x => x && x.id);
const candidatos = changes.filter(ch => vinculados.has(Number(ch.id)));
const aprobado = candidatos.find(ch =>
  (Number(ch.global_validation) === 3 || Number(ch.status) === 7) &&
  ![5, 6, 13, 14].includes(Number(ch.status)));
return [{ json: {
  host: c.host, hash_recibido: c.hash_recibido, hash_esperado: c.hash_esperado, chat_id: c.chat_id,
  servidor_id: srvId || null,
  changes_vinculados: candidatos.length,
  change_aprobado: aprobado ? Number(aprobado.id) : null,
  change_nombre: aprobado ? aprobado.name : null,
} }];
"""

TICKET_BODY = r"""={{ JSON.stringify({ input: {
  name: '[C1][C2] Cambio no autorizado en sshd_config · ' + $json.host,
  type: 1,
  content: '<p><b>Incidente creado automáticamente por N8N</b> (alertas C1 y C2).</p>'
    + '<p><b>Archivo:</b> sshd_config de ' + $json.host + '<br>'
    + '<b>Hash SHA-256 detectado:</b> ' + $json.hash_recibido + '<br>'
    + '<b>Hash de la línea base:</b> ' + $json.hash_esperado + '<br>'
    + '<b>Detectado (script):</b> ' + $('Validar JSON del script').first().json.ts + '</p>'
    + '<p><b>Controles:</b> ISO/IEC 27001 A.8.9 (gestión de la configuración), A.8.32 (gestión de cambios), A.5.26 (respuesta a incidentes).</p>'
    + '<p><b>Acción sugerida:</b> registrar un Change, obtener la aprobación de la jefatura de TI, revertir la configuración y volver a ejecutar script/hash_sshd.sh. N8N cerrará este incidente cuando el hash regrese a la línea base.</p>',
  items_id: $json.servidor_id ? { Computer: [ $json.servidor_id ] } : undefined,
} }) }}"""

SEGUIMIENTO_C2 = r"""={{ JSON.stringify({ input: {
  itemtype: 'Ticket', items_id: $json.id,
  content: '<p><b>Verificación C2 (A.8.32 · habilitación de cambios):</b> no existe un Change aprobado vinculado a '
    + $('C2 · ¿hay Change aprobado?').first().json.host + ' en GLPI. Changes vinculados revisados: '
    + $('C2 · ¿hay Change aprobado?').first().json.changes_vinculados + '. Resultado: cambio NO autorizado.</p>'
} }) }}"""

MSG_C1_C2 = FECHA + r"""
const e = $('C2 · ¿hay Change aprobado?').first().json;
const s = $('Validar JSON del script').first().json;
const t = $('GLPI · crear incidente').first().json.id;
const comun = `Fecha: ${fecha(s.ts)}
Host: ${e.host}
Severidad: CRÍTICA
Ticket GLPI: #${t} (SLA crítico 1 hora)`;
return [
  { json: { chat_id: e.chat_id, texto:
`🚨 C1 · Cambio en configuración crítica
Tipo: C1 — sshd_config distinto de la línea base (ISO 27001 A.8.9)
${comun}
Valor detectado: SHA-256 ${e.hash_recibido}
Línea base: ${e.hash_esperado}
Acción sugerida: revisar srv01/conf/sshd_config y, si no es legítimo, revertirlo bajo un Change aprobado.` } },
  { json: { chat_id: e.chat_id, texto:
`⛔ C2 · Cambio sin ticket aprobado
Tipo: C2 — cambio sin Change aprobado en GLPI (ISO 27001 A.8.32)
${comun}
Valor detectado: 0 Changes aprobados vinculados a ${e.host} (revisados: ${e.changes_vinculados})
Acción sugerida: crear el Change en GLPI, pedir aprobación a aprobador.ti, revertir y volver a ejecutar script/hash_sshd.sh.` } },
];
"""

MSG_C1_AUTORIZADO = FECHA + r"""
const e = $json;
const s = $('Validar JSON del script').first().json;
return [{ json: { chat_id: e.chat_id, texto:
`⚠️ C1 · Cambio en configuración crítica (autorizado)
Tipo: C1 — sshd_config distinto de la línea base (ISO 27001 A.8.9)
Fecha: ${fecha(s.ts)}
Host: ${e.host}
Valor detectado: SHA-256 ${e.hash_recibido}
Severidad: INFORMATIVA
Ticket GLPI: Change #${e.change_aprobado} aprobado (${e.change_nombre})
Acción sugerida: al cerrar el Change, aceptar el nuevo hash como línea base:
SELECT monitor.aceptar_hash_sshd('${e.host}', '${e.hash_recibido}', 'Change #${e.change_aprobado}');` } }];
"""

CIERRE_SEGUIMIENTO = r"""={{ JSON.stringify({ input: {
  itemtype: 'Ticket', items_id: $('Comparar con línea base').first().json.ticket_abierto,
  content: '<p><b>Verificación automática (N8N):</b> el hash SHA-256 de sshd_config volvió a la línea base ('
    + $('Comparar con línea base').first().json.hash_recibido + ') a las '
    + $('Validar JSON del script').first().json.ts + '. Se procede al cierre automático.</p>'
} }) }}"""

CIERRE_SOLUCION = r"""={{ JSON.stringify({ input: {
  itemtype: 'Ticket', items_id: $('Comparar con línea base').first().json.ticket_abierto,
  content: '<p>Configuración revertida a la línea base mediante el Change aprobado. Hash verificado por script/hash_sshd.sh. Cierre automático por N8N.</p>'
} }) }}"""

PROBLEMA = r"""={{ JSON.stringify({ input: {
  name: 'Causa raíz: cambio no autorizado en sshd_config (incidente #' + $('Comparar con línea base').first().json.ticket_abierto + ')',
  content: '<p>Problema registrado automáticamente por N8N al cerrar el incidente #'
    + $('Comparar con línea base').first().json.ticket_abierto + '. El equipo de TI debe completar el análisis.</p>',
  symptomcontent: '<p>El hash SHA-256 de sshd_config de ' + $('Comparar con línea base').first().json.host
    + ' difirió de la línea base (alertas C1 y C2) sin un Change aprobado.</p>',
  causecontent: '<p>Modificación manual de /etc/ssh/sshd_config (PermitRootLogin) realizada fuera del proceso de habilitación de cambios: no existía un Change aprobado (ISO 27001 A.8.32).</p>',
  impactcontent: '<p>Exposición del servicio SSH a inicio de sesión de root mientras el cambio estuvo activo. Sin evidencia de acceso indebido.</p>',
  urgency: 4, impact: 4,
  items_id: { Computer: [ $('GLPI · servidor (cierre)').first().json[0]?.id ?? $('GLPI · servidor (cierre)').first().json.id ] },
} }) }}"""

MSG_CIERRE = FECHA + r"""
const r = $json;
const p = $('GLPI · registrar problema').first().json.id;
return [{ json: { chat_id: r.chat_id, texto:
`✅ Incidente cerrado automáticamente
Fecha: ${fecha(r.cerrado_en)}
Host: ${$('Comparar con línea base').first().json.host}
Valor detectado: hash de sshd_config = línea base
Ticket GLPI: #${r.ticket_id} cerrado en ${r.minutos} min (${r.dentro_sla ? 'dentro' : 'FUERA'} del SLA de 1 h)
Problema GLPI: #${p} (causa raíz registrada)` } }];
"""

EXPANDIR_C3 = r"""
// Un ítem por incidente vencido, con la sesión de GLPI ya abierta
return $('Incidentes vencidos (PostgreSQL)').all().map(i => ({ json: i.json }));
"""

C3 = FECHA + r"""
// Solo alerta si el ticket sigue abierto en GLPI (estado < 5)
const vencidos = $('Incidentes vencidos (PostgreSQL)').all().map(i => i.json);
const out = [];
for (const [idx, item] of $input.all().entries()) {
  const t = item.json;
  const v = vencidos[idx];
  if (!t || !v || Number(t.status) >= 5) continue;
  out.push({ json: { ticket_id: v.ticket_id, chat_id: v.chat_id, texto:
`⏰ C3 · SLA vencido
Tipo: C3 — incidente crítico abierto más de ${v.umbral} min (ISO 27001 A.5.26 · ITIL SLA)
Fecha: ${fecha()}
Host: ${v.host}
Valor detectado: abierto desde ${fecha(v.abierto_en)} (${v.minutos} min); vencimiento GLPI: ${t.time_to_resolve || 'n/d'}
Severidad: CRÍTICA
Ticket GLPI: #${v.ticket_id}
Acción sugerida: escalar a la jefatura de TI, aprobar el Change y revertir sshd_config de inmediato.` } });
}
return out;
"""

SEGUIMIENTO_C3 = r"""={{ JSON.stringify({ input: {
  itemtype: 'Ticket', items_id: $json.ticket_id,
  content: '<p><b>C3 (A.5.26 · ITIL SLA):</b> el incidente crítico superó el umbral sin cerrarse. Alerta enviada a Telegram y escalado a la jefatura de TI.</p>'
} }) }}"""

# =====================================================================
#  Construcción del flujo
# =====================================================================
nodes, conns = [], {}


def add(*ns):
    nodes.extend(ns)


# ---- Rama A: webhook --------------------------------------------------
wh = node("Webhook hash sshd_config", "n8n-nodes-base.webhook", 2,
          {"httpMethod": "POST", "path": "hash-sshd", "authentication": "headerAuth",
           "responseMode": "onReceived", "options": {}},
          [0, 400], CRED["webhook"], webhookId=nid())
val = code("Validar JSON del script", VALIDAR, [220, 400])
cmp_ = pg("Comparar con línea base",
          "=SELECT * FROM monitor.comparar_hash_sshd('{{ $json.host }}', '{{ $json.hash }}', '{{ $json.ts }}'::timestamptz);",
          [440, 400])
sw = switch("¿Qué ocurrió?", DECIDIR, 4, [660, 400])
add(wh, val, cmp_, sw)
for a, b in [(wh, val), (val, cmp_), (cmp_, sw)]:
    link(conns, a["name"], b["name"])

tg = telegram("Enviar a Telegram", [2860, 400])
add(tg)

# 0: línea base
mb = code("Mensaje línea base", MSG_BASE, [900, 100])
add(mb)
link(conns, sw["name"], mb["name"], 0)
link(conns, mb["name"], tg["name"])

# 1: cambio detectado
S1 = "GLPI · iniciar sesión"
ini = glpi(S1, "GET", "initSession", [900, 300])
srv = glpi("GLPI · buscar servidor en CMDB", "GET", "Computer", [1120, 300], S1,
           query=[("searchText[name]", "=^{{ $('Comparar con línea base').first().json.host }}$"), ("range", "0-1")])
chi = glpi("GLPI · Changes del servidor", "GET",
           "Computer/{{ $json[0]?.id ?? $json.id ?? 0 }}/Change_Item", [1340, 300], S1,
           onError="continueRegularOutput", alwaysOutputData=True)
chl = glpi("GLPI · listar Changes", "GET", "Change", [1560, 300], S1,
           query=[("range", "0-999")], executeOnce=True, alwaysOutputData=True)
ev = code("C2 · ¿hay Change aprobado?", EVALUAR_C2, [1780, 300], executeOnce=True)
sw2 = switch("¿Change aprobado?", "={{ $json.change_aprobado ? 1 : 0 }}", 2, [2000, 300])
tk = glpi("GLPI · crear incidente", "POST", "Ticket", [2220, 220], S1, body=TICKET_BODY)
fu = glpi("GLPI · seguimiento C2", "POST", "Ticket/{{ $json.id }}/ITILFollowup", [2440, 220], S1, body=SEGUIMIENTO_C2)
reg = pg("Registrar incidente",
         "=SELECT * FROM monitor.registrar_incidente_sshd('{{ $('C2 · ¿hay Change aprobado?').first().json.host }}', "
         "{{ $('GLPI · crear incidente').first().json.id }}, '{{ $('C2 · ¿hay Change aprobado?').first().json.hash_recibido }}', NULL);",
         [2660, 220])
m12 = code("Alertas C1 y C2", MSG_C1_C2, [2660, 380])
mau = code("Alerta C1 (cambio autorizado)", MSG_C1_AUTORIZADO, [2220, 420])
k1 = glpi("GLPI · cerrar sesión", "GET", "killSession", [2880, 220], S1, onError="continueRegularOutput")
add(ini, srv, chi, chl, ev, sw2, tk, fu, reg, m12, mau, k1)
link(conns, sw["name"], ini["name"], 1)
for a, b in [(ini, srv), (srv, chi), (chi, chl), (chl, ev), (ev, sw2)]:
    link(conns, a["name"], b["name"])
link(conns, sw2["name"], tk["name"], 0)
link(conns, sw2["name"], mau["name"], 1)
link(conns, tk["name"], fu["name"])
link(conns, fu["name"], reg["name"])
link(conns, reg["name"], m12["name"])
link(conns, reg["name"], k1["name"])
link(conns, m12["name"], tg["name"])
link(conns, mau["name"], tg["name"])

# 2: hash restaurado -> cierre automático
S2 = "GLPI · iniciar sesión (cierre)"
TID = "{{ $('Comparar con línea base').first().json.ticket_abierto }}"
ini2 = glpi(S2, "GET", "initSession", [900, 620])
srv2 = glpi("GLPI · servidor (cierre)", "GET", "Computer", [1120, 620], S2,
            query=[("searchText[name]", "=^{{ $('Comparar con línea base').first().json.host }}$"), ("range", "0-1")])
cf = glpi("GLPI · seguimiento hash restaurado", "POST", f"Ticket/{TID}/ITILFollowup", [1340, 620], S2, body=CIERRE_SEGUIMIENTO)
cs = glpi("GLPI · solución", "POST", f"Ticket/{TID}/ITILSolution", [1560, 620], S2, body=CIERRE_SOLUCION)
cc = glpi("GLPI · cerrar incidente", "PUT", f"Ticket/{TID}", [1780, 620], S2,
          body='={{ JSON.stringify({ input: { status: 6 } }) }}')
pr = glpi("GLPI · registrar problema", "POST", "Problem", [2000, 620], S2, body=PROBLEMA)
pt = glpi("GLPI · vincular problema al incidente", "POST", "Problem_Ticket", [2220, 620], S2,
          body="={{ JSON.stringify({ input: { problems_id: $('GLPI · registrar problema').first().json.id, "
               "tickets_id: $('Comparar con línea base').first().json.ticket_abierto } }) }}")
cer = pg("Marcar cierre (PostgreSQL)",
         f"=SELECT * FROM monitor.cerrar_incidente_sshd({TID}, {{{{ $('GLPI · registrar problema').first().json.id }}}});",
         [2440, 620])
mc = code("Mensaje de cierre", MSG_CIERRE, [2660, 620])
k2 = glpi("GLPI · cerrar sesión (cierre)", "GET", "killSession", [2880, 780], S2, onError="continueRegularOutput")
add(ini2, srv2, cf, cs, cc, pr, pt, cer, mc, k2)
link(conns, sw["name"], ini2["name"], 2)
for a, b in [(ini2, srv2), (srv2, cf), (cf, cs), (cs, cc), (cc, pr), (pr, pt), (pt, cer), (cer, mc), (mc, tg)]:
    link(conns, a["name"], b["name"])
link(conns, cer["name"], k2["name"])

# ---- Rama B: C3 cada 5 minutos ---------------------------------------
trig = node("Cada 5 minutos (C3)", "n8n-nodes-base.scheduleTrigger", 1.2,
            {"rule": {"interval": [{"field": "minutes", "minutesInterval": 5}]}}, [0, 1000])
ven = pg("Incidentes vencidos (PostgreSQL)", "SELECT * FROM monitor.incidentes_sshd_vencidos();", [220, 1000])
S3 = "GLPI · iniciar sesión (C3)"
ini3 = glpi(S3, "GET", "initSession", [440, 1000], executeOnce=True)
exp = code("Un ítem por incidente", EXPANDIR_C3, [660, 1000])
gt = glpi("GLPI · estado del ticket", "GET", "Ticket/{{ $json.ticket_id }}", [880, 1000], S3)
c3 = code("C3 · SLA vencido", C3, [1100, 1000])
f3 = glpi("GLPI · seguimiento C3", "POST", "Ticket/{{ $json.ticket_id }}/ITILFollowup", [1320, 920], S3, body=SEGUIMIENTO_C3)
mk = pg("Marcar C3 enviada", "=SELECT monitor.marcar_c3_sshd({{ $('C3 · SLA vencido').item.json.ticket_id }});", [1540, 920])
k3 = glpi("GLPI · cerrar sesión (C3)", "GET", "killSession", [1760, 920], S3, executeOnce=True, onError="continueRegularOutput")
tg3 = telegram("Enviar C3 a Telegram", [1320, 1080])
add(trig, ven, ini3, exp, gt, c3, f3, mk, k3, tg3)
for a, b in [(trig, ven), (ven, ini3), (ini3, exp), (exp, gt), (gt, c3), (c3, f3), (f3, mk), (mk, k3), (c3, tg3)]:
    link(conns, a["name"], b["name"])

wf = {
    "name": "NutriAnimales · Proyecto II · sshd_config → GLPI → Telegram (C1, C2, C3)",
    "nodes": nodes, "connections": conns, "active": False,
    "settings": {"executionOrder": "v1", "timezone": "America/Costa_Rica",
                 "saveDataSuccessExecution": "all", "saveDataErrorExecution": "all"},
    "pinData": {},
}
texto = json.dumps(wf, ensure_ascii=False, indent=2)
(OUT / "04_glpi_sshd.json").write_text(texto, encoding="utf-8")
(RAIZ / "n8n_workflow.json").write_text(texto, encoding="utf-8")
print(f"escrito n8n/workflows/04_glpi_sshd.json y n8n_workflow.json ({len(nodes)} nodos)")
