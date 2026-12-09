# Ship Guy Moving Partner Portal

`moving.shipguy.com`: moving companies that refer car shipments sign in, quote a vehicle for their customer with the same quote widget as shipguy.com, and follow every customer they referred from quote to delivery. Ship Guy admins add the moving companies, give their staff logins and see referrals across all partners.

Built on the same stack and security as the AP portal (`ap-portal`): Node 22, Express, Postgres, server-rendered pages, deployed with a Render Blueprint.

## Sign-up

Moving companies can create their own account at `/signup` (linked from the sign-in page): company, contact, phone, work email, city and moves per month, plus a password. They're signed in straight away. With `SIGNUP_APPROVAL=true` (the default) they see "Your account is being reviewed" until an admin clicks **Approve** on the dashboard or on the company's page; with `false` they can quote immediately. Sign-ups are protected by a hidden bot trap and a limit of 5 per hour from one connection.

**Referral fees.** Set each company's fee (per shipment or per vehicle) on its page under Moving companies. A fee is earned once the referred customer pays Ship Guy (the lead's `paid_at` in the CRM, with money still held after refunds) and is frozen at that day's rate. Refunds or cancellations void an unpaid fee automatically. Admins see what each company is owed under **Referral fees**, tick shipments and record a payment (date, method, reference), void or restore a fee, and export everything as CSV. Company owners see their own fees and payments under **Earnings**.

**W-9 and payouts.** A company is asked for its W-9 (signed electronically under Earnings) only once it has earned $1,000 in referral fees (`W9_THRESHOLD`). From then on, payments to it are on hold until the W-9 is on file. Owners add how they want to be paid (ACH, check or Zelle) under Earnings. Tax IDs and bank details are encrypted with `ENCRYPTION_KEY`, and each admin view of bank details is logged. **1099 totals** exports each company's legal name, tax ID, address and what it was paid in a year, with a flag at $600 or more. Each company has a printable **monthly statement**.

**Shipment tracking and email alerts.** My referrals shows each shipment's progress: booked, carrier assigned, picked up, delivered. Every 10 minutes (`ALERT_MINUTES`) the portal checks the CRM and emails the company's alert recipients (owners by default; anyone can switch it under My account) the first time each milestone happens, plus when Ship Guy pays their fees. Emails go through Resend: set `RESEND_API_KEY` and a `MAIL_FROM` on a domain verified in Resend. Without a key nothing is sent.

**Marketing kit and quote link.** Under Marketing, a company's owner can turn on a public quote page (`/q/<code>`) to share with customers, with a QR code, ready-made text and email, a website badge and a printable flyer. The page shows the price only. It never asks for the customer's phone or email: the lead goes into the CRM under the moving company's contact with a do-not-contact note, and the customer books through the mover. It's limited to 8 quotes an hour per connection and 100 a day per company.

**Leaderboard.** The admin dashboard ranks moving companies by shipments booked this month, with quotes, conversion, booked value and fees earned.

## Teams

Whoever signs a company up (or the first login an admin adds for it) is the company's **owner**. The owner sees **My team** in their portal: they add team members by name and email (a temporary password is shown to them once), reset passwords and turn logins off. Team members quote on the company's key, so their quotes are credited to the company, but can't manage the team. Admins can move the owner role on the company's page. A company waiting for approval can't add its team yet, and a company can have up to 50 active logins.

## How referrals are credited

Each moving company gets **its own lead source in the CRM** (Settings › Lead Management › Lead sources). On the company's page in the portal, enter:

- **CRM lead source ID**: the source's ID.
- **Quote widget key**: that source's widget key (the part after `api_key=` in its widget address).

A company without its own key yet can quote on the shared Ship Guy key (`WIDGET_DEFAULT_KEY`, set in Render), but those leads aren't credited to it.

The partner's quote page loads the shipguy.com widget with that key, so the widget prices the route and creates the lead under the partner's source. The **My referrals** page reads that source's leads back from the CRM (read-only key) and shows only partner-safe fields: lead number, customer name, route, vehicle, pickup and delivery, status and price. Never the customer's phone or email, carrier pay or margin.

## Who can do what

| | Moving company login | Ship Guy admin |
|---|---|---|
| Get a quote | Yes, on their own widget key | Can open any partner's widget |
| Referrals | Their own company's only | Every company, with totals |
| Companies and logins | No | Add companies, add/reset/turn off logins, turn a company off (signs its staff out) |
| Audit log | No | Yes |

## Security

Same as the AP portal: bcrypt passwords (12+ characters), lockout after 5 wrong passwords, per-IP throttling, optional 6-digit codes (`ADMIN_2FA`, `PARTNER_2FA`), sessions ending after 12 hours or 1 hour idle, HttpOnly + SameSite=Strict cookies, cross-site posts refused, HSTS, an append-only audit log. Pages run no scripts except the quote page, whose policy allows only the widget's frame (`WIDGET_URL`) and the portal's own resize script.

## Going live on Render

1. Push this repo to GitHub. In Render: **New › Blueprint**, pick `moving-portal`.
2. When asked, paste `ENCRYPTION_KEY` (`openssl rand -base64 32`; save it in your password manager), the CRM's MCP address and a read-only key (`CRM_MCP_URL`, `CRM_MCP_KEY`), and your `SUPPORT_PHONE`.
3. When the deploy is green, open the service's **Shell** and create your admin login:
   ```
   ADMIN_EMAIL=you@shipguy.com ADMIN_NAME="Samson" ADMIN_PASSWORD='a long password' npm run seed
   ```
4. Sign in, scan the 2-step QR code, then **Moving companies › Add a moving company**, enter its lead source and widget key, and add its staff logins. Give them the temporary password by phone.
5. Custom address: in Render, **Settings › Custom Domains**, add `moving.shipguy.com`, then add the CNAME record Render shows at your DNS provider. Render issues the HTTPS certificate.

## Run it on your computer

```
npm ci
cp .env.example .env   # put a key from `npm run new-key` in ENCRYPTION_KEY
export $(grep -v '^#' .env | xargs)
createdb moving_portal
npm run migrate
ADMIN_EMAIL=you@shipguy.com ADMIN_PASSWORD='a long password' npm run seed
npm run dev
```

Tests: `createdb moving_portal_test && npm test` (the CRM is faked in tests).
