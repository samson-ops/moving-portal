// Tiny server-side HTML helper (same approach as the Lead Router and the AP portal). Every ${value} is escaped unless wrapped in raw().
import { icon, NAV_ICON } from './icons.js';
import { CARRIER } from './art.js';

export class Raw {
  constructor(public s: string) {}
  toString() {
    return this.s;
  }
}
export const raw = (s: string) => new Raw(s);

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function esc(v: unknown): string {
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(esc).join('');
  if (v === null || v === undefined || v === false) return '';
  return String(v).replace(/[&<>"']/g, (c) => ENTITIES[c]);
}

export function html(strings: TemplateStringsArray, ...vals: unknown[]): Raw {
  let out = strings[0];
  vals.forEach((v, i) => (out += esc(v) + strings[i + 1]));
  return new Raw(out);
}

export const money = (cents: number | string | null | undefined) =>
  `$${(Number(cents ?? 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const fmtTime = (t: string | Date | null | undefined, tz = 'America/New_York') =>
  t ? new Date(t).toLocaleString('en-US', { timeZone: tz, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';

export const fmtDate = (d: string | null | undefined) => {
  if (!d) return '';
  const [y, m, day] = d.slice(0, 10).split('-');
  return `${m}/${day}/${y}`;
};

export interface Brand {
  name: string;
  color: string;
  logoUrl?: string;
}
/** Served by the app itself (server.ts), so it shows on the sign-in page too. */
export const LOGO_URL = '/brand/ship-guy-logo.png';
export const DEFAULT_BRAND: Brand = { name: 'Ship Guy', color: '#0229a2', logoUrl: LOGO_URL };
export const safeColor = (c: unknown) => (typeof c === 'string' && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(c.trim()) ? c.trim() : DEFAULT_BRAND.color);

const CSS = `
:root{
--brand:#1e3a8a;--brand-ink:#0b1640;--navy:#011c73;--navy-2:#0229a2;
--ink:#0d1526;--ink-2:#3b4458;--muted:#6b7385;--faint:#9aa1b0;
--line:#e4e7ee;--line-2:#eef0f5;--bg:#f5f6fa;--card:#fff;
--radius:14px;--radius-sm:10px;
--shadow-sm:0 1px 2px rgba(16,24,40,.05);
--shadow:0 1px 2px rgba(16,24,40,.04),0 4px 16px -4px rgba(16,24,40,.08);
--shadow-lg:0 24px 48px -12px rgba(11,22,64,.18);
--ok-bg:#e8f7ef;--ok:#0a7a45;--warn-bg:#fff5e0;--warn:#a15c00;--bad-bg:#fdecec;--bad:#c02626;--info-bg:#e9eefc;--info:#2a46b8;--none-bg:#eef0f4;--none:#4b5468;
--focus:0 0 0 4px color-mix(in srgb,var(--brand) 16%,transparent)}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;background:var(--bg)}
body{margin:0;font:14.5px/1.55 "Inter var",Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;color:var(--ink);background:var(--bg);
font-feature-settings:"tnum" 1,"cv11" 1,"ss01" 1;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;letter-spacing:-.003em}
a{color:var(--brand);text-decoration:none;font-weight:500}a:hover{color:color-mix(in srgb,var(--brand) 80%,#000)}
h1{font-size:28px;line-height:1.2;font-weight:700;letter-spacing:-.025em;margin:0 0 22px;color:var(--ink)}
h2{font-size:16px;font-weight:650;letter-spacing:-.01em;margin:36px 0 12px;color:var(--ink)}
.muted{color:var(--muted)}
/* Top bar */
.topbar{background:linear-gradient(180deg,var(--navy) 0%,var(--navy-2) 100%);position:sticky;top:0;z-index:10;box-shadow:0 1px 0 rgba(255,255,255,.04),0 8px 24px -12px rgba(11,22,64,.5)}
.topbar-inner{max-width:1280px;margin:0 auto;padding:0 32px;display:flex;align-items:center;gap:36px;min-height:68px}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:15px;color:#fff;white-space:nowrap}
.brand:hover{text-decoration:none}
.brand img{height:38px;width:auto;max-width:100%;display:block}
.topbar .brand img{filter:brightness(0) invert(1)}
.mark{width:30px;height:30px;border-radius:8px;background:var(--brand);color:#fff;display:grid;place-items:center;font-size:13px;font-weight:700}
.nav{display:flex;gap:4px;align-items:center;overflow-x:auto;scrollbar-width:none}
.nav::-webkit-scrollbar{display:none}
.nav a{display:flex;align-items:center;height:36px;padding:0 14px;color:rgba(255,255,255,.68);font-weight:500;font-size:14px;border-radius:999px;white-space:nowrap;transition:background .15s,color .15s}
.nav a:hover{color:#fff;background:rgba(255,255,255,.08);text-decoration:none}
.nav a.on{color:var(--navy);background:#fff;font-weight:600}
.user{margin-left:auto;display:flex;align-items:center;gap:12px;white-space:nowrap}
.user .who{text-align:right;line-height:1.25}.user .who b{display:block;font-size:13px;font-weight:600;color:#fff}.user .who span{font-size:11.5px;color:rgba(255,255,255,.55);text-transform:uppercase;letter-spacing:.08em}
.avatar{width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg,#4f6bff,#0229a2);color:#fff;display:grid;place-items:center;font-weight:650;font-size:13px;box-shadow:0 0 0 2px rgba(255,255,255,.18)}
.topbar button.secondary{background:transparent;color:rgba(255,255,255,.85);border-color:rgba(255,255,255,.22);box-shadow:none}
.topbar button.secondary:hover{background:rgba(255,255,255,.1);color:#fff}
/* Page */
main{max-width:1280px;margin:0 auto;padding:40px 32px 64px}
body.app{background:radial-gradient(900px 400px at 70% -10%,rgba(61,107,255,.08),transparent 70%),var(--bg)}
footer{max-width:1280px;margin:0 auto;padding:0 32px 40px;color:var(--faint);font-size:12.5px}
/* Stat cards */
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;margin-bottom:12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:20px 22px;box-shadow:var(--shadow);display:flex;flex-direction:column;gap:6px;position:relative;overflow:hidden}
.card::before{content:"";position:absolute;inset:0 0 auto 0;height:3px;background:linear-gradient(90deg,var(--brand),#5b7bff);opacity:.9}
.card .l{color:var(--muted);font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.07em;order:-1}
.card .n{font-size:30px;font-weight:700;letter-spacing:-.03em;line-height:1.1;color:var(--ink)}
.card .muted{font-size:13.5px}
a.card{color:var(--ink);transition:transform .15s,box-shadow .15s,border-color .15s}
a.card:hover{text-decoration:none;transform:translateY(-2px);box-shadow:var(--shadow-lg);border-color:color-mix(in srgb,var(--brand) 30%,var(--line))}
/* Tables */
.tw{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);overflow-x:auto;box-shadow:var(--shadow)}
table{width:100%;border-collapse:collapse}
th,td{text-align:left;padding:14px 16px;border-bottom:1px solid var(--line-2);vertical-align:middle}
th{background:#fafbfd;font-weight:600;font-size:11.5px;color:var(--muted);text-transform:uppercase;letter-spacing:.07em;white-space:nowrap;border-bottom:1px solid var(--line);padding-top:12px;padding-bottom:12px}
tbody tr:last-child td,table tr:last-child td{border-bottom:0}
tr{transition:background .12s}
tr:hover td{background:#f9faff}
td .muted{font-size:12.5px;margin-top:2px}
td:first-child,th:first-child{padding-left:22px}td:last-child,th:last-child{padding-right:22px}
td a b{font-weight:650;letter-spacing:.01em}
.nowrap{white-space:nowrap}
.num{text-align:right;font-variant-numeric:tabular-nums}th.num{text-align:right}
td.num{font-weight:600}
/* Status badges */
.pill{display:inline-flex;align-items:center;gap:6px;padding:3px 10px 3px 8px;border-radius:999px;font-size:12px;font-weight:600;background:var(--none-bg);color:var(--none);white-space:nowrap;text-transform:capitalize;line-height:18px;border:1px solid color-mix(in srgb,currentColor 14%,transparent);vertical-align:middle;letter-spacing:0}
.pill::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
.s-paid,.s-yes,.s-active{background:var(--ok-bg);color:var(--ok)}
.s-approved{background:var(--info-bg);color:var(--info)}
.s-submitted,.s-pending{background:var(--warn-bg);color:var(--warn)}
.s-rejected,.s-inactive{background:var(--bad-bg);color:var(--bad)}
.s-void{background:var(--none-bg);color:var(--none)}
/* Referral stages */
.st-quoting{background:var(--warn-bg);color:var(--warn)}.st-booked,.st-shipping{background:var(--info-bg);color:var(--info)}
.st-closed{background:var(--ok-bg);color:var(--ok)}.st-lost{background:var(--none-bg);color:var(--none)}
/* Quote widget */
iframe.quote-widget{display:block;width:100%;height:760px;border:0;border-radius:var(--radius-sm)}
ol.steps{list-style:none;margin:0 0 20px;padding:0;display:grid;grid-template-columns:repeat(3,1fr);gap:16px;counter-reset:s}
ol.steps li{position:relative;display:flex;gap:14px;align-items:flex-start;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px 20px;box-shadow:var(--shadow);font-size:13.5px;color:var(--muted);transition:transform .15s,box-shadow .15s}
ol.steps li:hover{transform:translateY(-2px);box-shadow:var(--shadow-lg)}
ol.steps li:not(:last-child)::after{content:"";position:absolute;right:-17px;top:50%;width:18px;border-top:2px dashed #b9c7f5}
ol.steps li span{flex:none;width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:linear-gradient(135deg,#3d6bff,#0229a2);color:#fff;font-weight:700;font-size:15px;box-shadow:0 8px 16px -8px rgba(2,41,162,.7)}
.trust{display:flex;flex-wrap:wrap;gap:10px 22px;margin:0 0 18px;padding:12px 18px;background:#fff;border:1px solid var(--line);border-radius:14px;box-shadow:var(--shadow-sm);font-size:13.5px;font-weight:600;color:var(--ink-2)}
.trust span{display:inline-flex;align-items:center;gap:8px}.trust .ico{color:#0a7a45}
.quote-wrap{position:relative;background:linear-gradient(#fff,#fff) padding-box,linear-gradient(135deg,#3d6bff,#0229a2 60%,#00b4ff) border-box;border:2px solid transparent;border-radius:20px;box-shadow:0 30px 60px -30px rgba(2,41,162,.45);padding:10px;margin-bottom:16px}
.quote-wrap .qw-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 14px 14px;border-bottom:1px solid var(--line-2);margin-bottom:8px}
.quote-wrap .qw-head b{font-size:15px}.quote-wrap .qw-head .live{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;color:#0a7a45;background:#e3f6ec;border-radius:999px;padding:3px 10px}
.quote-wrap .qw-head .live::before{content:"";width:7px;height:7px;border-radius:50%;background:#12b76a;box-shadow:0 0 0 3px rgba(18,183,106,.2)}
ol.steps li b{display:block;color:var(--ink);font-size:14.5px;margin-bottom:2px}
@media (max-width:860px){ol.steps{grid-template-columns:1fr}}
.signup .two{display:grid;grid-template-columns:1fr 1fr;gap:0 14px}
.qf .hp,.signup .hp{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}
.signup select{width:100%;margin-bottom:14px}
@media (max-width:560px){.signup .two{grid-template-columns:1fr}}
.pending-box{max-width:640px}
.qf{position:relative;background:linear-gradient(#fff,#fff) padding-box,linear-gradient(135deg,#3d6bff,#0229a2 55%,#00b4ff) border-box;border:2px solid transparent;border-radius:22px;box-shadow:0 30px 60px -30px rgba(2,41,162,.45);padding:0;margin-bottom:18px;overflow:hidden}
.qf-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:20px 28px;background:linear-gradient(180deg,#f5f8ff,#fff);border-bottom:1px solid var(--line-2)}
.qf-head b{display:block;font-size:17px;letter-spacing:-.01em}.qf-head span{font-size:13px;color:var(--muted)}
.qf .live{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:700;color:#0a7a45;background:#e3f6ec;border-radius:999px;padding:4px 11px;white-space:nowrap}
.qf .live::before{content:"";width:7px;height:7px;border-radius:50%;background:#12b76a;box-shadow:0 0 0 3px rgba(18,183,106,.2)}
.qf-steps{list-style:none;display:flex;gap:8px;margin:0;padding:18px 28px 0}
.qf-steps li{flex:1;display:flex;align-items:center;gap:10px;font-size:13.5px;font-weight:650;color:var(--faint);padding-bottom:12px;border-bottom:3px solid var(--line-2);transition:color .2s,border-color .2s}
.qf-steps li i{font-style:normal;width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font-size:12.5px;background:#eef1f7;color:var(--muted);transition:all .2s}
.qf-steps li.on{color:var(--ink);border-color:#0229a2}.qf-steps li.on i{background:linear-gradient(135deg,#3d6bff,#0229a2);color:#fff;box-shadow:0 6px 14px -6px rgba(2,41,162,.7)}
.qf-steps li.done{color:#0a7a45;border-color:#12b76a}.qf-steps li.done i{background:#12b76a;color:#fff}
#qf-form{padding:22px 28px 26px;margin:0;border:0;box-shadow:none;background:none;max-width:none}
.qf-panel{display:none;animation:qfin .25s ease}.qf-panel.on{display:block}
@keyframes qfin{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.qf-two{display:grid;grid-template-columns:1fr 1fr;gap:0 18px}.qf-three{display:grid;grid-template-columns:.8fr 1fr 1.2fr;gap:0 18px}
.qf-field{margin-bottom:16px}.qf-field>label{display:block;font-size:13px;font-weight:650;color:var(--ink-2);margin:0 0 7px}.qf-field small{font-weight:500;color:var(--faint)}
.qf-inp{position:relative;display:flex;align-items:center}
.qf-inp .ico{position:absolute;left:14px;color:#7d8bb3;pointer-events:none}
.qf-inp input,.qf-inp select{width:100%;min-height:50px;padding:0 14px 0 42px;border:1.5px solid #dbe2f0;border-radius:12px;font-size:15px;background-color:#fbfcff;transition:border-color .15s,box-shadow .15s,background-color .15s}
.qf-inp>input:first-child,.qf-inp>select:first-child{padding-left:14px}
.qf-inp input:focus,.qf-inp select:focus{outline:0;border-color:#3d6bff;background-color:#fff;box-shadow:0 0 0 4px rgba(61,107,255,.14)}
.qf-inp select:disabled{opacity:.55}
.qf-field.bad .qf-inp input,.qf-field.bad .qf-inp select{border-color:#e0524b;box-shadow:0 0 0 3px rgba(224,82,75,.12)}
.qf-opts{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.qf-opt{position:relative;cursor:pointer;margin:0}.qf-opt input{position:absolute;opacity:0}
.qf-opt span{display:flex;flex-direction:column;gap:2px;min-height:50px;justify-content:center;padding:8px 14px 8px 40px;border:1.5px solid #dbe2f0;border-radius:12px;background:#fbfcff;transition:all .15s;position:relative}
.qf-opt span::before{content:"";position:absolute;left:14px;top:50%;width:16px;height:16px;margin-top:-8px;border-radius:50%;border:2px solid #c2cee6;background:#fff;transition:all .15s}
.qf-opt b{font-size:14.5px}.qf-opt small{font-size:12px;color:var(--muted)}
.qf-opt input:checked+span{border-color:#0229a2;background:#f1f5ff;box-shadow:0 0 0 3px rgba(61,107,255,.12)}
.qf-opt input:checked+span::before{border-color:#0229a2;background:#0229a2;box-shadow:inset 0 0 0 3px #fff}
.qf-opt input:focus-visible+span{outline:2px solid #3d6bff;outline-offset:2px}
.qf-hint{margin:0 0 16px;padding:12px 16px;border-radius:12px;background:#f1f5ff;border:1px solid #dbe4ff;color:#1d3a8a;font-size:13.5px;font-weight:500}
.qf-nav{display:flex;justify-content:space-between;align-items:center;margin-top:18px;gap:10px}
.qf-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:50px;padding:0 26px;border:0;border-radius:12px;font-size:15px;font-weight:700;color:#fff;cursor:pointer;
background:linear-gradient(135deg,#3d6bff,#0229a2);box-shadow:0 12px 24px -12px rgba(2,41,162,.8);transition:transform .15s,box-shadow .15s}
.qf-btn:hover{color:#fff;transform:translateY(-1px);box-shadow:0 16px 28px -12px rgba(2,41,162,.9)}.qf-btn:disabled{opacity:.6;transform:none}
.qf-go{min-width:220px}
.qf-ghost{display:inline-flex;align-items:center;min-height:46px;padding:0 18px;border:1.5px solid #dbe2f0;border-radius:12px;background:#fff;color:var(--ink-2);font-weight:650;font-size:14px;cursor:pointer;box-shadow:none}
.qf-ghost:hover{border-color:#0229a2;color:#0229a2;background:#fff}
.qf-err{color:#c02626;font-weight:600;font-size:13.5px;margin:12px 0 0;min-height:0}.qf-err:empty{display:none}
.qf-result{padding:32px 28px 34px;text-align:center}
.qf-loading{display:flex;flex-direction:column;align-items:center;gap:8px;padding:30px 0}.qf-loading span{color:var(--muted);font-size:13.5px}.qf-loading[hidden]{display:none}
.qf-spin{width:48px;height:48px;border-radius:50%;border:4px solid #e3e9fb;border-top-color:#0229a2;animation:qfspin .8s linear infinite;margin-bottom:8px}
@keyframes qfspin{to{transform:rotate(360deg)}}
.qf-route{display:flex;flex-direction:column;align-items:center;gap:6px;color:#3d6bff;font-size:13.5px;font-weight:600}.qf-route span{color:var(--ink-2)}.qf-route svg{width:150px;height:auto}
.qf-eyebrow{margin:18px 0 4px;font-size:12px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#3d6bff}
.qf-price{font-size:56px;font-weight:800;letter-spacing:-.04em;line-height:1.05;background:linear-gradient(135deg,#0d1526,#0229a2);-webkit-background-clip:text;background-clip:text;color:transparent}
.qf-price.soft{font-size:30px}
.qf-note{color:var(--muted);max-width:460px;margin:10px auto 22px}
.qf-actions{display:flex;flex-wrap:wrap;gap:10px;justify-content:center}
@media (max-width:760px){.qf-two,.qf-three,.qf-opts{grid-template-columns:1fr}.qf-head,#qf-form,.qf-result{padding-left:18px;padding-right:18px}.qf-steps{padding:14px 18px 0}.qf-price{font-size:44px}}
.trk{display:flex;align-items:center;gap:0;margin:2px 0 6px;min-width:120px}.trk i{flex:1;height:5px;border-radius:3px;background:#e3e8f4;margin-right:4px;position:relative}.trk i.on{background:linear-gradient(90deg,#3d6bff,#0229a2)}.trk i.cur::after{content:"";position:absolute;right:-4px;top:-3.5px;width:12px;height:12px;border-radius:50%;background:#fff;border:3px solid #0229a2;box-sizing:border-box}
.trk-t{font-size:12.5px;white-space:nowrap;color:var(--ink-2)}
.pub{background:#eef2fb;min-height:100vh}.pub-top img,.flyer-top img{filter:brightness(0) invert(1)}.pub-top{display:flex;align-items:center;gap:16px;justify-content:space-between;padding:16px 28px;background:linear-gradient(120deg,#0229a2,#1238c9);color:#fff;font-size:14.5px}.pub-top img{height:40px}
.pub-main{max-width:920px;margin:0 auto;padding:30px 18px 50px}.pub-foot{text-align:center;color:#6b7896;font-size:12.5px;padding:0 0 30px}
.pub-hero{text-align:center;margin:6px 0 24px}.pub-hero h1{font-size:32px;margin:0 0 8px;letter-spacing:-.02em}.pub-hero p{color:var(--ink-2);margin:0;font-size:16px}
.mk-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px;margin:14px 0}.mk-card{background:#fff;border:1px solid var(--line);border-radius:16px;padding:22px}.mk-card h3{margin:0 0 8px;font-size:16px}
.mk-card textarea,.mk-card input[readonly]{width:100%;font-size:13px;background:#f7f9fe}.mk-qr svg{width:150px;height:150px;display:block}.mk-row{display:flex;gap:18px;align-items:center;flex-wrap:wrap}
.flyer{max-width:780px;margin:0 auto;background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 10px 40px rgba(2,41,162,.12)}.flyer-top{background:linear-gradient(130deg,#0229a2,#2152e8);color:#fff;padding:40px 44px}.flyer-top img{height:54px}
.flyer-top h1{color:#fff;font-size:40px;line-height:1.08;margin:22px 0 10px;letter-spacing:-.02em}.flyer-top p{font-size:18px;opacity:.9;margin:0}.flyer-body{padding:34px 44px;display:grid;grid-template-columns:1fr 200px;gap:30px;align-items:center}
.flyer-body li{font-size:17px;margin:0 0 12px}.flyer-qr{text-align:center;font-size:13px;color:var(--ink-2)}.flyer-qr svg{width:190px;height:190px}.flyer-foot{border-top:1px solid var(--line);padding:22px 44px;display:flex;justify-content:space-between;font-size:15px}
.print-note{max-width:780px;margin:0 auto 14px;color:var(--ink-2);font-size:14px}
@media print{.print-note{display:none}.pub{background:#fff}.flyer{box-shadow:none}}
.statement{max-width:860px;margin:0 auto;background:#fff;padding:40px 44px;border-radius:14px}.statement h1{margin:0}.st-head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0229a2;padding-bottom:18px;margin-bottom:18px}.st-head img{height:46px}
.statement table{width:100%;border-collapse:collapse;font-size:13.5px}.statement td,.statement th{padding:8px 6px;border-bottom:1px solid var(--line);text-align:left}.statement .num{text-align:right}.st-sum{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:16px 0 22px}.st-sum div{background:#f4f7fe;border-radius:10px;padding:12px 14px}.st-sum b{display:block;font-size:20px}
@media print{.statement{padding:0}}
.rank{display:inline-grid;place-items:center;width:26px;height:26px;border-radius:50%;background:#eef2fb;color:#42507a;font-weight:700;font-size:13px}.rank.r1{background:#fde68a;color:#7a5200}.rank.r2{background:#e5e7eb;color:#374151}.rank.r3{background:#fed7aa;color:#7c2d12}
h2.sec{font-size:17px;margin:28px 0 10px;color:var(--ink,#0b1a3a)}
code.key{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:#f1f3f8;padding:2px 6px;border-radius:6px;font-size:13px}
/* Forms */
form.inline{display:inline}
label{font-weight:550;color:var(--ink-2);font-size:13.5px}
input,select,textarea{font:inherit;color:var(--ink);padding:10px 13px;border:1px solid #d5d9e2;border-radius:var(--radius-sm);background:#fff;transition:border-color .15s,box-shadow .15s;max-width:100%;min-height:42px;box-shadow:var(--shadow-sm)}
input::placeholder,textarea::placeholder{color:var(--faint)}
input[type=file]{padding:7px 8px;font-size:13.5px;background:#fafbfd;border-style:dashed}
input[type=file]::file-selector-button{font:inherit;font-weight:600;font-size:13px;border:1px solid #d5d9e2;background:#fff;border-radius:8px;padding:6px 12px;margin-right:10px;cursor:pointer;color:var(--ink)}
select{appearance:none;-webkit-appearance:none;padding-right:36px;background:#fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath d='M2.5 4.5 6 8l3.5-3.5' fill='none' stroke='%236b7385' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat right 13px center}
input:hover,select:hover,textarea:hover{border-color:#bcc2cf}
input:focus,select:focus,textarea:focus{outline:0;border-color:var(--brand);box-shadow:var(--focus)}
button,.btn{font:inherit;font-weight:600;font-size:14px;background:var(--brand);color:#fff;border:1px solid var(--brand);padding:0 18px;height:42px;display:inline-flex;align-items:center;justify-content:center;gap:8px;border-radius:var(--radius-sm);cursor:pointer;line-height:1;transition:background .15s,box-shadow .15s,transform .05s;box-shadow:0 1px 2px rgba(16,24,40,.12),inset 0 1px 0 rgba(255,255,255,.12);white-space:nowrap}
button:hover,.btn:hover{background:color-mix(in srgb,var(--brand) 88%,#000);color:#fff;text-decoration:none}
button:active,.btn:active{transform:translateY(1px)}
button.secondary,.btn.secondary{background:#fff;color:var(--ink);border-color:#d5d9e2;box-shadow:var(--shadow-sm)}
button.secondary:hover,.btn.secondary:hover{background:#f6f7fa;color:var(--ink)}
button.danger{background:#fff;color:var(--bad);border-color:#f3c4c4;box-shadow:var(--shadow-sm)}
button.danger:hover{background:var(--bad);color:#fff;border-color:var(--bad)}
.grid{display:grid;grid-template-columns:240px 1fr;gap:16px 24px;align-items:center;max-width:860px;background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:28px 32px;box-shadow:var(--shadow)}
.grid>*{min-width:0}
.grid textarea{width:100%}
.grid h3{grid-column:1/-1;margin:14px 0 0;padding-top:18px;border-top:1px solid var(--line-2);font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:var(--brand);font-weight:700}
form.grid > h3:first-of-type{border-top:0;padding-top:0;margin-top:0}
.grid .hint,.hint{font-size:12.5px;color:var(--muted)}
.filters{display:flex;gap:10px;margin-bottom:18px;flex-wrap:wrap;align-items:center;background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:12px;box-shadow:var(--shadow-sm)}
.filters input{flex:1;min-width:200px}
pre{background:#fff;border:1px solid var(--line);border-radius:var(--radius);padding:14px 16px;white-space:pre-wrap;font:13px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
/* Notices */
.flash{display:flex;align-items:center;gap:10px;padding:13px 18px;border-radius:var(--radius-sm);margin-bottom:22px;background:var(--ok-bg);color:#065f3a;border:1px solid #b9e6cc;font-weight:500;box-shadow:var(--shadow-sm)}
.flash::before{content:"✓";display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--ok);color:#fff;font-size:12px;font-weight:700;flex:none}
.flash.err{background:var(--bad-bg);color:#7f1d1d;border-color:#f5c2c2}
.flash.err::before{content:"!";background:var(--bad)}
.flash a{color:inherit;text-decoration:underline}
/* Sign-in */
.login-wrap{min-height:100vh;display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);background:#fff}
.login-side{position:relative;overflow:hidden;background:radial-gradient(1200px 600px at -10% -10%,#1f4fe0 0%,transparent 55%),radial-gradient(900px 500px at 110% 110%,#1b2f8f 0%,transparent 60%),linear-gradient(160deg,#0229a2 0%,#011a68 100%);color:#fff;padding:56px 64px;display:flex;flex-direction:column;justify-content:space-between}
.login-side::after{content:"";position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.04) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.04) 1px,transparent 1px);background-size:48px 48px;mask-image:linear-gradient(180deg,transparent,#000 30%,#000 70%,transparent)}
.login-side>*{position:relative;z-index:1}
.login-side img{height:64px;width:auto;align-self:flex-start;object-fit:contain;filter:brightness(0) invert(1)}
.login-side h2{font-size:40px;line-height:1.1;letter-spacing:-.03em;font-weight:700;margin:0 0 16px;color:#fff;max-width:460px}
.login-side p{color:rgba(255,255,255,.72);font-size:16px;max-width:440px;margin:0}
.login-side ul{list-style:none;padding:0;margin:28px 0 0;display:grid;gap:12px}
.login-side li{display:flex;align-items:center;gap:10px;color:rgba(255,255,255,.85);font-size:14px}
.login-side li::before{content:"";width:18px;height:18px;border-radius:50%;flex:none;background:rgba(255,255,255,.14) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 10 10'%3E%3Cpath d='M2 5.2 4.1 7.2 8 3' fill='none' stroke='white' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat center}
.login-side small{color:rgba(255,255,255,.45);font-size:12px}
.login-side .art{color:#fff;opacity:.9;max-width:440px;margin-top:36px}.login-side .art svg{width:100%;height:auto;display:block}
.login-side .badge{display:inline-flex;align-items:center;gap:8px;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#cfe0ff;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);border-radius:999px;padding:6px 12px;margin-bottom:18px}
.login h1{font-size:30px;letter-spacing:-.025em}
.login-main{background:radial-gradient(600px 300px at 100% 0%,rgba(61,107,255,.08),transparent 70%),#fff}
.login-main{display:grid;place-items:center;padding:48px 24px}
.login{width:100%;max-width:400px}
.login .brand{margin-bottom:28px}
.login .brand img{height:56px}
.login h1{font-size:28px;margin-bottom:6px}.login p{margin:0 0 28px}
.login label{display:block;font-size:13.5px;margin-bottom:8px}.login input{width:100%;margin:0 0 18px;min-height:46px}
.login button{width:100%;height:46px;font-size:15px;margin-top:4px}
.login-foot{margin-top:24px;text-align:center;font-size:13px;color:var(--muted)}
.login .flash{margin-bottom:20px}
/* Page header */
.daily-head{display:flex;justify-content:space-between;align-items:center;gap:12px 16px;flex-wrap:wrap;margin-bottom:22px}
.daily-head h1{margin:0;display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.daily-head h1 .pill{font-size:12.5px}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.right{text-align:right}
/* Detail pages */
.dl{display:grid;grid-template-columns:200px 1fr;gap:0;max-width:860px;background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:8px 28px;margin:0;box-shadow:var(--shadow)}
.dl dt,.dl dd{padding:13px 0;border-bottom:1px solid var(--line-2);margin:0}
.dl dt{color:var(--muted);font-size:13.5px}
.dl dd{color:var(--ink);font-weight:500}
.dl dt:last-of-type,.dl dd:last-of-type{border-bottom:0}
.actions{display:flex;gap:10px;flex-wrap:wrap;margin:20px 0;align-items:center;max-width:860px;background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:14px;box-shadow:var(--shadow-sm)}
.actions form input{flex:1;min-width:180px}
.actions form{flex:1 1 auto}
.actions form:has(> button:only-child){flex:0 0 auto}
td a[href$="#pay"]{display:inline-flex;align-items:center;height:24px;padding:0 10px;margin-left:6px;border-radius:999px;background:var(--brand);color:#fff;font-size:12px;font-weight:600;vertical-align:middle}
td a[href$="#pay"]:hover{background:color-mix(in srgb,var(--brand) 85%,#000);color:#fff}
.actions form{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.secret{font:600 15px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.06em;background:#fff;border:1px dashed var(--warn);color:var(--ink);padding:3px 10px;border-radius:8px}
.note,.warnbox{display:block;position:relative;padding:14px 18px;border-radius:var(--radius-sm);margin:0 0 20px;max-width:860px;font-size:14px;line-height:1.55}
.note{background:var(--info-bg);color:#1e2f7a;border:1px solid #cdd7fb}
.okbox{display:block;position:relative;padding:14px 18px 14px 52px;border-radius:var(--radius-sm);margin:0 0 20px;max-width:860px;font-size:14px;line-height:1.55;background:#ecfdf3;color:#05603a;border:1px solid #abefc6}
.okbox::before{content:"✓";position:absolute;left:18px;top:15px;display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:#12b76a;color:#fff;font-weight:700;font-size:13px}
.okbox a{color:inherit;text-decoration:underline}
.mc{display:inline-block;font-size:12px;font-weight:700;letter-spacing:.02em;color:#1e3a8a;background:#eef2ff;border:1px solid #c7d2fe;border-radius:6px;padding:0 6px;margin-left:4px;white-space:nowrap}
.co-line{display:flex;align-items:center;gap:4px;flex-wrap:wrap;font-size:13px;font-weight:600;margin-top:3px}.co-line .ico{opacity:.6}.co-pick input{flex:1 1 300px;min-width:220px}
.warnbox{background:#fff8eb;color:#6b3d00;border:1px solid #f6d9a3;padding-left:52px}
.warnbox::before{content:"!";position:absolute;left:18px;top:15px;display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:#e59a10;color:#fff;font-weight:700;font-size:13px}
.qr{background:#fff;padding:12px;border:1px solid var(--line);border-radius:12px;display:inline-block;box-shadow:var(--shadow-sm)}
/* "SGL" in front of the order ID box */
.prefix{display:flex;align-items:stretch;max-width:340px;border-radius:var(--radius-sm);box-shadow:var(--shadow-sm)}
.prefix span{display:flex;align-items:center;padding:0 14px;border:1px solid #d5d9e2;border-right:0;border-radius:var(--radius-sm) 0 0 var(--radius-sm);background:linear-gradient(180deg,#f7f8fc,#eef1f8);font-weight:700;color:var(--brand);letter-spacing:.06em;font-size:13.5px}
.prefix input{border-radius:0 var(--radius-sm) var(--radius-sm) 0;flex:1;min-width:0;box-shadow:none;font-weight:600;letter-spacing:.02em}
/* Bill payment sections: only the chosen type's fields show. Browsers without :has() show them all. */
.pay{display:contents}
form:has(#type option:checked:not([value=ach])) .pay-ach,
form:has(#type option:checked:not([value=zelle])) .pay-zelle,
form:has(#type option:checked:not([value=cash_app])) .pay-cash_app,
form:has(#type option:checked:not([value=venmo])) .pay-venmo,
form:has(#type option:checked:not([value=waiting])) .pay-waiting{display:none}
/* ===== App shell: sidebar ===== */
body.app{display:grid;grid-template-columns:248px minmax(0,1fr);min-height:100vh}
.side{position:sticky;top:0;height:100vh;display:flex;flex-direction:column;gap:8px;padding:22px 14px 16px;background:radial-gradient(500px 300px at 0% 0%,rgba(79,107,255,.28),transparent 60%),linear-gradient(180deg,#0229a2 0%,#011c73 100%);color:#fff;border-right:1px solid rgba(255,255,255,.06)}
.side-brand{display:flex;align-items:center;padding:4px 10px 22px}
.side-brand img{height:42px;width:auto;filter:brightness(0) invert(1)}
.side-nav{display:flex;flex-direction:column;gap:2px}
.side-nav a{display:flex;align-items:center;gap:12px;height:42px;padding:0 12px;border-radius:10px;color:rgba(255,255,255,.66);font-weight:500;font-size:14px;transition:background .15s,color .15s;position:relative}
.side-nav a .ico{opacity:.85;flex:none}
.side-nav a:hover{background:rgba(255,255,255,.07);color:#fff;text-decoration:none}
.side-nav a.on{background:linear-gradient(90deg,rgba(255,255,255,.16),rgba(255,255,255,.06));color:#fff;font-weight:600;box-shadow:inset 0 0 0 1px rgba(255,255,255,.08)}
.side-nav a.on::before{content:"";position:absolute;left:-14px;top:10px;bottom:10px;width:3px;border-radius:0 3px 3px 0;background:#7d96ff}
.side-foot{margin-top:auto;display:flex;flex-direction:column;gap:10px;padding-top:16px;border-top:1px solid rgba(255,255,255,.08)}
.side-user{display:flex;align-items:center;gap:10px;padding:4px 8px}
.side-user .who b{display:block;font-size:13.5px;font-weight:600;color:#fff;line-height:1.25}
.side-user .who span{font-size:11px;color:rgba(255,255,255,.5);text-transform:uppercase;letter-spacing:.09em}
.side .avatar{width:36px;height:36px}
button.side-logout{width:100%;justify-content:flex-start;gap:12px;height:40px;padding:0 12px;background:transparent;border:1px solid rgba(255,255,255,.12);color:rgba(255,255,255,.75);box-shadow:none;font-weight:500}
button.side-logout:hover{background:rgba(255,255,255,.08);color:#fff}
.side-secure{display:flex;align-items:center;gap:6px;font-size:11.5px;color:rgba(255,255,255,.4);padding:2px 10px}
.shell{min-width:0;display:flex;flex-direction:column}
.shell main{width:100%;max-width:1200px;margin:0;padding:40px 48px 56px}
.shell footer{max-width:1200px;margin:auto 0 0;padding:0 48px 32px}
/* Toast: slides in, fades away by itself */
.toast{position:fixed;top:22px;right:22px;z-index:50;display:flex;align-items:center;gap:10px;padding:13px 18px 13px 14px;border-radius:12px;background:#0d1526;color:#fff;font-weight:500;box-shadow:0 18px 40px -12px rgba(11,22,64,.45);animation:toastIn .35s cubic-bezier(.2,.9,.3,1.2),toastOut .5s ease 5.5s forwards;max-width:420px}
.toast .ico{color:#4ade80;flex:none}
@keyframes toastIn{from{opacity:0;transform:translateY(-12px) scale(.98)}to{opacity:1;transform:none}}
@keyframes toastOut{to{opacity:0;transform:translateY(-8px);visibility:hidden}}
.flash.err{display:flex;gap:10px;align-items:flex-start}.flash.err::before{display:none}.flash.err .ico{color:var(--bad);flex:none;margin-top:1px}
/* Page heading */
.eyebrow{font-size:12px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--brand);margin:0 0 6px}
.lede{color:var(--muted);margin:-14px 0 26px;font-size:15px}
.ph{position:relative;overflow:hidden;display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap;margin-bottom:28px;
padding:34px 36px;border-radius:20px;color:#fff;isolation:isolate;
background:radial-gradient(700px 300px at 0% 0%,rgba(79,124,255,.55),transparent 60%),radial-gradient(500px 260px at 100% 120%,rgba(0,190,255,.28),transparent 60%),linear-gradient(135deg,#0229a2 0%,#011c73 100%);
box-shadow:0 24px 48px -24px rgba(2,41,162,.55)}
.ph::before{content:"";position:absolute;inset:0;z-index:-1;background-image:linear-gradient(rgba(255,255,255,.05) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.05) 1px,transparent 1px);background-size:36px 36px;mask-image:linear-gradient(90deg,transparent 30%,#000)}
.ph>div:nth-of-type(2){max-width:600px}
.ph h1{margin:0;color:#fff;font-size:30px}.ph .lede{margin:8px 0 0;color:rgba(255,255,255,.78)}
.ph .eyebrow{color:#9fc0ff}.ph .eyebrow a{color:#9fc0ff}
.ph .muted{color:rgba(255,255,255,.7)}
.ph .row{position:relative;z-index:1}
.ph .btn,.ph button{background:#fff;color:#0229a2;border-color:#fff;box-shadow:0 8px 20px -8px rgba(0,0,0,.35)}
.ph .btn:hover,.ph button:hover{background:#eef3ff;color:#011c73}
.ph .btn.secondary,.ph button.secondary{background:rgba(255,255,255,.1);color:#fff;border-color:rgba(255,255,255,.3);box-shadow:none}
.ph .btn.secondary:hover,.ph button.secondary:hover{background:rgba(255,255,255,.18);color:#fff}
.ph button.danger{background:rgba(255,80,80,.16);color:#fff;border-color:rgba(255,140,140,.5)}
.ph .pill{background:rgba(255,255,255,.16);color:#fff;border-color:rgba(255,255,255,.25)}
.ph-art{position:absolute;right:28px;bottom:-6px;width:340px;color:#fff;opacity:.22;z-index:-1;pointer-events:none}
.ph-art svg{width:100%;height:auto;display:block}
.ph:has(.row) .ph-art{display:none}
.ph:has(.row){background:radial-gradient(700px 300px at 0% 0%,rgba(79,124,255,.55),transparent 60%),radial-gradient(500px 260px at 100% 120%,rgba(0,190,255,.35),transparent 60%),linear-gradient(135deg,#0229a2 0%,#011c73 100%)}
@media (max-width:1100px){.ph-art{display:none}}
@media (max-width:760px){.ph{padding:24px 20px;border-radius:16px}.ph h1{font-size:23px}}
/* Stat cards with icons */
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;margin-bottom:8px}
.kpi{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:20px 22px;box-shadow:var(--shadow);display:flex;flex-direction:column;gap:4px;color:var(--ink);transition:transform .15s,box-shadow .15s,border-color .15s}
a.kpi:hover{text-decoration:none;transform:translateY(-2px);box-shadow:var(--shadow-lg);border-color:color-mix(in srgb,var(--brand) 25%,var(--line));color:var(--ink)}
.kpi-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px}
.kpi-top .l{color:var(--muted);font-size:13px;font-weight:550}
.chip-ico{width:36px;height:36px;border-radius:10px;display:grid;place-items:center;flex:none}
.c-blue{background:#eaf0ff;color:#2a46b8}.c-amber{background:#fff3dc;color:#a15c00}.c-green{background:#e3f6ec;color:#0a7a45}.c-violet{background:#f0ebff;color:#5b3fd1}.c-red{background:#fdecec;color:#c02626}
.kpi .n{font-size:30px;font-weight:750;letter-spacing:-.03em;line-height:1.1;background:linear-gradient(135deg,#0d1526,#0229a2);-webkit-background-clip:text;background-clip:text;color:transparent}
.kpi{position:relative;overflow:hidden}.kpi::after{content:"";position:absolute;inset:auto 0 0 0;height:3px;background:linear-gradient(90deg,#3d6bff,#00b4ff);opacity:0;transition:opacity .15s}.kpi:hover::after{opacity:1}
.kpi .sub{font-size:13px;color:var(--muted);display:flex;align-items:center;gap:6px}
.kpi .go{margin-left:auto;color:var(--faint);transition:transform .15s,color .15s}
a.kpi:hover .go{transform:translateX(3px);color:var(--brand)}
/* Panels and charts */
.panels{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:16px;margin-top:16px}
.panel{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);padding:20px 22px;min-width:0}
.panel h3{margin:0;font-size:15px;font-weight:650;letter-spacing:-.01em}
.panel .ph3{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-bottom:16px}
.panel .ph3 span{font-size:12.5px;color:var(--muted)}
.bars{display:flex;align-items:flex-end;gap:6px;height:150px;padding-top:8px;border-bottom:1px solid var(--line)}
.bars .b{flex:1;display:flex;flex-direction:column;justify-content:flex-end;height:100%;position:relative}
.bars .b i{display:block;border-radius:6px 6px 2px 2px;background:linear-gradient(180deg,#5b7bff,#2a46b8);min-height:2px;transition:filter .15s}
.bars .b.zero i{background:var(--line)}
.bars .b:hover i{filter:brightness(1.15)}
.bars .b em{position:absolute;bottom:calc(100% + 6px);left:50%;transform:translateX(-50%);font-style:normal;font-size:11px;font-weight:600;background:#0d1526;color:#fff;padding:3px 7px;border-radius:6px;white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .12s}
.bars .b:hover em{opacity:1}
.bars-x{display:flex;gap:6px;margin-top:8px}.bars-x span{flex:1;text-align:center;font-size:10.5px;color:var(--faint)}
.hbar{display:grid;grid-template-columns:96px 1fr auto;gap:12px;align-items:center;padding:8px 0}
.hbar .t{font-size:13.5px;font-weight:550;color:var(--ink-2)}
.hbar .track{height:8px;border-radius:999px;background:var(--line-2);overflow:hidden}
.hbar .fill{height:100%;border-radius:999px;background:linear-gradient(90deg,#2a46b8,#5b7bff)}
.hbar .v{font-size:13px;font-weight:650;text-align:right;font-variant-numeric:tabular-nums}
.legend-note{font-size:12px;color:var(--faint);margin-top:10px}
/* Payment type chips */
.tchip{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600;padding:3px 9px;border-radius:7px;background:#f1f3f8;color:var(--ink-2);white-space:nowrap}
.tchip::before{content:"";width:8px;height:8px;border-radius:2px;background:currentColor;opacity:.75}
.t-ach{background:#eaf0ff;color:#2a46b8}.t-zelle{background:#f1ebff;color:#6b2fd6}.t-cash_app{background:#e5f8ee;color:#0a7a45}.t-venmo{background:#e6f4ff;color:#0a6fbf}.t-super_pay{background:#fff1e6;color:#b4530a}.t-waiting{background:#fff6dd;color:#8a5a00}
.t-check,.t-wire,.t-other{background:#f1f3f8;color:#4b5468}
/* Empty states */
.empty{text-align:center;padding:48px 24px;color:var(--muted)}
.empty .chip-ico{width:52px;height:52px;border-radius:16px;margin:0 auto 14px}
.empty b{display:block;color:var(--ink);font-size:16px;margin-bottom:4px}
.empty p{margin:0 auto 18px;max-width:360px}
td.empty-cell{padding:0}
/* Truck photos */
.gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
.gallery a{display:block;aspect-ratio:4/3;border-radius:10px;overflow:hidden;background:#f1f3f8;border:1px solid var(--line)}
.gallery img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .2s}.gallery a:hover img{transform:scale(1.04)}
.gallery .tile{position:relative}
.tile-del{position:absolute;top:6px;right:6px}
.tile-del summary{list-style:none;cursor:pointer;display:grid;place-items:center;width:26px;height:26px;border-radius:50%;background:rgba(15,23,42,.65);color:#fff;font-size:12px;font-weight:700;opacity:.85}
.tile-del summary::-webkit-details-marker{display:none}.tile-del summary:hover{background:var(--bad);opacity:1}
.tile-del[open] summary{background:var(--bad);opacity:1}
.tile-del form{position:absolute;right:0;top:32px;z-index:5;display:flex;flex-direction:column;gap:8px;align-items:stretch;width:150px;padding:10px;margin:0;background:#fff;border:1px solid #f5c2c2;border-radius:10px;box-shadow:var(--shadow-sm);font-size:13px}
.gallery .ph-file{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;font-size:12px;padding:8px;text-align:center;word-break:break-all}
/* Owner-only delete */
.badbox{display:block;position:relative;padding:14px 18px 14px 52px;border-radius:var(--radius-sm);margin:0 0 20px;max-width:860px;font-size:14px;line-height:1.55;background:var(--bad-bg);color:#7f1d1d;border:1px solid #f5c2c2}
.badbox::before{content:"✕";position:absolute;left:18px;top:15px;display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--bad);color:#fff;font-weight:700;font-size:12px}
.badbox a{color:inherit;text-decoration:underline}
.report{display:flex;gap:28px;align-items:center;flex-wrap:wrap;background:#fff;border:1px solid var(--line,#e6e8ef);border-radius:var(--radius);padding:20px 24px;margin:0 0 20px;box-shadow:var(--shadow-sm)}
.report dl.mini{flex:1;min-width:260px;margin:0;grid-template-columns:140px 1fr}
.grade{display:flex;flex-direction:column;align-items:center;gap:6px;min-width:120px}
.grade span{display:grid;place-items:center;width:76px;height:76px;border-radius:18px;font-size:40px;font-weight:800;color:#fff;background:#94a3b8}
.grade small{font-size:12px;color:var(--muted,#667085);text-align:center}
.g-A span{background:#16a34a}.g-B span{background:#65a30d}.g-C span{background:#d97706}.g-D span{background:#ea580c}.g-F span,.g-X span{background:var(--bad)}
.stars{color:#f59e0b;letter-spacing:1px}.stars .off{color:#d0d5dd}
.reviews{list-style:none;margin:0 0 16px;padding:0}
.reviews li{padding:12px 0;border-bottom:1px solid var(--line,#eef0f4)}.reviews li.bad{background:linear-gradient(90deg,var(--bad-bg),transparent 60%);padding-left:10px;border-left:3px solid var(--bad)}
.rv-h{display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:14px}.rv-t{margin-top:4px;white-space:pre-wrap;font-size:14px}
.rv-form{display:grid;grid-template-columns:auto 1fr;gap:10px;align-items:start;border:0;box-shadow:none;padding:0;margin:0}
.rv-form textarea{grid-column:1/-1}.rv-form button{justify-self:start}
.rate{border:0;padding:0;margin:0;display:inline-flex;flex-direction:row-reverse;justify-content:flex-end}.rate legend{position:absolute;left:-9999px}
.rate input{position:absolute;opacity:0;width:1px;height:1px}.rate label{font-size:26px;line-height:1;color:#d0d5dd;cursor:pointer;padding:0 2px}
.rate label:hover,.rate label:hover~label,.rate input:checked~label{color:#f59e0b}.rate input:focus-visible+label{outline:2px solid var(--brand,#2563eb);border-radius:4px}
details.danger-zone{margin:28px 0 0;max-width:860px;border:1px solid #f5c2c2;border-radius:var(--radius);background:#fff}
details.danger-zone summary{cursor:pointer;padding:14px 20px;color:#b42318;font-weight:600;display:flex;align-items:center;gap:8px;list-style:none}
details.danger-zone summary::-webkit-details-marker{display:none}
details.danger-zone form{padding:4px 20px 20px;border:0;box-shadow:none;margin:0}
/* Email receipt option */
.receipt{display:flex;flex-direction:column;gap:8px}
label.check{display:flex;align-items:center;gap:8px;font-weight:500;color:var(--ink)}label.check input{min-height:0;width:16px;height:16px;box-shadow:none;margin:0}
/* Private notes on the bills list */
.mynote{display:flex;align-items:center;gap:2px;margin-top:6px;max-width:230px}
.mynote input{min-height:0;padding:4px 8px;font-size:12.5px;border:1px dashed transparent;box-shadow:none;background:transparent;color:var(--muted);width:100%}
.mynote input:hover{border-color:#d5d9e2;background:#fff}
.mynote input:focus{border-style:solid;background:#fff;color:var(--ink)}
.mynote.has input{background:#fff8e1;border:1px solid #f3dfa2;color:#6b4a00;font-weight:550}
.mynote button{display:none;font-size:12px}.mynote:focus-within button{display:inline}
/* Carrier packet checklist */
.pk{display:grid;grid-template-columns:26px 1fr auto;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid var(--line-2);font-size:14px}
.pk-i{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;background:#f1f3f8;color:var(--faint)}
.pk.ok .pk-i{background:#e3f6ec;color:#0a7a45}.pk.miss .pk-i{background:#fdecec;color:#c02626}
.pk-t{font-weight:550;color:var(--ink-2)}.pk-f{font-size:13px;font-weight:600}
.upl{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px;align-items:center}.upl select{flex:1 1 180px}.upl input[type=file]{flex:2 1 200px}
dl.mini{display:grid;grid-template-columns:96px 1fr;margin:0;font-size:14px}
dl.mini dt,dl.mini dd{margin:0;padding:9px 0;border-bottom:1px solid var(--line-2)}dl.mini dt{color:var(--muted)}dl.mini dd{font-weight:500}
dl.mini dt:last-of-type,dl.mini dd:last-of-type{border-bottom:0}
button.link{background:none;border:0;box-shadow:none;padding:0 0 0 8px;min-height:0;color:var(--brand);font-weight:600;font-size:13px;cursor:pointer}
button.link:hover{text-decoration:underline;background:none;transform:none}
.bill-tabs{display:flex;gap:10px;align-items:stretch;flex-wrap:wrap;margin:0 0 14px}
.bill-tabs>a{display:flex;align-items:center;gap:8px;padding:12px 20px;border-radius:var(--radius-sm,10px);background:#fff;border:1px solid var(--line);color:var(--ink,#0f172a);font-weight:600;font-size:15px;text-decoration:none;box-shadow:var(--shadow-sm)}
.bill-tabs>a .n{background:#eef1f7;border-radius:999px;padding:1px 9px;font-size:13px}.bill-tabs>a small{color:var(--muted);font-weight:500;font-size:13px}
.bill-tabs>a.on{background:var(--brand,#1e3a8a);border-color:var(--brand,#1e3a8a);color:#fff}.bill-tabs>a.on .n{background:rgba(255,255,255,.2)}.bill-tabs>a.on small{color:rgba(255,255,255,.8)}
.bill-tabs .tab-more{margin-left:auto;align-self:center;font-size:13px;color:var(--muted)}
th a.sort{color:inherit;text-decoration:none;display:inline-flex;align-items:center;gap:5px;white-space:nowrap}th a.sort:hover{color:var(--brand,#1e3a8a)}
th a.sort .arr{font-size:10px;opacity:.35}th.sorted a.sort{color:var(--brand,#1e3a8a)}th.sorted a.sort .arr{opacity:1}
.reset-sort{font-size:13.5px;font-weight:600;align-self:center}
.link-co{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.link-co select{min-width:240px;flex:0 1 320px}.link-co input[list]{min-width:260px;flex:1 1 340px}.co-sug{flex-basis:100%;display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:13px}.co-sug .chip{padding:4px 10px;font-size:13px;border-radius:999px;background:#fff;color:var(--brand,#1e3a8a);border:1px solid var(--line);box-shadow:none;font-weight:600}.co-sug .chip:hover{border-color:var(--brand,#1e3a8a)}.co-sug .chip.bad{color:var(--bad);border-color:#f5c2c2}.link-co a{font-size:13.5px;font-weight:600;display:inline-flex;align-items:center;gap:4px}
/* Little things */
.ico{vertical-align:middle}
.btn .ico,button .ico{margin-left:-2px}
.amount-big{font-size:22px;font-weight:700;letter-spacing:-.02em}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.02em}
/* Small screens */
@media (max-width:1100px){.panels{grid-template-columns:1fr}}
@media (max-width:900px){
  .login-wrap{grid-template-columns:1fr}
  .login-side{padding:32px 28px;min-height:auto}
  .login-side h2{font-size:28px}.login-side ul,.login-side small{display:none}
  .login-side img{height:44px;margin-bottom:28px}
}
@media (max-width:860px){
  body.app{display:block}
  .side{position:sticky;top:0;z-index:20;height:auto;flex-direction:row;flex-wrap:wrap;align-items:center;gap:0 8px;padding:10px 14px 8px}
  .side-brand{padding:4px 4px}.side-brand img{height:32px}
  .side-nav{order:3;width:100%;flex-direction:row;overflow-x:auto;scrollbar-width:none;gap:4px;padding-top:8px}
  .side-nav::-webkit-scrollbar{display:none}
  .side-nav a{height:36px;padding:0 12px;white-space:nowrap;gap:8px}
  .side-nav a.on::before{display:none}
  .side-foot{margin:0 0 0 auto;flex-direction:row;align-items:center;border:0;padding:0;gap:8px}
  .side-user .who,.side-secure,.side-logout span{display:none}
  button.side-logout{width:40px;padding:0;justify-content:center}
  .shell main{padding:24px 16px 48px}.shell footer{padding:0 16px 28px}
  .toast{left:16px;right:16px;top:12px}
  .kpis{grid-template-columns:repeat(2,1fr);gap:10px}.kpi{padding:16px}.kpi .n{font-size:22px}.chip-ico{width:30px;height:30px}
}
@media (max-width:760px){
  table.stack tr:has(th){display:none}
  table.stack,table.stack tbody,table.stack tr,table.stack td{display:block;width:100%}
  table.stack tr{padding:14px 18px;border-bottom:1px solid var(--line-2)}
  table.stack tr:last-child{border-bottom:0}
  table.stack td{border:0;padding:3px 0}
  table.stack td[data-l]::before{content:attr(data-l) ": ";color:var(--muted);font-size:12px;font-weight:500}
  table.stack td.num{text-align:left;font-size:16px}
  .topbar-inner{flex-wrap:wrap;gap:0 12px;padding:0 16px}
  .brand{min-height:60px}
  .brand img{height:32px}
  .nav{order:3;width:100%;margin:0 -16px;padding:6px 10px 10px}
  .nav a{height:34px;padding:0 12px}
  .user .who{display:none}
  main{padding:24px 16px 48px}
  footer{padding:0 16px 32px}
  h1{font-size:23px}
  .grid{grid-template-columns:1fr;gap:6px;padding:20px}
  .grid > span:empty{display:none}
  .grid label{margin-top:8px}
  .dl{grid-template-columns:1fr;padding:6px 20px}.dl dt{padding-bottom:0;border-bottom:0}.dl dd{padding-top:2px}
  .cards{grid-template-columns:repeat(2,1fr);gap:10px}
  .card{padding:16px}
  .card .n{font-size:24px}
  .filters input{min-width:0}
}
/* ===== Corporate theme: one calm navy, flat surfaces, square-ish corners, restrained type. Overrides the styles above. ===== */
:root{--navy:#0a1f44;--navy-2:#12306b;--brand:#0b3a8c;--ink:#111827;--ink-2:#374151;--muted:#6b7280;--faint:#9ca3af;--line:#e5e7eb;--line-2:#f0f1f4;--bg:#f6f7f9;
--radius:8px;--radius-sm:6px;--shadow-sm:none;--shadow:0 1px 2px rgba(17,24,39,.04);--shadow-lg:0 1px 3px rgba(17,24,39,.08);--focus:0 0 0 3px rgba(11,58,140,.15)}
body{font-size:14px;letter-spacing:0;font-feature-settings:"tnum" 1}
body.app{background:var(--bg)}
h1{font-weight:600;letter-spacing:-.015em}h2{font-size:15px;font-weight:600;margin:32px 0 10px}
h2.sec{font-size:15px}
a{color:var(--brand)}
/* Sidebar: solid navy, simple active marker */
.side{background:var(--navy);padding:20px 12px 14px;box-shadow:none;border-right:1px solid #0d2552}
.side-brand{padding:4px 10px 24px;border-bottom:1px solid rgba(255,255,255,.08);margin-bottom:10px}
.side-brand img{height:34px}
.side-nav a{height:38px;border-radius:6px;font-size:13.5px;color:rgba(255,255,255,.72)}
.side-nav a:hover{background:rgba(255,255,255,.06)}
.side-nav a.on{background:rgba(255,255,255,.1);box-shadow:none;font-weight:600}
.side-nav a.on::before{left:-12px;top:8px;bottom:8px;width:3px;background:#fff;border-radius:0 2px 2px 0}
.side .avatar,.avatar{background:#1d3f86;box-shadow:none;font-size:12px}
button.side-logout{height:36px;border-radius:6px;border-color:rgba(255,255,255,.14)}
/* App bar above every page */
.appbar{display:flex;align-items:center;justify-content:space-between;gap:16px;height:56px;padding:0 48px;background:#fff;border-bottom:1px solid var(--line);position:sticky;top:0;z-index:5}
.appbar .crumb{font-size:13px;color:var(--muted)}.appbar .crumb b{color:var(--ink);font-weight:600}
.appbar .meta{display:flex;align-items:center;gap:14px;font-size:12.5px;color:var(--muted)}
.appbar .meta .sep{width:1px;height:18px;background:var(--line)}
.appbar .meta .ico{color:#047857}
.shell main{padding:32px 48px 56px}
/* Page header: plain, no banner */
.ph{background:none;color:var(--ink);padding:0 0 20px;border-radius:0;box-shadow:none;border-bottom:1px solid var(--line);margin-bottom:24px;align-items:flex-end;overflow:visible}
.ph::before,.ph-art{display:none}
.ph h1{color:var(--ink);font-size:24px;font-weight:600}
.ph .lede{color:var(--muted);font-size:14px;max-width:760px}
.ph .eyebrow,.ph .eyebrow a,.eyebrow{color:var(--muted);font-size:11.5px;font-weight:600;letter-spacing:.08em;text-transform:uppercase}
.ph .muted{color:var(--muted)}
.ph .pill{background:var(--info-bg);color:var(--info);border-color:transparent}
.ph .btn,.ph button{background:var(--brand);color:#fff;border-color:var(--brand)}
.ph .btn:hover,.ph button:hover{background:var(--navy-2);color:#fff}
.ph .btn.secondary,.ph button.secondary{background:#fff;color:var(--ink);border-color:#d1d5db}
.ph .btn.secondary:hover,.ph button.secondary:hover{background:#f9fafb;color:var(--ink)}
.ph button.danger{background:#fff;color:var(--bad);border-color:#f3c4c4}
/* Buttons and fields */
button,.btn{height:38px;border-radius:6px;font-weight:600;font-size:13.5px;box-shadow:none;background:var(--brand);border-color:var(--brand)}
button:hover,.btn:hover{background:var(--navy-2)}
button:active,.btn:active{transform:none}
button.secondary,.btn.secondary{border-color:#d1d5db;box-shadow:none}
input,select,textarea{border-radius:6px;border-color:#d1d5db}
/* KPI cards: white, quiet */
.kpis{gap:14px}
.kpi{border-radius:8px;padding:18px 20px;box-shadow:var(--shadow)}
.kpi::after{display:none}
.kpi:hover,a.kpi:hover{transform:none;box-shadow:var(--shadow-lg);border-color:#cbd5e1}
.kpi .n{font-size:26px;font-weight:600;color:var(--navy)}
.kpi-top .l{font-size:11.5px;font-weight:600;text-transform:uppercase;letter-spacing:.07em;color:var(--muted)}
.chip-ico,.c-blue,.c-amber,.c-green,.c-violet,.c-red{background:#f3f4f6;color:#4b5563;width:30px;height:30px;border-radius:6px}
/* Tables */
.tw{border-radius:8px}
th{background:#f9fafb;font-size:11px;letter-spacing:.06em;color:#6b7280}
th,td{padding:12px 16px}
tr:hover td{background:#fafbfc}
/* Status labels: squared */
.pill{border-radius:4px;font-size:11.5px;padding:2px 8px 2px 7px;border:0}
.pill::before{width:5px;height:5px}
/* Flash and toast */
.toast{border-radius:8px;background:var(--navy)}
/* Quote page */
.trust{border-radius:8px;box-shadow:none;font-weight:500;color:var(--ink-2);background:#fff}
.trust .ico{color:#047857}
ol.steps li{border-radius:8px;box-shadow:none}
ol.steps li:hover{transform:none;box-shadow:none}
ol.steps li span{width:32px;height:32px;border-radius:6px;background:var(--navy);box-shadow:none;font-size:14px}
ol.steps li:not(:last-child)::after{border-top:1px solid var(--line)}
.qf{background:#fff;border:1px solid var(--line);border-radius:10px;box-shadow:0 1px 3px rgba(17,24,39,.06)}
.qf-head{background:#fff;padding:18px 26px}
.qf-head b{font-size:16px;font-weight:600}
.qf .live{border-radius:4px}
.qf-steps li i{border-radius:6px!important}.qf-steps li.on i{background:var(--navy);box-shadow:none}.qf-steps li.on{border-color:var(--navy)}
.ph:has(.row){background:none}
.qf-btn{border-radius:6px!important;background:var(--brand)!important;box-shadow:none!important}
.qf-btn:hover{background:var(--navy-2)!important;transform:none!important}
.qf-ghost{border-radius:6px!important}
.qf-inp input,.qf-inp select{border-radius:6px;min-height:44px;border-width:1px;background-color:#fff}
.qf-opt span,.qf-opt{border-radius:6px!important}
.qf-hint{border-radius:6px;background:#f3f6fb;border-color:#dfe6f2;color:#1f3a68}
.qf-price{color:var(--navy)!important;-webkit-text-fill-color:currentColor!important;background:none!important}
.quote-wrap{background:#fff;border:1px solid var(--line);border-radius:10px;box-shadow:none}
/* Progress tracker */
.trk i.on{background:var(--brand)}.trk i.cur::after{border-color:var(--brand)}
/* Marketing, earnings, statements */
.mk-card{border-radius:8px}
.rank{border-radius:4px}
/* Sign-in: solid navy panel, no illustration */
.login-side{background:var(--navy)!important}
.login-side::after,.login-side .art{display:none}
.login-side .badge{border-radius:4px;background:rgba(255,255,255,.1)}
.login button{border-radius:6px}
/* Public pages */
.pub-top{background:var(--navy)}
.pub-hero h1{font-weight:600;font-size:28px}
.flyer{border-radius:8px}.flyer-top{background:var(--navy)}
.statement{border-radius:8px}
.trk{min-width:110px}.trk-t{white-space:normal;max-width:190px}
@media (max-width:860px){.appbar{padding:0 18px}.shell main{padding:24px 18px 40px}}
`;

export interface PageOpts {
  title: string;
  nav?: [string, string][];
  active?: string;
  /** Who is logged in: main line and an optional second line. */
  who?: string;
  whoSub?: string;
  flash?: string;
  error?: string;
  brand?: Brand;
  /** Extra tags for <head>, e.g. the quote widget's resize script. */
  head?: Raw;
}

const initials = (s: string) =>
  s.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

export function brandMark(b: Brand): Raw {
  // The logo on its own: it already says the company name (alt text keeps it for screen readers).
  return b.logoUrl ? html`<img src="${b.logoUrl}" alt="${b.name}">` : html`<span class="mark">${initials(b.name)}</span><span>${b.name}</span>`;
}

/** Wraps every table so wide ones scroll sideways on small screens. */
const wrapTables = (s: string) =>
  s
    .replace(/<table(\s|>)/g, '<div class="tw"><table$1')
    .replace(/<\/table>/g, '</table></div>')
    .replace(/<div class="ph">/g, '<div class="ph">');

export function page(opts: PageOpts, body: Raw): string {
  const b = opts.brand ?? DEFAULT_BRAND;
  const nav = opts.nav ?? [];
  const style = raw(CSS.replace('--brand:#1e3a8a', `--brand:${safeColor(b.color)}`));
  const head = html`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${opts.title} · ${b.name}</title><style>${style}</style>${opts.head ?? ''}</head>`;
  const notices = html`${opts.flash ? html`<div class="flash">${opts.flash}</div>` : ''}${opts.error ? html`<div class="flash err">${opts.error}</div>` : ''}`;
  if (!nav.length) {
    return html`${head}<body>${raw('<!--email_off-->')}<div class="login-wrap">
<aside class="login-side">${b.logoUrl ? html`<img src="${b.logoUrl}" alt="${b.name}">` : html`<span class="brand">${b.name}</span>`}
<div><span class="badge">Moving Partner Program</span><h2>Car shipping quotes for your moving customers.</h2><p>Price a vehicle in seconds, book it for your customer, and follow every shipment you referred.</p>
<ul><li>Instant quotes from Ship Guy's live pricing</li><li>A private login for everyone on your team</li><li>Every referral credited to your company</li></ul><div class="art">${raw(CARRIER)}</div></div>
<small>© ${new Date().getFullYear()} ${b.name}</small></aside>
<div class="login-main"><div class="login">${notices}${body}</div></div></div>${raw('<!--/email_off-->')}</body></html>`.s;
  }
  const side = html`<aside class="side">
<a class="side-brand" href="${nav[0][0]}">${brandMark(b)}</a>
<nav class="side-nav">${nav.map(([href, label]) => html`<a href="${href}" class="${opts.active === href ? 'on' : ''}">${icon(NAV_ICON[href] ?? 'arrow')}<span>${label}</span></a>`)}</nav>
<div class="side-foot"><div class="side-user"><span class="avatar">${initials(opts.who ?? '')}</span><div class="who"><b>${opts.who}</b>${opts.whoSub ? html`<span>${opts.whoSub}</span>` : ''}</div></div>
<form method="post" action="/logout"><button class="side-logout" title="Log out">${icon('logout', 17)}<span>Log out</span></button></form>
<div class="side-secure">${icon('lock', 13)} Ship Guy Partner Portal</div></div>
</aside>`;
  const toast = opts.flash ? html`<div class="toast" role="status">${icon('check', 18)}<span>${opts.flash}</span></div>` : '';
  const err = opts.error ? html`<div class="flash err">${icon('alert', 18)}<span>${opts.error}</span></div>` : '';
  // The email_off markers (and no-transform on the response) keep Cloudflare from turning addresses into "[email protected]",
  // whose decoder script our CSP blocks.
  const today = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });
  const crumb = nav.find(([h]) => h === opts.active)?.[1];
  return html`${head}<body class="app">${raw('<!--email_off-->')}${side}<div class="shell"><header class="appbar"><div class="crumb">${opts.whoSub ?? b.name}${crumb ? html` / <b>${crumb}</b>` : ''}</div><div class="meta"><span>${today}</span><span class="sep"></span><span>${icon('lock', 13)} Secure partner portal</span></div></header><main>${toast}${err}${raw(wrapTables(body.s))}</main><footer>© ${new Date().getFullYear()} ${b.name} · Moving partner portal</footer></div>${raw('<!--/email_off-->')}</body></html>`.s;
}

/** A page anyone can open without signing in: a moving company's quote page, a flyer. */
export function publicPage(opts: { title: string; head?: Raw; partner?: string; bare?: boolean }, body: Raw): string {
  const style = raw(CSS);
  return html`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${opts.title}</title><style>${style}</style>${opts.head ?? ''}</head><body class="pub">${raw('<!--email_off-->')}
${opts.bare ? '' : html`<header class="pub-top"><img src="${LOGO_URL}" alt="Ship Guy"><span>${opts.partner ? html`Car shipping for <b>${opts.partner}</b> customers` : 'Car shipping'}</span></header>`}
<main class="pub-main">${body}</main>${opts.bare ? '' : html`<footer class="pub-foot">© ${new Date().getFullYear()} Ship Guy Logistics · Licensed and insured auto transport</footer>`}${raw('<!--/email_off-->')}</body></html>`.s;
}

export const pill = (s: string | null | undefined, label?: string) => html`<span class="pill s-${s ?? 'no'}">${label ?? s ?? '-'}</span>`;
