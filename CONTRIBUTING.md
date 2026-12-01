# Convención de trabajo

## Una operación = un commit

Cada cambio en el proyecto se registra como un commit independiente: un servicio añadido al compose, un nodo del flujo de N8N, una configuración en GLPI documentada, un documento redactado, una captura de evidencia.

Formato del mensaje (Conventional Commits, en español):

```
<tipo>(<alcance>): <qué se hizo>

<por qué / detalle opcional>
```

| Tipo | Uso |
|---|---|
| `feat` | Funcionalidad nueva (servicio, nodo, alerta, script) |
| `fix` | Corrección |
| `docs` | Documentos SGSI, informe, README |
| `config` | Configuración de GLPI, SLA, CMDB, `.env.example` |
| `evidence` | Capturas o exportaciones para el informe |
| `chore` | Mantenimiento del repositorio |

Alcances sugeridos: `glpi`, `n8n`, `telegram`, `script`, `cmdb`, `sla`, `sgsi`, `soa`, `auditoria`, `informe`.

Ejemplos:

```
feat(script): calcular SHA-256 de sshd_config y enviar JSON al webhook
config(sla): definir SLA crítico de 1 hora
evidence(caso): captura de alerta C1 en Telegram 10:04
```

## Reglas

- Nunca versionar `.env` ni tokens (API de GLPI, bot de Telegram).
- Exportar el flujo de N8N **sin credenciales** antes de hacer commit.
- Los cambios hechos en la interfaz de GLPI se documentan con una nota en `CHANGELOG.md` y, si aplica, una captura en `evidencias_p2/` (la carpeta `evidencias/` del P-I la generan los scripts y no se versiona).
- Nombre de capturas: `AAAAMMDD-HHMM_<paso>_<descripcion>.png`.
