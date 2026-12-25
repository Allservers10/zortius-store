import Stripe from 'stripe';

/**
 * POST /api/create-checkout-session
 * Env: STRIPE_SECRET_KEY
 */
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '', {
  apiVersion: '2024-06-20',
});

const DEFAULT_SHIPPING = Number(process.env.UK_SHIPPING_GBP ?? '5.99');

export default async function handler(req, res) {
  const originHeader = req.headers.origin || '';
  const allowedOrigins = [
    'https://www.zortius.com',
    'https://zortius.com',
    'https://studios.zortius.com',
    'http://localhost:5173',
    'http://localhost:3000',
  ];
  const allowOrigin = allowedOrigins.includes(originHeader)
    ? originHeader
    : 'https://www.zortius.com';
  res.setHeader('Access-Control-Allow-Origin', allowOrigin);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Credentials', 'true');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!process.env.STRIPE_SECRET_KEY) {
    return res.status(500).json({ error: 'Stripe is not configured (STRIPE_SECRET_KEY missing on Vercel)' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body || '{}'); } catch (_) { body = {}; }
  }
  body = body || {};

  const {
    items,
    customerEmail,
    successUrl,
    cancelUrl,
    userId,
    shippingGbp,
    skipShipping,
    modeType,
    metadata: extraMeta,
  } = body;

  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'No items provided' });
  }

  for (const item of items) {
    const price = Number(item.price);
    const qty = Number(item.qty) || 1;
    if (!item.name || !Number.isFinite(price) || price <= 0 || qty < 1 || qty > 99) {
      return res.status(400).json({
        error: `Invalid item: name and price > 0 required (got price=${item.price})`,
      });
    }
    if (price < 0.3) {
      return res.status(400).json({
        error: 'Price must be at least £0.30 for Stripe (or set price to 0 for free download)',
      });
    }
  }

  const isStudio = modeType === 'studio_download' || skipShipping === true;
  const siteOrigin = process.env.CHECKOUT_ORIGIN || 'https://www.zortius.com';

  try {
    const line_items = items.map((item) => {
      const nameParts = [String(item.name || 'Item')];
      if (item.selectedColor) nameParts.push(String(item.selectedColor));
      if (item.selectedType?.label) nameParts.push(String(item.selectedType.label));
      if (item.optionsLabel) nameParts.push(String(item.optionsLabel));

      const product_data = {
        name: nameParts.filter(Boolean).join(' · ').slice(0, 120),
      };
      if (item.image && String(item.image).startsWith('https://')) {
        product_data.images = [String(item.image).slice(0, 500)];
      }

      return {
        price_data: {
          currency: 'gbp',
          product_data,
          unit_amount: Math.round(Number(item.price) * 100),
        },
        quantity: Math.min(99, Math.max(1, Number(item.qty) || 1)),
      };
    });

    let ship = Number(shippingGbp);
    if (!Number.isFinite(ship) || ship < 0) ship = DEFAULT_SHIPPING;

    if (!isStudio && ship > 0) {
      line_items.push({
        price_data: {
          currency: 'gbp',
          product_data: { name: 'UK shipping' },
          unit_amount: Math.round(ship * 100),
        },
        quantity: 1,
      });
    }

    const meta = {
      modeType: isStudio ? 'studio_download' : 'hardware',
      userId: userId ? String(userId).slice(0, 128) : '',
      gameId: extraMeta?.gameId ? String(extraMeta.gameId).slice(0, 120) : '',
      gameTitle: extraMeta?.gameTitle ? String(extraMeta.gameTitle).slice(0, 200) : '',
      ukShippingGbp: isStudio ? '0' : String(ship || 0),
    };

    let success =
      successUrl ||
      (isStudio
        ? `https://studios.zortius.com/?purchase=success&game=${encodeURIComponent(meta.gameId || '')}&session_id={CHECKOUT_SESSION_ID}`
        : `${siteOrigin}/account/orders?paid=1&session_id={CHECKOUT_SESSION_ID}`);
    if (!success.includes('{CHECKOUT_SESSION_ID}')) {
      success += (success.includes('?') ? '&' : '?') + 'session_id={CHECKOUT_SESSION_ID}';
    }

    const sessionParams = {
      mode: 'payment',
      payment_method_types: ['card'],
      line_items,
      metadata: meta,
      success_url: success,
      cancel_url:
        cancelUrl ||
        (isStudio ? 'https://studios.zortius.com/?purchase=cancel' : `${siteOrigin}/cart`),
      locale: 'en-GB',
    };

    if (customerEmail && String(customerEmail).includes('@')) {
      sessionParams.customer_email = String(customerEmail).slice(0, 256);
    }

    if (!isStudio) {
      sessionParams.shipping_address_collection = { allowed_countries: ['GB'] };
      sessionParams.phone_number_collection = { enabled: true };
    }

    const session = await stripe.checkout.sessions.create(sessionParams);

    if (!session.url) {
      return res.status(500).json({ error: 'Stripe did not return a checkout URL' });
    }

    return res.status(200).json({
      url: session.url,
      id: session.id,
      shippingGbp: isStudio ? 0 : ship,
    });
  } catch (err) {
    console.error('Stripe checkout error:', err);
    return res.status(500).json({
      error: err?.message || 'Failed to create checkout session',
      type: err?.type || null,
      code: err?.code || null,
    });
  }
}
