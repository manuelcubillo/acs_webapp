# Resumen ejecutivo — riesgos de la rama `audit-remediation`

**Fecha del análisis**: 2026-09-20
**Rama**: `audit-remediation`
**Anclado en**: `70b14cc` (HEAD en el momento del análisis), 46 commits sobre `main`
**Alcance**: los 46 commits de la rama, código y documentación. Sólo se reportan los cambios que pueden provocar fallos o que exigen una decisión; lo verificado como correcto no aparece.

> Hay un addendum al final con lo que ha cambiado después del análisis (`70b14cc..d26bbbe`).

## Verificación ejecutada

- `tsc --noEmit` limpio
- 598 tests unitarios y 253 de integración en verde
- `pnpm docs:check` 0 fail / 30 warn
- `pnpm dal:check` 0 warn, 3 allowed
- ESLint: 10 errores, **todos preexistentes** en ficheros que esta rama no toca

---

## 🔴 ALTA — 1. La API externa `/api/cards/*` queda apagada en producción

`d887f43` · `src/lib/api/auth.ts:180`

`getTenantFromHeader()` lanza `NotFoundError` cuando `NODE_ENV === "production"`. Todas las llamadas externas a `GET /api/cards/[code]` y `POST /api/cards/[code]/actions/[id]/execute` devolverán **404** en cuanto se despliegue, sin excepción ni flag de escape.

- Verificado: **no hay consumidor interno** — ninguna página, acción ni hook del repo llama a esa ruta. El impacto es exclusivamente para dispositivos/integraciones externas (lectores, kioscos) que la usen hoy contra producción.
- También afecta a una build local de producción (`pnpm build && pnpm start`). `pnpm dev:prod` NO se ve afectado (`next dev` fuerza `NODE_ENV=development`).
- La única salida es el item abierto «API keys por tenant», que requiere diseño + ADR. No hay fecha.
- Residuo: el docblock de `src/app/api/cards/[code]/route.ts` sigue documentando `200/401/403/404` sin mencionar el apagado, y 3 documentos más lo presentan como vía viva (ya registrado en `OPEN.md`).

**Acción**: confirmar si algún dispositivo de Veredillas consume esa API en producción antes de mergear. Si lo hace, las API keys son un prerrequisito del despliegue, no un seguimiento posterior.

## 🟠 MEDIA-ALTA — 2. `executeAction` cambia de semántica: la acción debe ser del tipo del carnet

`d14e694` · `src/lib/dal/actions.ts:505`

Se añadió `eq(actionDefinitions.cardTypeId, cardRow.cardTypeId)`. Un `actionDefinitionId` de **otro tipo de carnet del mismo tenant** que antes se ejecutaba, ahora falla como «no encontrado».

- Verificado: ningún flujo actual lo hace (dashboard, detalle, resume de auto-acciones y ruta externa pasan siempre acciones del propio tipo; la estrategia de invitaciones opera sólo sobre el carnet escaneado). Los 4 tests de aislamiento nuevos lo cubren.
- El reordenado sí es una mejora real: ahora el carnet se carga **antes** de leer o escribir el valor del campo, así que un id ajeno ya no produce escritura parcial.

**Riesgo**: es un cambio semántico en el corazón del escaneo. Si existe alguna configuración de datos que reutilice acciones entre tipos, dejará de funcionar en silencio (aparece como «acción no encontrada»).

## 🟠 MEDIA — 3. Las filas `is_system` pasan a ser inmutables desde el DAL

`2fd3078` (campos) y `f74d2da` (acciones)

`updateFieldDefinition`, `deactivateFieldDefinition`, `updateActionDefinition` y `deactivateActionDefinition` ahora lanzan `ForbiddenOperationError` si la fila tiene `is_system = true`.

- Verificado seguro hoy: el aprovisionamiento de presencia (`src/lib/server/presence/provisioning.ts`) trabaja con SQL crudo en un solo CTE, no pasa por el DAL; y el asistente de tipos de carnet filtra con `excludeSystemFields` / `excludeSystemActions` antes de construir los borradores, así que nunca envía ids de sistema.
- **El riesgo es futuro**: cualquier script de mantenimiento o código nuevo que intente reparar el campo/acción de presencia vía DAL fallará. Tenerlo presente si algún día hay que corregir presencia a mano.

## 🟠 MEDIA — 4. El hook pre-push bloqueará los pushes en el próximo «update context»

`5cbb308`, `728640e` · `.githooks/pre-push` + `scripts/docs-check.baseline`

El hook está **activo en este clon** (`core.hooksPath=.githooks`) y aborta el push si `docs-check.sh` falla. El ratchet de tamaño (C3) está fijado **al byte exacto** del contenido actual en 10 de los documentos:

| Documento | Margen |
| --- | --- |
| actions, auth-tenants, card-designs, cards, dashboard, fields, history, infrastructure, presence, validations | **0 bytes** |
| `foundation/*` (conjunto) | **0 bytes** |
| card-snapshots / lifecycle / card-types / photos / scanning | 6217 / 4981 / 2559 / 1905 / **876** |

Añadir una sola línea de «Recent changes» a cualquiera de los diez — que es exactamente lo que manda el UPDATE-PROTOCOL al cerrar una tarea — hace fallar `docs:check` y **bloquea `git push`** hasta recortar texto o subir el baseline a mano.  `scanning.md` está a 876 bytes de lo mismo.

**Acción sugerida**: dar holgura a esas entradas (p. ej. +2 KB) o el flujo normal quedará bloqueado desde la primera tarea.

## 🟡 BAJA-MEDIA — 5. `linkDesignToCardType`: el pre-check se hizo por tenant, el índice único no lo es

`96a4cf2` · `src/lib/dal/card-designs.ts:325`

Se añadió `eq(cardTypeDesigns.tenantId, tenantId)` a la comprobación de «ya existe un diseño de este tipo», pero la restricción de BD `card_type_designs_type_kind_unique` es sobre `(card_type_id, kind)` **sin tenant**. Si existiera una fila cruzada anterior a la corrección, el pre-check no la vería y el `INSERT` reventaría con una violación de unicidad de Postgres cruda en lugar del `ValidationError` con mensaje entendible.

Sólo se manifiesta con datos sucios preexistentes. Comprobada la BD local: **0 filas cruzadas**. Producción sin comprobar.

## 🟡 BAJA — 6. Código borrado: verificado sin uso, pero deja un escritor sin proteger

`5a83b32` (W-31) y `450f2db` (W-21)

Borrados y **verificados sin ninguna llamada** en `src/` ni `scripts/` (confirmado además por `tsc` limpio):

- `setFieldValue`, `getFieldValues`, `deleteFieldValues`, `fieldValueExists` (`src/lib/dal/field-values.ts`)
- `getRawScanValidationsByCardType` (`src/lib/dal/scan-validations.ts`)
- 5 Server Actions de tenants (`createTenantAction`, `getTenantAction`, `listTenantsAction`, `updateTenantAction`, `deleteTenantAction`) — estas eran un agujero real: sólo pedían `requireAuth()`, es decir, cualquier usuario logueado podía listar, renombrar o borrar cualquier tenant. Borrado correcto.

**El matiz**: con las copias del DAL eliminadas, `src/lib/action-strategies/context.ts` queda como **único punto que escribe `field_values` sin comprobación de tenant** (`setFieldValue`, `getFieldType`, `readField` resuelven el campo por id suelto). Hoy es seguro porque los ids de la estrategia de invitaciones son constantes en código, pero `dal:check` sólo escanea `src/lib/dal/*.ts`, así que **ese fichero es invisible al verificador**. Una estrategia futura que tome un id de campo desde datos no sería detectada.

## 🟡 BAJA — 7. Huecos deliberados que quedan en la allowlist

`scripts/dal-tenant-check.allow`

`addFieldDefinition`, `reorderFieldDefinitions` y `getAutoExecuteActions` siguen **sin parámetro `tenantId`**: son seguros «por llamador», no por construcción. Concretamente, `addFieldDefinition` ahora lee las posiciones con una consulta inline **sin filtro de tenant** y confía en que `addFieldDefinitionAction` haya hecho antes `getCardTypeById(cardTypeId, tenantId)`. Verificado que hoy es cierto en todos los llamadores, pero es la única pieza del conjunto que depende de una convención en lugar de un predicado.

## 🟡 BAJA — 8. Lo que la rama NO arregla (y conviene tener en el radar)

- **W-22 quedó bloqueado**: Better Auth sigue aceptando `tenantId` del cliente en `POST /api/auth/update-user` (falta `input: false`). Mitigado — los guards revalidan la pertenencia contra `tenant_members`, así que sólo permite saltar a tenants de los que ya se es miembro activo — pero es el único punto donde el cliente toca el claim de tenant. Se bloqueó porque `input:false` también rompería la escritura del onboarding. *(Cerrado después del análisis; ver addendum.)*
- **Sin detección ni limpieza de datos previos.** Las correcciones asumen una base limpia. Hay un efecto secundario concreto: si en producción existiera un carnet apuntando a un tipo de **otro** tenant, `getFieldDefinitionsByCardType(cardTypeId, tenantId)` ahora devuelve `[]` y ese carnet se mostraría **sin ningún campo** en lugar de con sus valores. La BD local está limpia (0 filas cruzadas en las 5 tablas comprobadas); producción sin verificar.

Query de verificación para lanzar contra producción en solo lectura antes de desplegar:

```sql
select 'cards_con_tipo_de_otro_tenant', count(*) from cards c
  join card_types ct on ct.id = c.card_type_id where ct.tenant_id <> c.tenant_id
union all select 'design_links', count(*) from card_type_designs d
  join card_types ct on ct.id = d.card_type_id where ct.tenant_id <> d.tenant_id
union all select 'summary_fields', count(*) from card_type_summary_fields s
  join card_types ct on ct.id = s.card_type_id where ct.tenant_id <> s.tenant_id
union all select 'active_zone_fields', count(*) from card_type_active_zone_fields z
  join card_types ct on ct.id = z.card_type_id where ct.tenant_id <> z.tenant_id
union all select 'action_logs', count(*) from action_logs al
  join cards c on c.id = al.card_id where c.tenant_id <> al.tenant_id;
```

---

## Lo revisado y correcto (sin acción)

Las 8 correcciones de scoping por tenant (W-24 a W-31) son consistentes: predicado `EXISTS` sobre `card_types.tenant_id` aplicado igual en el `SELECT` previo y en el `UPDATE`/`DELETE`, con 8 ficheros de tests de aislamiento nuevos que pasan. W-32 (redacción de claves de foto en el detalle de carnet) es correcto: `PhotoRenderer` recibe `cardCode` + `fieldDefinitionId`, así que sirve la foto por la ruta estable y el valor booleano le basta como señal de presencia — la foto se sigue viendo. La documentación (W-03 a W-20, W-34) contrastada contra el código y exacta.

---

## Addendum — estado a 2026-09-22 (`70b14cc..d26bbbe`)

Cuatro commits posteriores al análisis. Efecto sobre este informe:

- **Punto 8, primer bullet: cerrado.** `b58bc93` añade `input: false` al campo `tenantId` en `src/lib/auth.ts`, y `createTenantWithMasterAction` deja de pasar por `auth.api.updateUser()` para escribir la columna `user.tenant_id` directamente — que era justo el conflicto que había bloqueado W-22. Cubierto por `src/lib/__tests__/tenant-claim.integration.test.ts`. La constraint #1 de `04-constraints.md` ya lo recoge.
- **Punto 4: sigue vigente, con cifras nuevas.** `scripts/docs-check.baseline` se ha reajustado (`auth-tenants` 18710 → 18810, `infrastructure` 27855 → 27662, `foundation/*` 28391 → 29165) y **cada ajuste vuelve a dejar el margen en 0 bytes**. A 2026-09-22 siguen a margen 0: actions, auth-tenants, card-designs, cards, dashboard, fields, history, infrastructure, presence, validations y `foundation/*`; `scanning.md` sigue a 876 bytes del tope. El patrón confirma el diagnóstico: el ratchet se vuelve a clavar en el tamaño exacto en cada edición.
- **Sin efecto sobre los puntos 1, 2, 3, 5, 6 y 7**: ninguno de los cuatro commits toca el DAL, `src/lib/api/auth.ts` ni las rutas de la API externa.
- Nota de contexto no cubierta por el análisis original: existe ahora `src/proxy.ts` (fichero de middleware renombrado en Next 16), que sólo redirige a `/login` las peticiones sin cookie a `/dashboard/:path*`; documentado en el ADR `2026-09-22-proxy-cookie-redirect.md`. No altera ninguno de los hallazgos anteriores, pero invalida la frase «no middleware» de las notas antiguas.
