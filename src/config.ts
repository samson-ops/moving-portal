// All runtime settings come from environment variables. See .env.example.
function env(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined) throw new Error(`Missing environment variable ${name}`);
  return v;
}

export const config = {
  databaseUrl: () => env('DATABASE_URL', 'postgres://localhost:5432/moving_portal'),
  port: () => Number(env('PORT', '3000')),
  /** 32 random bytes, base64. Encrypts the 6-digit sign-in secrets. */
  encryptionKey: () => env('ENCRYPTION_KEY', ''),
  /** The previous key, only while changing keys. */
  encryptionKeyOld: () => env('ENCRYPTION_KEY_OLD', ''),
  cookieSecure: () => env('COOKIE_SECURE', 'false') === 'true',
  /** Ask Ship Guy admins for a 6-digit code from an authenticator app at sign-in. */
  admin2fa: () => env('ADMIN_2FA', 'false') === 'true',
  /** Ask moving company logins for a 6-digit code too. */
  partner2fa: () => env('PARTNER_2FA', 'false') === 'true',
  sessionHours: () => Number(env('SESSION_HOURS', '12')),
  businessTz: () => env('BUSINESS_TZ', 'America/New_York'),
  companyName: () => env('COMPANY_NAME', 'Ship Guy'),
  /** The quote widget, as embedded on shipguy.com. A partner's widget key is added to this address. */
  widgetUrl: () => env('WIDGET_URL', 'https://widget.berocker.com'),
  widgetApiBase: () => env('WIDGET_API_BASE', 'https://app.shipguy.com'),
  widgetTheme: () => env('WIDGET_THEME', 'default'),
  /** The shared Ship Guy widget key, used for a moving company that doesn't have its own lead source yet.
   *  Quotes work on it, but its leads aren't credited to any one company. Set in Render, not in the code. */
  widgetDefaultKey: () => env('WIDGET_DEFAULT_KEY', '6b19b09032299').trim(),
  /** The BeRocker vehicle database (year, make, model lists) and its public key, as on shipguy.com. */
  vehicleApiUrl: () => env('VEHICLE_API_URL', 'https://app.berocker.com/api/v1/vehicles'),
  vehicleApiKey: () => env('VEHICLE_API_KEY', 'bvk_vNxhnCfzk1XKqztmtfnf1exrm0aZmormR9smaNJdGoniaaQg'),
  /** Booking links from the pricing service are only shown if they point at these hosts. */
  bookingHosts: () => env('BOOKING_HOSTS', 'shipguy.com,berocker.com').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean),
  /** "form" (the portal's own Ship Guy styled quote form) or "widget" (the embedded BeRocker widget). */
  quoteMode: () => (env('QUOTE_MODE', 'form') === 'widget' ? 'widget' : 'form'),
  /** The CRM's MCP address and a read-only access key, to show each partner the leads it referred. */
  crmMcpUrl: () => env('CRM_MCP_URL', ''),
  crmMcpKey: () => env('CRM_MCP_KEY', ''),
  /** How long a partner's referral list is kept before it is read from the CRM again. */
  crmCacheSeconds: () => Number(env('CRM_CACHE_SECONDS', '120')),
  /** Moving companies that sign up wait for an admin's approval before they can quote. */
  signupApproval: () => env('SIGNUP_APPROVAL', 'true') !== 'false',
  /** Ship Guy's phone number, shown to partners for help with a quote. */
  supportPhone: () => env('SUPPORT_PHONE', ''),
  /** Email alerts to moving companies, sent through Resend (resend.com). Off while RESEND_API_KEY is empty. */
  resendApiKey: () => env('RESEND_API_KEY', ''),
  mailFrom: () => env('MAIL_FROM', 'Ship Guy Partners <partners@shipguy.com>'),
  /** The portal's own address, for links in emails and on flyers. */
  publicUrl: () => env('PUBLIC_URL', 'https://moving.shipguy.com').replace(/\/$/, ''),
  /** How often (minutes) to look for shipment milestones to email about. 0 turns the check off. */
  alertMinutes: () => Number(env('ALERT_MINUTES', '10')),
  /** Earned referral fees, in dollars, after which a company must give its W-9 before it can be paid. */
  w9ThresholdCents: () => Math.round(Number(env('W9_THRESHOLD', '1000')) * 100),
};
