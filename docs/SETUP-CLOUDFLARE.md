# Poner el servidor de Kalk en internet (Cloudflare)

Guía para vos, paso a paso. Nada de esto lo puede hacer un agente: son tus cuentas. Todo es gratis salvo el dominio. Los
nombres de los menús de Cloudflare cambian seguido: si algo no aparece igual, buscalo por el nombre en negrita.

Cuando termines los pasos 1 a 4, el servidor se despliega solo con cada merge a `main`. El paso 5 (dominio) hace falta
recién para mandar emails de verdad; mientras tanto podés probar con el **modo prueba**.

## 1 · Crear la cuenta de Cloudflare

1. Entrá a <https://dash.cloudflare.com/sign-up> y creá la cuenta con tu email. Plan **Free**.
2. Confirmá el email que te mandan.
3. En el panel, a la derecha de la pantalla de inicio (o en **Workers & Pages → Overview**), copiá el **Account ID**. Lo vas
   a usar en el paso 4.
4. Elegí el subdominio de workers.dev (sin él no se puede publicar el servidor): abrí
   `https://dash.cloudflare.com/<Account ID>/workers/onboarding` o **Workers & Pages → Subdomain**. El de Kalk es
   `kalk-putallaz.workers.dev`: el servidor de pruebas queda en `https://kalk-api-test.kalk-putallaz.workers.dev`.

## 2 · Crear la base de datos (D1)

1. En el panel: **Storage & Databases → D1 SQL Database → Create database**.
2. Creá dos: `kalk-test` (el entorno de pruebas, el que usás primero) y `kalk-prod` (producción). Ubicación: dejá la
   automática.
3. Abrí cada base y copiá su **Database ID**.
4. Pasale los dos ids y tu email al orquestador (o editalos vos) en `apps/api/wrangler.jsonc`: `<D1_DATABASE_ID_TEST>`,
   `<D1_DATABASE_ID_PROD>` y `<OWNER_EMAIL>` (el email que recibe el código en modo prueba). No son secretos.

## 3 · Crear un token de API con los permisos justos

1. Arriba a la derecha: tu perfil → **My Profile → API Tokens → Create Token → Create Custom Token**.
2. Nombre: `kalk-github-deploy`.
3. Permisos (solo estos):
   - **Account → Workers Scripts → Edit**
   - **Account → D1 → Edit**
4. **Account Resources:** Include → tu cuenta. **Zone Resources:** ninguno.
5. **Continue to summary → Create Token** y copiá el token. Se ve una sola vez.

## 4 · Cargar los secretos en GitHub

En el repo: **Settings → Secrets and variables → Actions → New repository secret**:

| Nombre                  | Valor                                                                                                                                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | el token del paso 3                                                                                                                                                                                                 |
| `CLOUDFLARE_ACCOUNT_ID` | el Account ID del paso 1                                                                                                                                                                                            |
| `AUTH_SECRET`           | una clave larga al azar: generá una contraseña de 40 caracteres con el generador de contraseñas del iPhone o de tu gestor de contraseñas, y pegala acá. Firma los códigos y las sesiones; no la tenés que recordar. |

Con los tres cargados (y los ids del paso 2 en el repo), el workflow **Deploy API** se activa solo: en cada merge a `main`
aplica las migraciones de la base y publica el servidor en el entorno de **pruebas**. Producción se publica a mano:
**Actions → Deploy API → Run workflow → production**. Si falta algo, el workflow termina en verde sin hacer nada y lo
dice en el resumen.

## 5 · El dominio `kalk.com.ar` y los emails

**Sin dominio (Expo Go, hoy):** el entorno `test` usa el **modo prueba**: para los emails de `TEST_EMAILS`, el código
aparece en la app con la marca "Modo prueba" y no se manda ningún email. En producción es imposible: el servidor no
arranca con esa combinación.

**5.1 · El dominio en Cloudflare** (si ya lo hiciste, solo revisá que diga _Active_)

1. Cloudflare: **Add a domain** → `kalk.com.ar` → plan **Free**. Al final te muestra **dos nameservers**
   (`algo.ns.cloudflare.com`).
2. NIC Argentina (<https://nic.ar>, entrás con tu clave fiscal): **Mis dominios → kalk.com.ar → Delegaciones** → borrá
   las que haya y cargá los dos nameservers de Cloudflare → Guardar.
3. Esperá a que Cloudflare marque el dominio como **Active** (puede tardar de minutos a 24 h; te avisa por email). En
   NIC Argentina no hace falta nada más: todos los registros (DNS, emails) se manejan en Cloudflare.

**5.2 · Recibir emails en el dominio (para el contacto de la política)**

1. Cloudflare → `kalk.com.ar` → **Email → Email Routing → Get started / Enable**. Te ofrece agregar los registros
   **MX** y **SPF** (`TXT v=spf1 include:_spf.mx.cloudflare.net ~all`) y uno **DKIM**: aceptá (**Add records**).
2. **Destination addresses → Add destination address** → tu Gmail. Tocá el link del email que te llega.
3. **Routing rules → Create address** → `privacidad` → acción _Send to an email_ → tu Gmail. Desde ahí, lo que llegue a
   `privacidad@kalk.com.ar` te cae en Gmail, y tu Gmail no queda publicado.

**5.3 · Mandar el código desde `codigo@kalk.com.ar`**

1. Cloudflare → `kalk.com.ar` → **Email → Email Sending** (en algunos paneles se llama **Email Service**) →
   **Onboard domain / Enable sending** para `kalk.com.ar`.
2. Te muestra los registros que necesita (DKIM y los de rebotes, a veces en un subdominio): **Add records**. Revisá en
   **DNS → Records** que quede **un solo** registro SPF en `kalk.com.ar` (si hay dos `v=spf1`, avisale al orquestador
   antes de borrar nada) y que estén los DKIM.
3. Agregá un registro DMARC si Cloudflare no lo puso: **DNS → Add record** → tipo `TXT`, nombre `_dmarc`, contenido
   `v=DMARC1; p=none;`. Ayuda a que Gmail e iCloud no lo manden a spam.
4. El remitente ya está configurado: `EMAIL_FROM = "Kalk <codigo@kalk.com.ar>"` en producción
   (`apps/api/wrangler.jsonc`). No hace falta una casilla `codigo@`: solo se usa para mandar.

**5.4 · A quién le llega el código (plan Free)**

- Siempre llega a las **direcciones verificadas** de la cuenta (hasta 200): **Email Routing → Destination addresses →
  Add destination address** con el email de cada tester. A cada uno le llega un email de Cloudflare con un link: lo
  toca una vez y listo. Para la beta (3 o 4 amigos y un profe) alcanza.
- Cloudflare anunció que, con el dominio de envío activado (5.3), el plan Free también puede mandar a cualquier email.
  Para saberlo, pedí un código con un email **no** verificado: si llega, no hace falta verificar a nadie.
  **Probado el 2026-12-11: en esta cuenta no llega** a un email sin verificar, así que hay que verificar a cada tester.
- **Con Workers Paid** (USD 5 por mes) se manda a cualquier email sin verificar, con una cuota mensual incluida. No cambia
  nada del código ni de la configuración.

## 6 · Las direcciones del servidor y del sitio

El token de GitHub no tiene permisos sobre el dominio (a propósito), así que los dominios se agregan en el panel. Para
cada uno: **Workers & Pages → el Worker → Settings → Domains & Routes → Add → Custom domain** → escribí la dirección →
**Add domain**. Cloudflare crea el registro DNS y el certificado solo (tarda unos minutos).

| Worker                | Dirección              | Cuándo                                                      |
| --------------------- | ---------------------- | ----------------------------------------------------------- |
| `kalk-api-production` | `api.kalk.com.ar`      | después del primer deploy a producción (paso 7)             |
| `kalk-api-test`       | `api-test.kalk.com.ar` | cuando quieras; avisale al orquestador para pasar Expo Go   |
| `kalk-site`           | `kalk.com.ar`          | cuando apruebes la política de privacidad y esté desplegada |

Las direcciones `…workers.dev` siguen andando: Expo Go usa la de pruebas hasta que el orquestador la cambie.

**Si después pasás a `kalk.fit`:** se agregan los mismos custom domains con `kalk.fit`, se cambian las variables
(`EMAIL_FROM` y `CONTACT_EMAIL` en los `wrangler.jsonc`, `EXPO_PUBLIC_API_URL` y `EXPO_PUBLIC_SITE_URL` en `eas.json` y
en el workflow de EAS Update) y `kalk.com.ar` redirige con **Rules → Redirect Rules** (gratis). El código no cambia.

## 7 · Producción

**Actions → Deploy API → Run workflow → environment: production → Run workflow.** Aplica las migraciones en `kalk-prod`,
publica `kalk-api-production` y carga `AUTH_SECRET`. En producción el modo prueba no existe: el código siempre va por
email.

## Qué no tenés que hacer

- No subas ningún token ni secreto al repo: van solo en GitHub y en `wrangler secret`.
- No hace falta tocar código: lo que dependa del dominio son variables que cambia el orquestador.
