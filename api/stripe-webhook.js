import Stripe from 'stripe';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

/**
 * POST /api/stripe-webhook
 *
 * Vercel env:
 *   STRIPE_SECRET_KEY
 *   STRIPE_WEBHOOK_SECRET
 *   RESEND_API_KEY
 *   RESEND_FROM_EMAIL or REFUND_FROM_EMAIL (verified domain)
 *   FIREBASE_SERVICE_ACCOUNT_JSON (for studio purchase unlock)
 *   FIREBASE_APP_ID (optional, default zortius-v2)
 *
 * Stripe → Webhooks → https://www.zortius.com/api/stripe-webhook
 * Events: checkout.session.completed, refund.created, charge.refunded
 */

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '', {
  apiVersion: '2024-11-20.acacia',
});

const APP_ID = process.env.FIREBASE_APP_ID || 'zortius-v2';

export const config = {
  api: { bodyParser: false },
};

function initAdmin() {
  if (getApps().length) return getApps()[0];
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    const sa = JSON.parse(raw);
    return initializeApp({ credential: cert(sa) });
  } catch (e) {
    console.error('FIREBASE_SERVICE_ACCOUNT_JSON invalid', e);
    return null;
  }
}

async function buffer(readable) {
  const chunks = [];
  for await (const chunk of readable) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

async function sendEmail({ to, subject, text, html }) {
  const key = process.env.RESEND_API_KEY;
  if (!key || !to) return { skipped: true };
  const from = process.env.RESEND_FROM_EMAIL || process.env.REFUND_FROM_EMAIL || 'hello@zortius.com';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: `Zortius <${from}>`,
      to: [to],
      subject,
      text,
      html: html || undefined,
    }),
  });
  if (!res.ok) {
    const t = await res.text();
    console.error('Resend failed', res.status, t);
    return { ok: false };
  }
  return { ok: true };
}

async function unlockStudioPurchase(session) {
  const meta = session.metadata || {};
  const gameId = (meta.gameId || '').trim();
  const userId = (meta.userId || '').trim();
  const email = (session.customer_email || session.customer_details?.email || '').toLowerCase().trim();
  const gameTitle = (meta.gameTitle || 'Your game').trim();
  const sessionId = session.id;

  if (!gameId) {
    console.warn('studio_download session missing gameId', sessionId);
    return;
  }

  // Record purchase in Firestore (idempotent by session id)
  if (initAdmin()) {
    const db = getFirestore();
    const col = db.collection('artifacts').doc(APP_ID).collection('studioPurchases');
    const existing = await col.where('sessionId', '==', sessionId).limit(1).get();
    if (existing.empty) {
      await col.add({
        userId: userId || null,
        email: email || null,
        gameId,
        gameTitle,
        sessionId,
        status: 'paid',
        amountTotal: session.amount_total != null ? session.amount_total / 100 : null,
        currency: session.currency || 'gbp',
        createdAt: new Date().toISOString(),
        source: 'stripe_webhook',
      });
    }
  } else {
    console.warn('No FIREBASE_SERVICE_ACCOUNT_JSON — studio purchase not written to Firestore');
  }

  // Safe email: link to Studios library, not a raw file URL (avoids public link leaks in inboxes)
  if (email) {
    const amount =
      session.amount_total != null ? `£${(session.amount_total / 100).toFixed(2)}` : '';
    const text = [
      `Thanks for your purchase from Zortius Studios.`,
      '',
      `Title: ${gameTitle}`,
      amount ? `Amount: ${amount}` : '',
      sessionId ? `Reference: ${sessionId}` : '',
      '',
      'Your download is unlocked on your account.',
      '1. Open https://studios.zortius.com',
      '2. Sign in with the same email you used at checkout',
      '3. Open the game and press Download',
      '',
      'Keep this email for your records.',
      '',
      '— Zortius Studios',
      'hello@zortius.com',
    ]
      .filter(Boolean)
      .join('\n');

    await sendEmail({
      to: email,
      subject: `Download ready: ${gameTitle}`,
      text,
      html: `<p>Thanks for your purchase from <strong>Zortius Studios</strong>.</p>
<p><strong>${gameTitle}</strong>${amount ? ` · ${amount}` : ''}</p>
<p>Your download is unlocked on your account.</p>
<ol>
<li>Open <a href="https://studios.zortius.com">studios.zortius.com</a></li>
<li>Sign in with the same email you used at checkout</li>
<li>Open the game and press <strong>Download</strong></li>
</ol>
<p style="color:#666;font-size:12px">Reference: ${sessionId || '—'}</p>
<p>— Zortius Studios</p>`,
    });
  }
}

async function sendRefundEmail({ to, amountGbp, currency, paymentIntentId, reason }) {
  if (!to) return { skipped: true };
  const amount =
    amountGbp != null ? `£${Number(amountGbp).toFixed(2)}` : 'the payment amount';
  const origin = process.env.CHECKOUT_ORIGIN || 'https://www.zortius.com';
  const text = [
    'Your Zortius refund has been processed.',
    '',
    `Amount: ${amount}${currency && currency !== 'gbp' ? ` (${currency})` : ''}`,
    paymentIntentId ? `Reference: ${paymentIntentId}` : '',
    reason ? `Note: ${reason}` : '',
    '',
    'Refunds usually appear on your statement in 5–10 business days.',
    '',
    `Order history: ${origin}/account/orders`,
    '',
    '— Zortius',
  ]
    .filter(Boolean)
    .join('\n');

  return sendEmail({
    to,
    subject: 'Your Zortius refund has been processed',
    text,
  });
}

async function handleRefundEvent(event, stripeClient) {
  const obj = event.data.object;
  let to = obj.receipt_email || obj.billing_details?.email || null;
  let amount = null;
  let currency = (obj.currency || 'gbp').toLowerCase();
  let paymentIntentId = obj.payment_intent || null;
  const reason = obj.reason || null;

  if (event.type === 'refund.created' || event.type === 'refund.updated') {
    if (typeof obj.amount === 'number') amount = obj.amount / 100;
    paymentIntentId = obj.payment_intent || paymentIntentId;
  }
  if (event.type === 'charge.refunded') {
    if (typeof obj.amount_refunded === 'number') amount = obj.amount_refunded / 100;
    to = obj.billing_details?.email || obj.receipt_email || to;
    paymentIntentId = obj.payment_intent || paymentIntentId;
  }

  if (!to && paymentIntentId && String(paymentIntentId).startsWith('pi_')) {
    try {
      const pi = await stripeClient.paymentIntents.retrieve(paymentIntentId);
      to = pi.receipt_email || pi.charges?.data?.[0]?.billing_details?.email || null;
      if (!to && pi.customer) {
        const cust = await stripeClient.customers.retrieve(pi.customer);
        if (cust && !cust.deleted) to = cust.email || null;
      }
    } catch (e) {
      console.warn('Could not load payment intent for email', e.message);
    }
  }

  return sendRefundEmail({
    to,
    amountGbp: amount,
    currency,
    paymentIntentId,
    reason,
  });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).send('Method not allowed');
  }

  const sig = req.headers['stripe-signature'];
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!webhookSecret) {
    return res.status(500).send('Webhook secret not configured');
  }
  if (!process.env.STRIPE_SECRET_KEY) {
    return res.status(500).send('Stripe secret not configured');
  }

  let event;
  try {
    const buf = await buffer(req);
    event = stripe.webhooks.constructEvent(buf, sig, webhookSecret);
  } catch (err) {
    console.error('Webhook signature error:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  try {
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object;
      const modeType = session.metadata?.modeType || 'hardware';
      console.log('Paid session', session.id, modeType, session.customer_email, session.amount_total);

      if (modeType === 'studio_download') {
        await unlockStudioPurchase(session);
      }
      // hardware orders: existing client/admin flow; webhook can log only for now
    }

    if (
      event.type === 'refund.created' ||
      event.type === 'charge.refunded' ||
      event.type === 'refund.updated'
    ) {
      await handleRefundEvent(event, stripe);
    }
  } catch (err) {
    console.error('Webhook handler error', err);
  }

  res.status(200).json({ received: true });
}
