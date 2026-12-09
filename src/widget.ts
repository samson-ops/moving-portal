// The quote widget used on shipguy.com, pointed at one partner's CRM lead source.
import { config } from './config.js';

export function widgetSrc(widgetKey: string) {
  const u = new URL(config.widgetUrl());
  u.searchParams.set('theme', config.widgetTheme());
  u.searchParams.set('api_base', config.widgetApiBase());
  u.searchParams.set('api_key', widgetKey);
  return u.toString();
}

/** The key a partner quotes on: its own, else the shared one. */
export const keyFor = (p: { widget_key: string | null }) => p.widget_key || config.widgetDefaultKey() || null;

export const widgetOrigin = () => new URL(config.widgetUrl()).origin;

/** The page's normal policy, plus the widget's frame and our own resize script. */
export const quotePageCsp = () =>
  `default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; script-src 'self'; connect-src 'self'; frame-src ${widgetOrigin()}; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`;
