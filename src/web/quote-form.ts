// The portal's own quote form: Ship Guy styled, three steps, live price from the same pricing service as shipguy.com.
// Works with the browser script /assets/quote.js; the server does every call to the pricing service.
import { html, raw, type Raw } from './html.js';
import { icon } from './icons.js';
import { ROUTE } from './art.js';

const TIMEFRAMES: [string, string][] = [
  ['asap', 'As soon as possible'],
  ['within_1_week', 'Within 1 week'],
  ['within_2_weeks', 'Within 2 weeks'],
  ['beyond_2_weeks', 'More than 2 weeks'],
];

const opt = (name: string, value: string, title: string, sub: string, checked = false) =>
  html`<label class="qf-opt"><input type="radio" name="${name}" value="${value}"${checked ? raw(' checked') : ''}><span><b>${title}</b><small>${sub}</small></span></label>`;

/** apiBase: where the form's calls go (/quote/api, with ?partner= for an admin). */
export function quoteForm(opts: {
  apiQuery?: string;
  partnerName?: string;
  contact?: { name?: string; phone?: string; email?: string };
  /** A moving company's public quote page: no contact details asked, the mover books it. */
  public?: { api: string; mover: string; bookNote: string };
}): Raw {
  const ct = opts.contact ?? {};
  const pub = opts.public;
  return html`<div class="qf" id="qf" data-q="${opts.apiQuery ?? ''}"${pub ? html` data-api="${pub.api}" data-public="1" data-public-note="${pub.bookNote}"` : ''}>
<div class="qf-head"><div><b>Instant car shipping quote</b><span>${pub ? html`Live pricing from Ship Guy for ${pub.mover} customers` : html`Live pricing from Ship Guy${opts.partnerName ? html` · credited to ${opts.partnerName}` : ''}`}</span></div><span class="live">Live pricing</span></div>
<ol class="qf-steps"><li class="on" data-s="0"><i>1</i>Route</li><li data-s="1"><i>2</i>Vehicle</li><li data-s="2"><i>3</i>${pub ? 'Your price' : 'Your details'}</li></ol>
<form id="qf-form" novalidate>
<section class="qf-panel on" data-p="0">
<div class="qf-two"><div class="qf-field"><label for="qf-from">Pickup ZIP</label><div class="qf-inp">${icon('home', 18)}<input id="qf-from" name="origin_zip" inputmode="numeric" maxlength="5" placeholder="e.g. 33101" required data-zip></div></div>
<div class="qf-field"><label for="qf-to">Delivery ZIP</label><div class="qf-inp">${icon('arrow', 18)}<input id="qf-to" name="destination_zip" inputmode="numeric" maxlength="5" placeholder="e.g. 10001" required data-zip></div></div></div>
<div class="qf-two"><div class="qf-field" id="qf-tf-field"><label for="qf-tf">Pickup timeframe</label><div class="qf-inp">${icon('clock', 18)}<select id="qf-tf" name="timeframe">${TIMEFRAMES.map(([v, l]) => html`<option value="${v}">${l}</option>`)}</select></div></div>
<div class="qf-field" id="qf-date-field" hidden><label for="qf-date">Pickup date</label><div class="qf-inp">${icon('clock', 18)}<input id="qf-date" name="ship_date" type="date"></div></div>
<div class="qf-field"><label>Trailer</label><div class="qf-opts">${opt('transport', 'open', 'Open', 'Most popular', true)}${opt('transport', 'enclosed', 'Enclosed', 'Premium protection')}</div></div></div>
<div class="qf-nav"><span></span><button type="button" class="qf-btn" data-next>Continue ${icon('arrow', 16)}</button></div>
</section>
<section class="qf-panel" data-p="1">
<div class="qf-three"><div class="qf-field"><label for="qf-year">Year</label><div class="qf-inp">${icon('car', 18)}<select id="qf-year" name="year" required><option value="">Loading…</option></select></div></div>
<div class="qf-field"><label for="qf-make">Make</label><div class="qf-inp"><select id="qf-make" name="make" required disabled><option value="">Pick a year first</option></select></div></div>
<div class="qf-field"><label for="qf-model">Model</label><div class="qf-inp"><select id="qf-model" name="model" required disabled><option value="">Pick a make first</option></select></div></div></div>
<div class="qf-field"><label>Does it run?</label><div class="qf-opts">${opt('operable', 'yes', 'Yes, it runs', 'Drives on and off', true)}${opt('operable', 'no', 'No, it doesn\'t run', 'Needs a winch')}</div></div>
<div class="qf-nav"><button type="button" class="qf-ghost" data-back>Back</button><button type="button" class="qf-btn" data-next>Continue ${icon('arrow', 16)}</button></div>
</section>
<section class="qf-panel" data-p="2">
${pub ? html`<p class="qf-hint">Your price is ready in a few seconds. ${pub.mover} will help you book it. No one will call or text you from this form.</p>
<div class="qf-field"><label for="qf-ref">Your name <small>(optional, so ${pub.mover} knows it's you)</small></label><div class="qf-inp">${icon('user', 18)}<input id="qf-ref" name="customer_ref" autocomplete="name" maxlength="120"></div></div>
<div class="hp" aria-hidden="true"><label for="qf-fax">Leave this empty</label><input id="qf-fax" name="fax" tabindex="-1" autocomplete="off"></div>
<div class="qf-nav"><button type="button" class="qf-ghost" data-back>Back</button><button type="submit" class="qf-btn qf-go">Show my price ${icon('dollar', 16)}</button></div>
</section>` : html`<p class="qf-hint">Ship Guy works with you on this shipment and never contacts your customer. These are your details, so our team knows who to call.</p>
<div class="qf-field"><label for="qf-ref">Customer name or job # <small>(optional, for your records)</small></label><div class="qf-inp">${icon('list', 18)}<input id="qf-ref" name="customer_ref" autocomplete="off" maxlength="120"></div></div>
<div class="qf-field"><label for="qf-name">Your name</label><div class="qf-inp">${icon('user', 18)}<input id="qf-name" name="contact_name" autocomplete="name" required value="${ct.name ?? ''}"></div></div>
<div class="qf-two"><div class="qf-field"><label for="qf-phone">Your phone</label><div class="qf-inp">${icon('send', 18)}<input id="qf-phone" name="phone" type="tel" autocomplete="tel" required value="${ct.phone ?? ''}"></div></div>
<div class="qf-field"><label for="qf-email">Your email</label><div class="qf-inp"><input id="qf-email" name="email" type="email" autocomplete="email" required value="${ct.email ?? ''}"></div></div></div>
<div class="qf-nav"><button type="button" class="qf-ghost" data-back>Back</button><button type="submit" class="qf-btn qf-go">Get instant quote ${icon('dollar', 16)}</button></div>
</section>`}
<p class="qf-err" id="qf-err" role="alert"></p>
</form>
<div class="qf-result" id="qf-result" hidden>
<div class="qf-loading" id="qf-loading"><div class="qf-spin"></div><b id="qf-loading-t">Getting your price…</b><span>This takes a few seconds.</span></div>
<div class="qf-quote" id="qf-quote" hidden>
<div class="qf-route">${raw(ROUTE)}<span id="qf-route-t"></span></div>
<p class="qf-eyebrow" id="qf-eyebrow">Shipping price</p>
<div class="qf-price" id="qf-price"></div>
<p class="qf-note" id="qf-note"></p>
<div class="qf-actions"><a class="qf-btn" id="qf-book" href="#" target="_blank" rel="noopener" hidden>Open booking page ${icon('arrow', 16)}</a>
<button type="button" class="qf-ghost" id="qf-copy" hidden>Copy booking link</button>
<button type="button" class="qf-ghost" id="qf-again">New quote</button></div>
</div></div>
</div>`;
}
