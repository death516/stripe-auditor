# 🔍 Stripe Migration Auditor

> **Your lead magnet for MigrateConcierge.** A free tool that scans any Stripe account and produces a migration complexity report — telling SaaS founders exactly what's at risk before they switch billing platforms.

---

## What it does

Users paste a **read-only Stripe Restricted key** and instantly get:

- **Migration Complexity Score** (0–100) — Low / Medium / High / Critical
- **Products & Prices audit** — metered billing, tiered pricing, multi-currency flags
- **Subscriptions audit** — trials, past-due, multi-plan subscriptions
- **Coupons & Promotions audit** — forever/repeating coupons, fixed-amount risks
- **Payment Methods audit** — SEPA, Bacs, ACH migration blockers
- **Webhooks audit** — missing critical billing events

Every finding includes a plain-English explanation of **why it's risky** and what needs manual review.

---

## Stack

| Layer | Tech | Why |
|-------|------|-----|
| Server | Node.js + Express | Minimal, no framework overhead |
| Stripe | `stripe` npm package | Official SDK |
| Frontend | Plain HTML/CSS/JS | Zero build step, ships instantly |
| Deploy | Render.com (free tier) | Free, persistent, custom domain |

**No database.** No auth. No build step. Just `npm start`.

---

## Local Setup

```bash
# 1. Clone
git clone https://github.com/yourusername/stripe-auditor
cd stripe-auditor

# 2. Install dependencies
npm install

# 3. Copy env file (no values needed for v1)
cp .env.example .env

# 4. Start
npm run dev

# Open http://localhost:3000
```

---

## Deploy to Render.com (Free — 5 minutes)

1. Push this repo to GitHub
2. Go to [render.com](https://render.com) → New → Web Service
3. Connect your GitHub repo
4. Settings:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Environment:** Node
   - **Plan:** Free
5. Click Deploy
6. Your auditor is live at `https://your-app.onrender.com`

**Custom domain:** In Render → Settings → Custom Domains → add `migrateconcierge.com`

---

## Security Model

- Users create a **Stripe Restricted Key** with read-only permissions
- The key is sent over HTTPS to your server, used for one API call, then discarded
- **The key is never stored, logged, or persisted anywhere**
- The server has no database — nothing is written to disk
- The restricted key cannot: charge customers, modify subscriptions, access payouts, or create anything

**Recommended key permissions to tell users:**
- Customers: Read
- Subscriptions: Read
- Products: Read
- Prices: Read
- Coupons: Read
- Promotion Codes: Read
- Payment Methods: Read
- Webhook Endpoints: Read

---

## Complexity Score Breakdown

| Factor | Points Added |
|--------|-------------|
| Metered/usage-based prices | +25 |
| Multi-plan subscriptions | +20 |
| Forever-duration coupons on active subs | +15 |
| Tiered pricing schemes | +15 |
| SEPA / Bacs / ACH payment methods | +30 |
| Trialing subscriptions | +10 |
| Past-due subscriptions | +10 |
| Multi-currency pricing | +10 |
| More than 5 coupons | +10 |

Max score: 100. Score is capped at 100.

---

## Monetization Flow

```
Free Audit (this tool)
        ↓
User sees their complexity score + risk items
        ↓
CTA: "Get a Migration Quote" → email capture
        ↓
You email: fixed-price migration offer
  - Starter (≤500 subs): $499 one-time
  - Pro (≤5,000 subs):  $1,499 one-time
  - Enterprise:          Custom
        ↓
Upsell: Health Monitor ($49/mo recurring)
  → 30-day post-migration anomaly alerts
```

---

## Next Steps (Week 3+)

- [ ] Add email capture on the "Get a Quote" CTA → store in a Google Sheet via webhook
- [ ] Build the Stripe → ChaChing migration engine (the paid product)
- [ ] Add a rollback snapshot feature
- [ ] Post the free tool in ChaChing's Discord, Indie Hackers, and X/Twitter

---

## Acquisition Pitch Angle

> "We built the migration layer your sales team promises but can't automate. Every ChaChing/Paddle/Lemon Squeezy visitor who hesitates because of migration complexity is a customer we convert for you."

Target acquirers: **ChaChing, Paddle, Lemon Squeezy, Chargebee, Recurly**

---

Built with ☕ by [your name] · [migrateconcierge.com](https://migrateconcierge.com)
