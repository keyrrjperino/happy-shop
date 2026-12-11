import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const merchantId = 'jbyu';
const gatewayOrigin = 'https://pay.giyapay.com';
const callbackPaths = new Map([
  ['success', '/payment-success'],
  ['cancel', '/payment-cancel'],
  ['error', '/payment-error'],
]);
const unverified = {
  title: 'Payment status unavailable',
  message: 'Happy Shop could not verify this payment. Check the status in GiyaPay before trying again.',
};

function shopOrigin() {
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') return null;

  const productionHost = process.env.VERCEL_ENV === 'production'
    ? process.env.VERCEL_PROJECT_PRODUCTION_URL
    : '';
  const configured = process.env.HAPPY_SHOP_ORIGIN ?? (productionHost && `https://${productionHost}`);
  if (!URL.canParse(configured)) return null;

  const url = new URL(configured);
  return url.protocol === 'https:' && [url.origin, url.origin + '/'].includes(configured)
    ? url.origin
    : null;
}

function verifyCallback(params, callbackUrl, secret) {
  const fields = ['nonce', 'order_id', 'refno', 'timestamp', 'amount', 'signature'];
  if (fields.some(field => params.getAll(field).length !== 1)) return null;

  const [nonce, orderId, reference, timestamp, amount, signature] = fields.map(field => params.get(field));
  if (!/^[a-f0-9]{128}$/.test(nonce) || !/^happy-shop-[a-f0-9]{32}$/.test(orderId)
    || !/^(?:[A-Z0-9]{4}-){3}[A-Z0-9]{4}$/.test(reference) || !/^\d{13}$/.test(timestamp)
    || !/^[1-9]\d{0,8}$/.test(amount) || !/^[a-f0-9]{128}$/.test(signature)) return null;

  // GiyaPay signs the callback URL with these fields in this exact order.
  const query = `?nonce=${nonce}&order_id=${orderId}&refno=${reference}&timestamp=${timestamp}&amount=${amount}`;
  const expected = createHash('sha512').update(callbackUrl + query + secret).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex')) ? reference : null;
}

async function paymentStatus(reference, secret) {
  const url = new URL(`/api/1.0/transaction/${reference}`, gatewayOrigin);
  const timestamp = Date.now().toString();
  const nonce = randomBytes(24).toString('hex');
  const signature = createHash('sha512').update(merchantId + reference + timestamp + nonce + secret).digest('hex');
  url.search = new URLSearchParams({ merchantId, timestamp, nonce, signature }).toString();

  try {
    const response = await fetch(url, {
      headers: { accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;

    const { data } = await response.json();
    return data?.referenceNumber === reference ? data.status : null;
  } catch {
    return null;
  }
}

function resultPage({ title, message }, reference = '', status = 200) {
  const referenceLine = reference ? `<p>GiyaPay reference <strong>${reference}</strong></p>` : '';
  return new Response(`<!doctype html>
<html lang="en-PH">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title} | Happy Shop</title>
    <link rel="stylesheet" href="/styles.css">
  </head>
  <body>
    <header class="store-header">
      <img class="store-mark" src="/assets/kyan.png" alt="" width="72" height="72">
      <p>Happy Shop</p>
    </header>
    <main class="payment-result" aria-labelledby="result-title">
      <h1 id="result-title">${title}</h1>
      <p>${message}</p>
      ${referenceLine}
      <a href="/?environment=production">Back to Happy Shop</a>
    </main>
  </body>
</html>`, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export default {
  async fetch(request) {
    if (request.method !== 'GET') {
      return new Response(null, { status: 405, headers: { Allow: 'GET' } });
    }

    const { pathname, searchParams } = new URL(request.url);
    // A rewrite can expose either the public callback path or the function path.
    const outcome = pathname === '/api/payment-return'
      ? searchParams.get('outcome')
      : pathname.slice('/payment-'.length);
    const callbackPath = callbackPaths.get(outcome);
    if (!callbackPath || (pathname !== callbackPath && pathname !== '/api/payment-return')) {
      return resultPage(unverified, '', 404);
    }

    const origin = shopOrigin();
    const secret = process.env.GIYAPAY_MERCHANT_SECRET;
    const reference = origin && secret?.trim() && verifyCallback(searchParams, origin + callbackPath, secret);
    if (!reference) return resultPage(unverified);

    if (outcome === 'cancel') {
      return resultPage({ title: 'Checkout cancelled', message: 'You returned from a cancelled GiyaPay checkout.' }, reference);
    }
    if (outcome === 'error') {
      return resultPage({ title: 'Checkout error', message: 'GiyaPay could not complete checkout. Check its payment status before retrying.' }, reference);
    }

    const status = await paymentStatus(reference, secret);
    if (status === 'PAID') {
      return resultPage({ title: 'Payment confirmed', message: 'GiyaPay confirmed your Happy Shop payment.' }, reference);
    }
    if (status === 'PENDING') {
      return resultPage({ title: 'Payment pending', message: 'GiyaPay is still processing your payment. Check the status again shortly.' }, reference);
    }
    return resultPage(unverified, reference);
  },
};
