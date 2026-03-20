require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─── Core Stripe Audit Engine ───────────────────────────────────────────────

async function runStripeAudit(apiKey) {
  const Stripe = require('stripe');
  const stripe = Stripe(apiKey);

  const results = {
    accountName: '',
    auditedAt: new Date().toISOString(),
    summary: {},
    complexityScore: 0,
    complexityLabel: '',
    sections: {}
  };

  // ── 1. Account Info ──────────────────────────────────────────────────────
  const account = await stripe.accounts.retrieve();
  results.accountName = account.business_profile?.name || account.email || 'Your Stripe Account';

  // ── 2. Products & Prices ─────────────────────────────────────────────────
  const prices = await stripe.prices.list({ limit: 100, active: true });
  const products = await stripe.products.list({ limit: 100, active: true });

  const recurringPrices = prices.data.filter(p => p.type === 'recurring');
  const oneTimePrices   = prices.data.filter(p => p.type === 'one_time');
  const metered         = recurringPrices.filter(p => p.recurring?.usage_type === 'metered');
  const tieredPrices    = prices.data.filter(p => p.billing_scheme === 'tiered');
  const multiCurrency   = [...new Set(prices.data.map(p => p.currency))];

  results.sections.products = {
    title: 'Products & Prices',
    icon: '📦',
    items: [
      { label: 'Active products', value: products.data.length, risk: 'none' },
      { label: 'Recurring prices', value: recurringPrices.length, risk: 'none' },
      { label: 'One-time prices', value: oneTimePrices.length, risk: 'none' },
      { label: 'Metered/usage-based prices', value: metered.length, risk: metered.length > 0 ? 'high' : 'none', note: metered.length > 0 ? 'Metered billing requires manual recreation on target platform — usage records cannot be migrated automatically.' : null },
      { label: 'Tiered pricing schemes', value: tieredPrices.length, risk: tieredPrices.length > 0 ? 'medium' : 'none', note: tieredPrices.length > 0 ? 'Tiered price structures need careful mapping — tier boundaries vary per platform.' : null },
      { label: 'Currencies in use', value: multiCurrency.join(', ').toUpperCase(), risk: multiCurrency.length > 1 ? 'medium' : 'none', note: multiCurrency.length > 1 ? 'Multi-currency setups require platform-specific configuration on target.' : null },
    ]
  };

  // ── 3. Subscriptions ─────────────────────────────────────────────────────
  const subscriptions = await stripe.subscriptions.list({ limit: 100, status: 'all' });
  const active    = subscriptions.data.filter(s => s.status === 'active');
  const trialing  = subscriptions.data.filter(s => s.status === 'trialing');
  const pastDue   = subscriptions.data.filter(s => s.status === 'past_due');
  const multiPlan = subscriptions.data.filter(s => s.items.data.length > 1);
  const withTrial = subscriptions.data.filter(s => s.trial_end !== null);

  results.sections.subscriptions = {
    title: 'Subscriptions',
    icon: '🔄',
    items: [
      { label: 'Active subscriptions', value: active.length, risk: 'none' },
      { label: 'Trialing subscriptions', value: trialing.length, risk: trialing.length > 0 ? 'medium' : 'none', note: trialing.length > 0 ? 'Trial end dates must be preserved exactly — mismatches cause unexpected charges for customers.' : null },
      { label: 'Past-due subscriptions', value: pastDue.length, risk: pastDue.length > 0 ? 'medium' : 'none', note: pastDue.length > 0 ? 'Past-due subs must be migrated with dunning state intact or customers may be double-charged.' : null },
      { label: 'Multi-plan subscriptions', value: multiPlan.length, risk: multiPlan.length > 0 ? 'high' : 'none', note: multiPlan.length > 0 ? 'Multiple items per subscription are not supported by all platforms — requires manual splitting.' : null },
      { label: 'Subscriptions with trial history', value: withTrial.length, risk: 'none' },
      { label: 'Total subscription records', value: subscriptions.data.length, risk: 'none' },
    ]
  };

  // ── 4. Coupons & Promotions ───────────────────────────────────────────────
  const coupons = await stripe.coupons.list({ limit: 100 });
  const promoCodes = await stripe.promotionCodes.list({ limit: 100 });
  const percentOff = coupons.data.filter(c => c.percent_off !== null);
  const amountOff  = coupons.data.filter(c => c.amount_off !== null);
  const forever    = coupons.data.filter(c => c.duration === 'forever');
  const repeating  = coupons.data.filter(c => c.duration === 'repeating');

  results.sections.coupons = {
    title: 'Coupons & Promotions',
    icon: '🏷️',
    items: [
      { label: 'Total coupons', value: coupons.data.length, risk: coupons.data.length > 0 ? 'medium' : 'none', note: coupons.data.length > 0 ? 'All coupon logic must be recreated manually on target platform. Codes applied to active subscriptions must be preserved.' : null },
      { label: 'Promotion codes', value: promoCodes.data.length, risk: 'none' },
      { label: '% discount coupons', value: percentOff.length, risk: 'none' },
      { label: 'Fixed-amount coupons', value: amountOff.length, risk: amountOff.length > 0 ? 'medium' : 'none', note: amountOff.length > 0 ? 'Fixed-amount coupons tied to specific currencies need re-mapping per currency on target.' : null },
      { label: 'Forever-duration coupons', value: forever.length, risk: forever.length > 0 ? 'high' : 'none', note: forever.length > 0 ? '"Forever" coupons applied to active subscriptions must persist post-migration or customers will see price increases.' : null },
      { label: 'Repeating-duration coupons', value: repeating.length, risk: repeating.length > 0 ? 'medium' : 'none', note: repeating.length > 0 ? 'Repeating coupons require duration tracking — remaining cycles must be preserved.' : null },
    ]
  };

  // ── 5. Payment Methods ────────────────────────────────────────────────────
  const customers = await stripe.customers.list({ limit: 100 });
  const paymentMethods = await stripe.paymentMethods.list({ limit: 100, type: 'card' });

  // Sample payment method types from recent payment intents
  let sepaCount = 0, backsCount = 0, achCount = 0;
  try {
    const pmSepa  = await stripe.paymentMethods.list({ limit: 100, type: 'sepa_debit' });
    const pmBacs  = await stripe.paymentMethods.list({ limit: 100, type: 'bacs_debit' });
    const pmAch   = await stripe.paymentMethods.list({ limit: 100, type: 'us_bank_account' });
    sepaCount  = pmSepa.data.length;
    backsCount = pmBacs.data.length;
    achCount   = pmAch.data.length;
  } catch(e) { /* ignore if not enabled */ }

  const hasAltPayments = sepaCount > 0 || backsCount > 0 || achCount > 0;

  results.sections.payments = {
    title: 'Payment Methods',
    icon: '💳',
    items: [
      { label: 'Total customers', value: customers.data.length, risk: 'none' },
      { label: 'Card payment methods on file', value: paymentMethods.data.length, risk: 'none', note: 'Cards migrate via Stripe\'s card migration API — requires Stripe approval (1–3 business days).' },
      { label: 'SEPA Debit mandates', value: sepaCount, risk: sepaCount > 0 ? 'high' : 'none', note: sepaCount > 0 ? 'SEPA mandates cannot be programmatically migrated — customers must re-authorise on target platform.' : null },
      { label: 'Bacs Debit mandates', value: backsCount, risk: backsCount > 0 ? 'high' : 'none', note: backsCount > 0 ? 'Bacs mandates are non-transferable — new mandate collection required from affected customers.' : null },
      { label: 'ACH bank accounts', value: achCount, risk: achCount > 0 ? 'high' : 'none', note: achCount > 0 ? 'ACH authorisations cannot be moved between payment processors — customers must re-verify.' : null },
    ]
  };

  // ── 6. Webhooks ───────────────────────────────────────────────────────────
  const webhooks = await stripe.webhookEndpoints.list({ limit: 100 });
  const enabledHooks  = webhooks.data.filter(w => w.status === 'enabled');
  const disabledHooks = webhooks.data.filter(w => w.status === 'disabled');
  const allEvents     = [...new Set(webhooks.data.flatMap(w => w.enabled_events))];
  const criticalEvents = ['customer.subscription.updated','customer.subscription.deleted','invoice.payment_succeeded','invoice.payment_failed','customer.subscription.trial_will_end'];
  const hasCritical   = criticalEvents.filter(e => allEvents.includes(e));

  results.sections.webhooks = {
    title: 'Webhooks & Integrations',
    icon: '🔗',
    items: [
      { label: 'Active webhook endpoints', value: enabledHooks.length, risk: enabledHooks.length === 0 ? 'medium' : 'none', note: enabledHooks.length === 0 ? 'No webhooks detected — your app may rely on polling instead. Verify event handling before migration.' : null },
      { label: 'Disabled endpoints', value: disabledHooks.length, risk: 'none' },
      { label: 'Total event types subscribed', value: allEvents.length, risk: 'none' },
      { label: 'Critical billing events covered', value: `${hasCritical.length} / ${criticalEvents.length}`, risk: hasCritical.length < criticalEvents.length ? 'medium' : 'none', note: hasCritical.length < criticalEvents.length ? `Missing critical events: ${criticalEvents.filter(e => !allEvents.includes(e)).join(', ')}` : null },
    ]
  };

  // ── 7. Complexity Score ───────────────────────────────────────────────────
  let score = 0;
  if (metered.length > 0)          score += 25;
  if (tieredPrices.length > 0)     score += 15;
  if (multiCurrency.length > 1)    score += 10;
  if (multiPlan.length > 0)        score += 20;
  if (forever.length > 0)          score += 15;
  if (hasAltPayments)              score += 30;
  if (trialing.length > 0)         score += 10;
  if (pastDue.length > 0)          score += 10;
  if (coupons.data.length > 5)     score += 10;
  score = Math.min(score, 100);

  results.complexityScore = score;
  results.complexityLabel = score < 30 ? 'Low' : score < 60 ? 'Medium' : score < 80 ? 'High' : 'Critical';

  results.summary = {
    products:      products.data.length,
    subscriptions: active.length,
    customers:     customers.data.length,
    coupons:       coupons.data.length,
    webhooks:      enabledHooks.length,
    highRiskItems: Object.values(results.sections)
      .flatMap(s => s.items)
      .filter(i => i.risk === 'high').length,
    mediumRiskItems: Object.values(results.sections)
      .flatMap(s => s.items)
      .filter(i => i.risk === 'medium').length,
  };

  return results;
}

// ─── Routes ──────────────────────────────────────────────────────────────────

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.post('/api/audit', async (req, res) => {
  const { apiKey } = req.body;

  if (!apiKey || !apiKey.startsWith('rk_')) {
    return res.status(400).json({
      error: 'Please provide a valid Stripe Restricted API key (starts with rk_). Never use your secret key.'
    });
  }

  try {
    const results = await runStripeAudit(apiKey);
    res.json({ success: true, data: results });
  } catch (err) {
    if (err.type === 'StripeAuthenticationError') {
      return res.status(401).json({ error: 'Invalid API key. Please check your Stripe Restricted key.' });
    }
    console.error('Audit error:', err.message);
    res.status(500).json({ error: 'Audit failed: ' + err.message });
  }
});

// ─── Start ────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n🔍 Stripe Auditor running at http://localhost:${PORT}\n`);
});
