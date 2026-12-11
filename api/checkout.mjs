import { createHash, randomBytes } from 'node:crypto';

const paymentOrigin = 'https://pay.giyapay.com';
const merchantId = 'jbyu';
const amount = '100';
const currency = 'PHP';
const productIds = ['iphone-6s', 'redmi-note-5-pro', 'iphone-11-pro'];
const paymentMethods = new Set(['GCASH', 'INSTAPAY', 'QRPH', 'ALIPAY', 'GRABPAY', 'UNIONPAY', 'WECHATPAY']);
const maxBodyBytes = 512;
const submitScript = "document.getElementById('giyapay-checkout').requestSubmit();";
const submitScriptHash = createHash('sha256').update(submitScript).digest('base64');
const contentSecurityPolicy = [
  "default-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  `form-action ${paymentOrigin}`,
  `script-src 'sha256-${submitScriptHash}'`,
].join('; ');

function getShopOrigin() {
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') return null;

  const configuredOrigin = process.env.HAPPY_SHOP_ORIGIN;
  const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const productionOrigin = process.env.VERCEL_ENV === 'production' && vercelHost
    ? `https://${vercelHost}`
    : null;
  const rawOrigin = configuredOrigin ?? productionOrigin;
  if (!rawOrigin) return null;

  try {
    const url = new URL(rawOrigin);
    if (url.protocol === 'https:' && [url.origin, `${url.origin}/`].includes(rawOrigin)) {
      return url.origin;
    }
  } catch {
    // Invalid configuration disables checkout.
  }

  return null;
}

function escapeHtml(value) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function htmlResponse(status, title, content, headers = {}) {
  return new Response(`<!doctype html>
<html lang="en-PH">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} | Happy Shop</title>
</head>
<body>
  <main>
    <h1>${escapeHtml(title)}</h1>
    ${content}
  </main>
</body>
</html>`, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Security-Policy': contentSecurityPolicy,
      'Content-Type': 'text/html; charset=utf-8',
      'Referrer-Policy': 'strict-origin',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}

function checkoutError(status, message, headers) {
  return htmlResponse(status, 'Checkout unavailable', `<p>${escapeHtml(message)}</p><a href="/?environment=production">Back to cart</a>`, headers);
}

function validCart(params) {
  const expectedFields = productIds.length + (params.has('payment_method') ? 1 : 0);
  const quantities = productIds.map((productId) => params.get(productId));
  return params.size === expectedFields
    && quantities.every((quantity) => quantity !== null && /^(0|[1-9][0-9]?)$/.test(quantity))
    && quantities.some((quantity) => quantity !== '0');
}

export default {
  async fetch(request) {
    if (request.method !== 'POST') {
      return checkoutError(405, 'Go back to Happy Shop to start checkout.', { Allow: 'POST' });
    }

    const origin = getShopOrigin();
    const secret = process.env.GIYAPAY_MERCHANT_SECRET;
    if (!origin || !secret?.trim()) {
      return checkoutError(503, 'Payment checkout is temporarily unavailable. Please try again later.');
    }

    if (request.headers.get('Origin') !== origin) {
      return checkoutError(403, 'Start checkout directly from Happy Shop.');
    }

    const contentType = request.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase();
    if (contentType !== 'application/x-www-form-urlencoded') {
      return checkoutError(415, 'Submit your cart from Happy Shop.');
    }

    if (Number(request.headers.get('Content-Length')) > maxBodyBytes) {
      return checkoutError(413, 'The checkout request is too large.');
    }

    let body;
    try {
      body = await request.text();
    } catch {
      return checkoutError(400, 'The checkout request could not be read.');
    }

    if (Buffer.byteLength(body) > maxBodyBytes) {
      return checkoutError(413, 'The checkout request is too large.');
    }

    const params = new URLSearchParams(body);
    if (!validCart(params)) {
      return checkoutError(400, 'Choose at least one item and enter a quantity from 0 to 99 for each item.');
    }

    const paymentMethod = params.get('payment_method') ?? '';
    if (paymentMethod && !paymentMethods.has(paymentMethod)) {
      return checkoutError(400, 'Choose a payment method shown on Happy Shop.');
    }

    const timestamp = String(Date.now());
    const orderId = `happy-shop-${randomBytes(16).toString('hex')}`;
    const nonce = randomBytes(25).toString('hex');
    const signature = createHash('sha512')
      .update(merchantId + amount + currency + orderId + timestamp + nonce + secret)
      .digest('hex');
    const fields = {
      merchant_id: merchantId,
      amount,
      currency,
      order_id: orderId,
      timestamp,
      nonce,
      signature,
      description: 'Happy Shop production test checkout',
      success_callback: `${origin}/payment-success`,
      error_callback: `${origin}/payment-error`,
      cancel_callback: `${origin}/payment-cancel`,
    };
    if (paymentMethod) fields.payment_method = paymentMethod;

    const hiddenInputs = Object.entries(fields)
      .map(([name, value]) => `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`)
      .join('\n      ');

    return htmlResponse(200, 'Continue to GiyaPay', `<p>Opening GiyaPay payment checkout.</p>
    <form id="giyapay-checkout" method="post" action="${paymentOrigin}/checkout">
      ${hiddenInputs}
      <button type="submit">Continue to GiyaPay</button>
    </form>
    <script>${submitScript}</script>`);
  },
};
