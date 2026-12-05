# Mangora Public API Worker

Cloudflare Worker ligero para **Mangora Web** (`docs/mangora-web/`). Actúa como puente CORS, caché en *edge* y proxy de imágenes seguro para los 7 proveedores públicos (`InManga`, `MangaOni`, `LeerCapítulo`, `MangaDex`, `WeebCentral`, `MangaPill` y `Comizy`), conservando además las rutas legadas de MangaOni (`/updates`, `/search`, `/series`, `/chapter`).

## Desarrollo local

Desde `apps/mangora/`:

```powershell
npm run dev:web
```

El middleware de Vite sirve este mismo worker bajo `./api/mangaoni/` (incluyendo `./api/mangaoni/v1/*`).

## Despliegue en Cloudflare Workers (plan gratuito)

Desde `apps/mangora/worker/`:

```powershell
npx wrangler login
npx wrangler deploy
```

Tras desplegar, `DEFAULT_PUBLIC_API` en `apps/mangora/src/web/catalog.ts` ya apunta por defecto a la URL desplegada (`https://mangora-public-api.tomahawk1103.workers.dev/`). Si despliegas en otro subdominio, configura `apps/mangora/.env.production` (o variable de entorno en build):

```env
VITE_MANGORA_API_URL=https://mangora-public-api.tomahawk1103.workers.dev/
```

Y recompila la web pública hacia `docs/mangora-web/`:

```powershell
npm --prefix apps/mangora run build:web
```

## Despliegue en Vercel (espejo fuera de Cloudflare)

Para evitar bloqueos de IPs de Cloudflare en España (LaLigaGate), el mismo backend es compatible con **Vercel** (`*.vercel.app`) mediante funciones Web Standard en `api/index.ts`:

- Repositorio: `tomahawk1103/manga-tui`
- Rama: `MANGORA`
- Root Directory: `apps/mangora/worker`
- Framework Preset: `Other`
- Healthcheck: `GET /` o `GET /v1/health`

Puedes configurar la URL primaria y los espejos de respaldo en build con `VITE_MANGORA_API_URL` y `VITE_MANGORA_FALLBACK_API_URLS` (separados por comas), o probar un endpoint al vuelo en el navegador con `?api=https://tu-proyecto.vercel.app/` (`?api=reset` para limpiar).

Por defecto, `apps/mangora/src/web/publicApi.ts` ya usa `https://mangora-api.vercel.app/` como API pública primaria y `https://mangora-public-api.tomahawk1103.workers.dev/` como respaldo automático.
