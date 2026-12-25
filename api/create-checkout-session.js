import Stripe from 'stripe';

/**
 * POST /api/create-checkout-session
 * Env: STRIPE_SECRET_KEY, CHECKOUT_ORIGIN, UK_SHIPPING_GBP
 * Body: items[], customerEmail, userId, successUrl, cancelUrl,
 *       shippingGbp, skipShipping, modeType ('hardware' | 'studio_download'),
 *       metadata { gameId, gameTitle }
 */
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '', {
  apiVersion: '2024-11-20.acacia',
});

const DEFAULT_SHIPPING = Number(process.env.UK_SHIPPING_GBP ?? '5.99');

export default async function handler(req, res) {
  const originHeader = req.headers.origin || '';
  const allowedOrigins = [
    process.env.CHECKOUT_ORIGIN || 'https://www.zortius.com',
    'https://www.zortius.com',
    'https://zortius.com',
    'https://studios.zortius.com',
  ];
  res.setHeader(
    'Access-Control-Allow-Origin',
    allowedOrigins.includes(originHeader) ? originHeader : 'https://www.zortius.com'
  );
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!process.env.STRIPE_SECRET_KEY) {
    return res.status(500).json({ error: 'Stripe is not configured on the server' });
  }

  const {
    items,
    customerEmail,
    shippingAddress,
    shipping,
    successUrl,
    cancelUrl,
    userId,
    shippingGbp,
    skipShipping,
    modeType,
    metadata: extraMeta,
  } = req.body || {};

  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'No items provided' });
  }

  for (const item of items) {
    const price = Number(item.price);
    const qty = Number(item.qty) || 1;
    if (!item.name || !Number.isFinite(price) || price <= 0 || qty < 1 || qty > 99) {
      return res.status(400).json({ error: 'Invalid item in cart' });
    }
  }

  const isStudio = modeType === 'studio_download' || skipShipping === true;
  const siteOrigin = process.env.CHECKOUT_ORIGIN || 'https://www.zortius.com';

  try {
    const line_items = items.map((item) => {
      const nameParts = [item.name];
      if (item.selectedColor) nameParts.push(String(item.selectedColor));
      if (item.selectedType?.label) nameParts.push(String(item.selectedType.label));
      if (item.optionsLabel) nameParts.push(String(item.optionsLabel));
      if (item.typeKey) nameParts.push(String(item.typeKey));

      return {
        price_data: {
          currency: 'gbp',
          product_data: {
            name: nameParts.filter(Boolean).join(' · ').slice(0, 120),
            images:
              item.image && String(item.image).startsWith('https://')
                ? [String(item.image).slice(0, 500)]
                : [],
          },
          unit_amount: Math.round(Number(item.price) * 100),
        },
        quantity: Math.min(99, Math.max(1, Number(item.qty) || 1)),
      };
    });

    let ship = Number(shippingGbp);
    if (!Number.isFinite(ship) || ship < 0) ship = DEFAULT_SHIPPING;

    if (!isStudio && ship > 0) {
      const label =
        items
          .map((i) => i.packageType || i.packageLabel)
          .filter(Boolean)
          .slice(0, 2)
          .join(' / ') || 'UK shipping';
      line_items.push({
        price_data: {
          currency: 'gbp',
          product_data: {
            name: 'UK shipping',
            description: String(label).slice(0, 200),
          },
          unit_amount: Math.round(ship * 100),
        },
        quantity: 1,
      });
    }

    const meta = {
      modeType: isStudio ? 'studio_download' : 'hardware',
      userId: userId || '',
      shippingAddress: isStudio ? '' : (shippingAddress || '').slice(0, 500),
      shippingJson: !isStudio && shipping ? JSON.stringify(shipping).slice(0, 500) : '',
      ukShippingGbp: isStudio ? '0' : String(ship || 0),
      stockLines: isStudio
        ? ''
        : JSON.stringify(
            items
              .filter((i) => i && i.id)
              .map((i) => ({
                id: String(i.id),
                qty: Math.min(99, Math.max(1, Number(i.qty) || 1)),
              }))
          ).slice(0, 450),
      gameId: extraMeta?.gameId ? String(extraMeta.gameId).slice(0, 120) : '',
      gameTitle: extraMeta?.gameTitle ? String(extraMeta.gameTitle).slice(0, 200) : '',
    };

    const sessionParams = {
      mode: 'payment',
      payment_method_types: ['card'],
      customer_email: customerEmail || undefined,
      line_items,
      metadata: meta,
      success_url:
        successUrl ||
        (isStudio
          ? `https://studios.zortius.com/?purchase=success&session_id={CHECKOUT_SESSION_ID}&game=${encodeURIComponent(meta.gameId || '')}`
          : `${siteOrigin}/account/orders?paid=1&session_id={CHECKOUT_SESSION_ID}`),
      cancel_url:
        cancelUrl || (isStudio ? 'https://studios.zortius.com/?purchase=cancel' : `${siteOrigin}/cart`),
      locale: 'en-GB',
    };

    if (!isStudio) {
      sessionParams.shipping_address_collection = { allowed_countries: ['GB'] };
      sessionParams.phone_number_collection = { enabled: true };
    }

    const session = await stripe.checkout.sessions.create(sessionParams);

    return res.status(200).json({
      url: session.url,
      id: session.id,
      shippingGbp: isStudio ? 0 : ship,
    });
  } catch (err) {
    console.error('Stripe checkout error:', err?.message || err);
    return res.status(500).json({
      error: err?.message || 'Failed to create checkout session',
    });
  }
}
