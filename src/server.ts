import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import { readFileSync } from 'node:fs';
import { config } from './config.js';
import { LOGO_URL } from './web/html.js';
import { checkKey } from './crypto.js';
import { loadUser, sameOrigin } from './web/auth.js';
import { sessionRoutes } from './web/session-routes.js';
import { signup } from './web/signup-routes.js';
import { partner } from './web/partner-routes.js';
import { team } from './web/team-routes.js';
import { quoteApi } from './web/quote-api-routes.js';
import { fees } from './web/fee-routes.js';
import { share } from './web/share-routes.js';
import { w9 } from './web/w9-routes.js';
import { startAlerts } from './alerts.js';
import { admin } from './web/admin-routes.js';

export function createApp() {
  checkKey();
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.set('X-Frame-Options', 'DENY');
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'same-origin');
    res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    // No scripts at all; inline styles only for the page's own stylesheet. The quote page widens this for the widget.
    res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    if (config.cookieSecure()) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });
  app.use((req, res, next) => {
    if (config.cookieSecure() && req.get('x-forwarded-proto') === 'http') return res.redirect(301, `https://${req.get('host')}${req.originalUrl}`);
    next();
  });
  const logo = readFileSync(new URL('./web/assets/ship-guy-logo.png', import.meta.url));
  app.get(LOGO_URL, (_req, res) => {
    res.set('Cache-Control', 'public, max-age=86400');
    res.type('png').send(logo);
  });
  for (const f of ['widget-resize.js', 'quote.js']) {
    const js = readFileSync(new URL(`./web/assets/${f}`, import.meta.url));
    app.get(`/assets/${f}`, (_req, res) => {
      res.set('Cache-Control', 'public, max-age=300');
      res.type('js').send(js);
    });
  }
  app.get('/healthz', (_req, res) => {
    res.send('ok');
  });
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use('/quote/api', express.json({ limit: '20kb' }));
  app.use('/q', express.json({ limit: '20kb' }));
  app.use(cookieParser());
  app.use(sameOrigin);
  app.use(loadUser);
  app.use(sessionRoutes);
  app.use(signup);
  app.use(share);
  app.use(w9);
  app.use(fees);
  app.use('/admin', admin);
  app.use(quoteApi);
  app.use(team);
  app.use(partner);
  app.use((_req, res) => {
    res.status(404).send('Not found');
  });
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[web]', err);
    res.status(500).send('Something went wrong. It has been logged.');
  });
  return app;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createApp().listen(config.port(), () => console.log(`[moving-portal] listening on :${config.port()}`));
  startAlerts();
}
