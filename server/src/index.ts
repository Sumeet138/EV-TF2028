// One server: built client + a small read-only API. Data comes through a Store (store.ts): JSON files today,
// a SQL database later without touching the routes.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { decisions } from './ai/route.js';
import { openDb, sqliteStore } from './db/sqlite.js';
import { isDataset, type Store } from './store.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(here, '../../client/dist');
const PORT = Number(process.env.PORT) || 5050;
// Basemap tiles: Esri Light Gray (default) and Esri World Imagery (satellite toggle), both keyless.
const TILES = ['https://server.arcgisonline.com'];

// The store: SQLite, filled by `npm run seed` from the pipeline export. jsonStore (store.ts) reads the files directly
// and is what the seed checks the database against.
const store: Store = sqliteStore(openDb());

const app = express();
app.disable('x-powered-by');
app.use(compression({ filter: (req, res) => !res.getHeader('Content-Type')?.toString().startsWith('text/event-stream') && compression.filter(req, res) })); // SSE must not be buffered
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"], // MapLibre sets inline styles
        imgSrc: ["'self'", 'data:', 'blob:', ...TILES],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'", ...TILES],
        workerSrc: ["'self'", 'blob:'], // MapLibre workers
        childSrc: ["'self'", 'blob:'],
        objectSrc: ["'none'"],
        upgradeInsecureRequests: null, // plain http on localhost
      },
    },
  }),
);

const api = express.Router();
// Same-origin by default. Set CORS_ORIGIN (comma-separated) when the client is hosted elsewhere.
if (process.env.CORS_ORIGIN) api.use(cors({ origin: process.env.CORS_ORIGIN.split(','), methods: ['GET', 'POST'] }));
app.set('trust proxy', 'loopback'); // req.ip for the rate limit, behind a local proxy only
api.use(decisions(store));
const notFound = (res: express.Response, what: string) => res.status(404).json({ error: `${what} not found` });

const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

api.get('/health', async (_req, res) => {
  const [districts, meta] = await Promise.all([store.districts(), store.meta()]);
  res.json({ status: 'ok', districts: districts.length, generatedAt: meta.generatedAt });
});
api.get('/national', async (_req, res) => res.json(await store.national()));
api.get('/states', async (_req, res) => res.json(await store.states()));
api.get('/states/:name', async (req, res) => {
  const s = await store.state(req.params.name);
  if (!s) return notFound(res, `State "${req.params.name}"`);
  res.json(s);
});
api.get('/districts', async (req, res) => res.json(await store.districts({ state: str(req.query.state), band: str(req.query.band) })));
api.get('/districts/:id', async (req, res) => {
  const d = await store.district(req.params.id);
  if (!d) return notFound(res, `District "${req.params.id}"`);
  res.json(d);
});
api.get('/chargers', async (req, res) => res.json(await store.chargers({ state: str(req.query.state), districtId: str(req.query.districtId) })));
api.get('/corridors', async (_req, res) => res.json(await store.corridors()));
api.get('/sites', async (req, res) => res.json(await store.sites(str(req.query.districtId))));
api.get('/meta', async (_req, res) => res.json(await store.meta()));
// Whole datasets by name, as the client loads them (client/src/lib/source.ts with VITE_DATA_SOURCE=api).
api.get('/datasets/:name', async (req, res) => {
  if (!isDataset(req.params.name)) return notFound(res, `Dataset "${req.params.name}"`);
  res.json(await store.dataset(req.params.name));
});
api.use((req, res) => notFound(res, `Route ${req.originalUrl}`));
app.use('/api', api);

// Built client (present after `npm run build`). The SPA uses path routes, so index.html answers every other path.
if (fs.existsSync(DIST)) {
  app.use(express.static(DIST));
  app.get('/{*splat}', (_req, res) => res.sendFile(path.join(DIST, 'index.html')));
}

// Last: one JSON shape for anything that throws. Details go to the log, never to the client.
app.use(((err, _req, res, next) => {
  if (res.headersSent) return next(err);
  const status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
  if (status >= 500) console.error('unhandled:', err);
  res.status(status).json({ error: status >= 500 ? 'Internal error' : 'Bad request' });
}) as express.ErrorRequestHandler);

app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
