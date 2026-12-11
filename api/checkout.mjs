import { createHash, randomBytes } from 'node:crypto';
import { getCheckoutConfig, getShopOrigin } from '../lib/checkout-config.mjs';

const currency = 'PHP';
const productIds = ['iphone-6s', 'redmi-note-5-pro', 'iphone-11-pro'];
const paymentMethods = new Set(['GCASH', 'INSTAPAY', 'QRPH', 'ALIPAY', 'GRABPAY', 'UNIONPAY', 'WECHATPAY']);
const maxBodyBytes = 512;
const submitScript = "document.getElementById('giyapay-checkout').requestSubmit();";
const submitScriptHash = createHash('sha256').update(submitScript).digest('base64');
const baseContentSecurityPolicy = [
  "default-src 'none'",
  "base-uri 'none'",
  "style-src 'self'",
  "frame-ancestors 'none'",
].join('; ');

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
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <main class="payment-result">
    <h1>${escapeHtml(title)}</h1>
    ${content}
  </main>
</body>
</html>`, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Security-Policy': `${baseContentSecurityPolicy}; form-action 'none'`,
      'Content-Type': 'text/html; charset=utf-8',
      'Referrer-Policy': 'strict-origin',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}

function checkoutError(status, message, environment, headers) {
  const cartUrl = environment === 'staging' ? '/?environment=staging' : '/?environment=production';
  return htmlResponse(status, 'Checkout unavailable', `<p>${escapeHtml(message)}</p><a href="${cartUrl}">Back to cart</a>`, headers);
}

function validCart(params) {
  const optionalFields = ['environment', 'payment_method'];
  const expectedFields = productIds.length + optionalFields.filter((field) => params.has(field)).length;
  const quantities = productIds.map((productId) => params.get(productId));
  return params.size === expectedFields
    && quantities.every((quantity) => quantity !== null && /^(0|[1-9][0-9]?)$/.test(quantity))
    && quantities.some((quantity) => quantity !== '0');
}

export default {
  async fetch(request) {
    if (request.method !== 'POST') {
      return checkoutError(405, 'Go back to Happy Shop to start checkout.', undefined, { Allow: 'POST' });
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
    const environment = params.get('environment') ?? 'production';
    if (environment !== 'production' && environment !== 'staging') {
      return checkoutError(400, 'Choose Production or Staging on Happy Shop.');
    }

    const origin = getShopOrigin();
    if (!origin) {
      return checkoutError(503, 'Payment checkout is temporarily unavailable. Please try again later.', environment);
    }

    if (request.headers.get('Origin') !== origin) {
      return checkoutError(403, 'Start checkout directly from Happy Shop.', environment);
    }

    if (!validCart(params)) {
      return checkoutError(400, 'Choose at least one item and enter a quantity from 0 to 99 for each item.', environment);
    }

    const paymentMethod = params.get('payment_method') ?? '';
    const isStagingPalawan = environment === 'staging' && paymentMethod === 'PALAWANPAY';
    if (paymentMethod && !paymentMethods.has(paymentMethod) && !isStagingPalawan) {
      return checkoutError(400, 'Choose a payment method shown on Happy Shop.', environment);
    }

    const checkout = getCheckoutConfig(environment, paymentMethod);
    if (!checkout) {
      const message = isStagingPalawan
        ? 'Palawan Pay staging checkout needs its staging merchant credentials.'
        : environment === 'staging'
          ? 'Staging checkout needs its staging merchant credentials.'
          : 'Payment checkout is temporarily unavailable. Please try again later.';
      return checkoutError(503, message, environment);
    }

    const { merchantId, secret, paymentOrigin, amount, returnPath } = checkout;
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
      description: `Happy Shop ${environment} test checkout`,
      success_callback: `${origin}${returnPath}success`,
      error_callback: `${origin}${returnPath}error`,
      cancel_callback: `${origin}${returnPath}cancel`,
    };
    if (paymentMethod) fields.payment_method = paymentMethod;

    const hiddenInputs = Object.entries(fields)
      .map(([name, value]) => `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`)
      .join('\n      ');

    const checkoutPolicy = `${baseContentSecurityPolicy}; form-action ${paymentOrigin}; script-src 'sha256-${submitScriptHash}'`;
    return htmlResponse(200, 'Continue to GiyaPay', `<p>Opening GiyaPay payment checkout.</p>
    <form id="giyapay-checkout" method="post" action="${paymentOrigin}/checkout">
      ${hiddenInputs}
      <button type="submit">Continue to GiyaPay</button>
    </form>
    <script>${submitScript}</script>`, { 'Content-Security-Policy': checkoutPolicy });
  },
};
