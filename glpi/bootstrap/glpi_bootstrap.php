<?php
/**
 * =====================================================================
 *  glpi_bootstrap.php — Proyecto II · configuración inicial de GLPI
 *
 *  Deja GLPI listo para la exposición (idempotente: se puede correr
 *  varias veces; lo que ya existe no se duplica):
 *    · CMDB (A.5.9): servidor nutrianimales-srv01 + 7 contenedores como
 *      máquinas virtuales (pestaña "Virtualización") + appliance
 *      "Stack Docker NutriAnimales" que relaciona el servidor.
 *    · Categoría ITIL "Seguridad > Configuración SSH".
 *    · Calendario 24x7, SLM con SLA crítico 1 h y SLA de otras severidades,
 *      y regla de negocio que aplica el SLA crítico a la categoría.
 *    · Usuarios: grupo5 (exposición), aprobador.ti (aprueba Changes)
 *      y n8n-svc (servicio de la API, perfil Technician, token propio).
 *    · Cliente de API "N8N NutriAnimales" con App-Token, limitado a la
 *      red Docker 172.28.0.0/16.
 *
 *  Uso (dentro del contenedor, ver README):
 *    docker compose exec glpi php /opt/bootstrap/glpi_bootstrap.php \
 *        --admin-user=glpi --admin-pass=glpi --grupo-pass=<clave> --aprobador-pass=<clave>
 *
 *  Al final imprime GLPI_APP_TOKEN y GLPI_USER_TOKEN para el .env
 *  y para la credencial "GLPI API NutriAnimales" de N8N.
 * =====================================================================
 */

$opt = getopt('', ['url::', 'admin-user::', 'admin-pass::', 'grupo-pass::', 'aprobador-pass::', 'regenerar-tokens']);
$API = rtrim($opt['url'] ?? 'http://127.0.0.1/apirest.php', '/');
$ADMIN_USER = $opt['admin-user'] ?? 'glpi';
$ADMIN_PASS = $opt['admin-pass'] ?? 'glpi';
$GRUPO_PASS = $opt['grupo-pass'] ?? null;
$APROB_PASS = $opt['aprobador-pass'] ?? null;
$REGENERAR  = isset($opt['regenerar-tokens']);

const HOST_SERVIDOR = 'nutrianimales-srv01';
const CONTENEDORES = [
    // nombre (container_name)  imagen                                   función
    ['nutri_postgres',       'nutrianimales/postgres:16-hardened', 'Base de datos del negocio (Proyecto I) y línea base del hash'],
    ['nutri_n8n',            'n8nio/n8n',                           'Automatización: alertas C1/C2/C3 e integración con GLPI'],
    ['nutri_pgadmin',        'dpage/pgadmin4',                      'Administración de PostgreSQL'],
    ['nutri_nginx',          'nginx:1.27-alpine',                   'Proxy inverso TLS, único punto de entrada'],
    ['nutri_glpi',           'glpi/glpi',                           'ITSM / CMDB'],
    ['nutri_glpi_db',        'mysql:8.4',                           'Base de datos de GLPI'],
    ['nutrianimales-srv01',  'nutrianimales/srv01 (OpenSSH)',       'Servicio SSH; sshd_config es el archivo crítico vigilado'],
];

// ---------------------------------------------------------------------
function http(string $method, string $url, array $headers, $body = null): array {
    $ch = curl_init($url);
    $h = ['Content-Type: application/json'];
    foreach ($headers as $k => $v) { $h[] = "$k: $v"; }
    curl_setopt_array($ch, [
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => $h,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 30,
    ]);
    if ($body !== null) { curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body)); }
    $raw = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    if ($raw === false) { fwrite(STDERR, "ERROR de conexión: " . curl_error($ch) . "\n"); exit(1); }
    return [$code, json_decode($raw, true), $raw];
}

$auth = base64_encode("$ADMIN_USER:$ADMIN_PASS");
[$c, $r, $raw] = http('GET', "$API/initSession", ['Authorization' => "Basic $auth"]);
if ($c !== 200) { fwrite(STDERR, "No se pudo iniciar sesión en la API ($c): $raw\n¿Está activa la API en Configuración > General > API?\n"); exit(1); }
$S = ['Session-Token' => $r['session_token']];
// Trabajar en la entidad raíz con todos los permisos del perfil Super-Admin
http('POST', "$API/changeActiveEntities", $S, ['entities_id' => 0, 'is_recursive' => true]);

function api(string $m, string $path, $body = null) {
    global $API, $S;
    [$c, $r, $raw] = http($m, "$API/$path", $S, $body);
    if ($c >= 400) { fwrite(STDERR, "ERROR $m $path ($c): $raw\n"); exit(1); }
    return $r;
}

/** Busca por nombre exacto (y filtros extra); crea si no existe. Devuelve id. */
function asegurar(string $tipo, array $campos, array $clave = ['name'], string $etiqueta = '') {
    $todos = api('GET', "$tipo?range=0-999&expand_dropdowns=false") ?? [];
    foreach ($todos as $fila) {
        $igual = true;
        foreach ($clave as $k) { if ((string)($fila[$k] ?? '') !== (string)($campos[$k] ?? '')) { $igual = false; break; } }
        if ($igual) { printf("  = %-22s %s (id %d)\n", $tipo, $etiqueta ?: ($campos['name'] ?? ''), $fila['id']); return (int)$fila['id']; }
    }
    $r = api('POST', $tipo, ['input' => $campos]);
    $id = (int)($r['id'] ?? 0);
    printf("  + %-22s %s (id %d)\n", $tipo, $etiqueta ?: ($campos['name'] ?? ''), $id);
    return $id;
}

echo "== Categoría ITIL\n";
$catSeg = asegurar('ITILCategory', ['name' => 'Seguridad', 'is_incident' => 1, 'is_request' => 0, 'is_problem' => 1, 'is_change' => 1, 'comment' => 'Categoría raíz de seguridad de la información']);
$catSsh = asegurar('ITILCategory', ['name' => 'Configuración SSH', 'itilcategories_id' => $catSeg, 'is_incident' => 1, 'is_request' => 0, 'is_problem' => 1, 'is_change' => 1,
    'comment' => 'Cambios e incidentes sobre sshd_config (ISO 27001 A.8.9 / A.8.32)'], ['name', 'itilcategories_id']);

$catAud = asegurar('ITILCategory', ['name' => 'Auditoría interna', 'is_incident' => 0, 'is_request' => 0, 'is_problem' => 1, 'is_change' => 1,
    'comment' => 'No conformidades de la auditoría interna (cláusula 9.2 y 10.2) y sus acciones correctivas']);

echo "== Calendario 24x7\n";
$cal = asegurar('Calendar', ['name' => '24x7 NutriAnimales', 'comment' => 'Servicio crítico: SLA corre las 24 horas, todos los días']);
$segs = api('GET', "Calendar/$cal/CalendarSegment") ?? [];
if (count($segs) < 7) {
    for ($d = 0; $d <= 6; $d++) {
        api('POST', 'CalendarSegment', ['input' => ['calendars_id' => $cal, 'day' => $d, 'begin' => '00:00:00', 'end' => '24:00:00']]);
    }
    echo "  + CalendarSegment       7 días 00:00-24:00\n";
}

echo "== SLM y SLA\n";
$slm = asegurar('SLM', ['name' => 'SLM NutriAnimales', 'calendars_id' => $cal, 'use_ticket_calendar' => 0,
    'comment' => 'Niveles de servicio de TI de NutriAnimales S.A.']);
// type: 0 = TTR (tiempo de resolución), 1 = TTO (tiempo de atención)
$SLAS = [
    ['SLA Crítico - resolución 1 hora',   0, 1,  'hour'],
    ['SLA Crítico - atención 15 minutos', 1, 15, 'minute'],
    ['SLA Alto - resolución 4 horas',     0, 4,  'hour'],
    ['SLA Medio - resolución 8 horas',    0, 8,  'hour'],
    ['SLA Bajo - resolución 24 horas',    0, 24, 'hour'],
];
$slaId = [];
foreach ($SLAS as [$nombre, $tipo, $num, $unidad]) {
    $slaId[$nombre] = asegurar('SLA', ['name' => $nombre, 'slms_id' => $slm, 'type' => $tipo, 'number_time' => $num,
        'definition_time' => $unidad, 'calendars_id' => $cal, 'use_ticket_calendar' => 0, 'end_of_working_day' => 0]);
}
$slaTTR = $slaId['SLA Crítico - resolución 1 hora'];
$slaTTO = $slaId['SLA Crítico - atención 15 minutos'];

echo "== Regla de negocio: clasificación + SLA crítico para sshd_config\n";
// Una sola regla (GLPI no encadena la salida de una regla de tickets con la
// siguiente): si el título menciona sshd_config O la categoría ya es
// Configuración SSH -> categoría, SLA crítico (TTR 1 h, TTO 15 min) y
// prioridad mayor. Así N8N no necesita conocer IDs internos de GLPI.
$regla = asegurar('RuleTicket', ['name' => 'NutriAnimales · Incidentes de sshd_config: categoría y SLA crítico', 'sub_type' => 'RuleTicket',
    'match' => 'OR', 'is_active' => 1, 'condition' => 1 /* al crear */, 'entities_id' => 0, 'is_recursive' => 1,
    'description' => 'A.5.26 / ITIL SLA: los incidentes de configuración SSH reciben el SLA crítico de 1 hora'], ['name']);
$crit = api('GET', "RuleTicket/$regla/RuleCriteria") ?? [];
if (!$crit) {
    // condition: 0 = es, 2 = contiene
    api('POST', 'RuleCriteria', ['input' => ['rules_id' => $regla, 'criteria' => 'name', 'condition' => 2, 'pattern' => 'sshd_config']]);
    api('POST', 'RuleCriteria', ['input' => ['rules_id' => $regla, 'criteria' => 'itilcategories_id', 'condition' => 0, 'pattern' => (string)$catSsh]]);
    foreach ([['itilcategories_id', $catSsh], ['slas_id_ttr', $slaTTR], ['slas_id_tto', $slaTTO], ['urgency', 5], ['impact', 5], ['priority', 6]] as [$campo, $valor]) {
        api('POST', 'RuleAction', ['input' => ['rules_id' => $regla, 'action_type' => 'assign', 'field' => $campo, 'value' => (string)$valor]]);
    }
    echo "  + criterios (título contiene sshd_config O categoría Configuración SSH) y 6 acciones\n";
}

echo "== CMDB (A.5.9)\n";
$tipoSrv = asegurar('ComputerType', ['name' => 'Servidor Docker']);
$estado  = asegurar('State', ['name' => 'En producción', 'is_visible_computer' => 1]);
$srv = asegurar('Computer', ['name' => HOST_SERVIDOR, 'computertypes_id' => $tipoSrv, 'states_id' => $estado,
    'serial' => 'NA-SRV-01', 'otherserial' => 'INV-NA-0001', 'contact' => 'Equipo TI NutriAnimales',
    'comment' => "Servidor del stack de NutriAnimales S.A. (Docker Compose).\nProyecto I: PostgreSQL, N8N, pgAdmin, Nginx.\nProyecto II: GLPI y servidor SSH vigilado (sshd_config, alerta C1)."]);
$vmTipo = asegurar('VirtualMachineType', ['name' => 'Contenedor Docker']);
$vmSis  = asegurar('VirtualMachineSystem', ['name' => 'Docker Engine']);
$vmEst  = asegurar('VirtualMachineState', ['name' => 'En ejecución']);
foreach (CONTENEDORES as [$nombre, $imagen, $rol]) {
    asegurar('ItemVirtualMachine', ['itemtype' => 'Computer', 'items_id' => $srv, 'name' => $nombre,
        'virtualmachinetypes_id' => $vmTipo, 'virtualmachinesystems_id' => $vmSis, 'virtualmachinestates_id' => $vmEst,
        'comment' => "Imagen: $imagen\nFunción: $rol"], ['name', 'items_id'], $nombre);
}
$app = asegurar('Appliance', ['name' => 'Stack Docker NutriAnimales', 'states_id' => $estado,
    'comment' => 'Servicio de TI compuesto por los contenedores del stack (docker-compose.yml). Relaciona el servidor con el servicio.']);
$appItems = api('GET', "Appliance/$app/Appliance_Item") ?? [];
$ya = false; foreach ($appItems as $ai) { if ($ai['itemtype'] === 'Computer' && (int)$ai['items_id'] === $srv) { $ya = true; } }
if (!$ya) { api('POST', 'Appliance_Item', ['input' => ['appliances_id' => $app, 'itemtype' => 'Computer', 'items_id' => $srv]]); echo "  + Appliance_Item        servidor vinculado al appliance\n"; }

echo "== Usuarios\n";
$perfiles = [];
foreach (api('GET', 'Profile?range=0-50') as $p) { $perfiles[$p['name']] = (int)$p['id']; }
function usuario(string $login, string $nombre, ?string $pass, string $perfil, string $coment): int {
    global $perfiles;
    $campos = ['name' => $login, 'realname' => $nombre, 'is_active' => 1, 'comment' => $coment,
        '_profiles_id' => $perfiles[$perfil], '_entities_id' => 0, '_is_recursive' => 1];
    if ($pass) { $campos['password'] = $pass; $campos['password2'] = $pass; }
    return asegurar('User', $campos, ['name'], "$login ($perfil)");
}
$uGrupo = usuario('grupo5', 'Grupo 5 Seguridad', $GRUPO_PASS, 'Super-Admin', 'Usuario del grupo para la exposición');
$uAprob = usuario('aprobador.ti', 'Jefatura de TI (aprobador de cambios)', $APROB_PASS, 'Supervisor', 'Aprueba los Changes según la política de control de cambios');
$uN8n   = usuario('n8n-svc', 'Servicio N8N (API)', bin2hex(random_bytes(16)), 'Technician', 'Usuario de servicio de la API REST. Sin acceso interactivo; usa token.');
$grupoTI = asegurar('Group', ['name' => 'Equipo TI NutriAnimales', 'is_assign' => 1, 'is_requester' => 1, 'is_watcher' => 1]);
foreach ([$uGrupo, $uAprob, $uN8n] as $u) {
    $miembros = api('GET', "Group/$grupoTI/Group_User") ?? [];
    $esta = false; foreach ($miembros as $m) { if ((int)$m['users_id'] === $u) { $esta = true; } }
    if (!$esta) { api('POST', 'Group_User', ['input' => ['groups_id' => $grupoTI, 'users_id' => $u]]); }
}

echo "== Token de usuario de n8n-svc\n";
// GLPI 11 guarda los tokens cifrados y la API nunca los devuelve: el script
// genera uno propio, lo guarda y lo muestra UNA sola vez.
function token(): string { return substr(str_replace(['+', '/', '='], '', base64_encode(random_bytes(48))), 0, 40); }
$user = api('GET', "User/$uN8n");
$userToken = '(ya existe: use --regenerar-tokens para crear uno nuevo)';
if (empty($user['api_token_date']) || $REGENERAR) {
    $userToken = token();
    api('PUT', "User/$uN8n", ['input' => ['id' => $uN8n, 'api_token' => $userToken, 'api_token_date' => date('Y-m-d H:i:s')]]);
    echo "  + api_token generado\n";
}

echo "== Cliente de API para N8N\n";
// 172.28.0.0 - 172.28.255.255 (red Docker del stack)
$cli = asegurar('APIClient', ['name' => 'N8N NutriAnimales', 'is_active' => 1,
    'ipv4_range_start' => ip2long('172.28.0.0'), 'ipv4_range_end' => ip2long('172.28.255.255'),
    'dolog_method' => 2 /* historial */, 'comment' => 'Solo la red interna de Docker. Lo usa el flujo 04_glpi_sshd de N8N.']);
$cliData = api('GET', "APIClient/$cli");
$appToken = '(ya existe: use --regenerar-tokens para crear uno nuevo)';
if (empty($cliData['app_token_date']) || $REGENERAR) {
    $appToken = token();
    api('PUT', "APIClient/$cli", ['input' => ['id' => $cli, 'app_token' => $appToken, 'app_token_date' => date('Y-m-d H:i:s')]]);
    echo "  + app_token generado\n";
}

http('GET', "$API/killSession", $S);

echo "\n=====================================================================\n";
echo " Listo. IDs para N8N (nodo \"Config GLPI\" del flujo):\n";
printf("   servidor_id=%d  categoria_id=%d  sla_ttr_id=%d  grupo_ti_id=%d\n", $srv, $catSsh, $slaTTR, $grupoTI);
echo "\n Copiar en .env (y en la credencial \"GLPI API NutriAnimales\" de N8N):\n";
echo "   GLPI_APP_TOKEN=$appToken\n";
echo "   GLPI_USER_TOKEN=$userToken\n";
echo "=====================================================================\n";
echo "IDS_JSON=" . json_encode(['servidor_id' => $srv, 'categoria_id' => $catSsh, 'sla_ttr_id' => $slaTTR, 'grupo_ti_id' => $grupoTI]) . "\n";
