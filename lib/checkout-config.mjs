const targets = new Map([
  ['production', {
    environment: 'production',
    paymentMethod: '',
    paymentOrigin: 'https://pay.giyapay.com',
    returnPath: '/payment-',
    amount: '100',
  }],
  ['staging', {
    environment: 'staging',
    paymentMethod: '',
    paymentOrigin: 'https://test.giyapay.com',
    returnPath: '/staging/payment-',
    amount: '100',
  }],
  ['staging-palawan', {
    environment: 'staging',
    paymentMethod: 'PALAWANPAY',
    paymentOrigin: 'https://palawanpay-upvy6mhgxa-df.a.run.app',
    returnPath: '/staging/palawan/payment-',
    amount: '10000',
  }],
]);

export function getShopOrigin() {
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') return null;

  const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const productionOrigin = process.env.VERCEL_ENV === 'production' && vercelHost
    ? 'https://' + vercelHost
    : null;
  const configuredOrigin = process.env.HAPPY_SHOP_ORIGIN ?? productionOrigin;
  if (!URL.canParse(configuredOrigin)) return null;

  const url = new URL(configuredOrigin);
  return url.protocol === 'https:' && [url.origin, url.origin + '/'].includes(configuredOrigin)
    ? url.origin
    : null;
}

export function getCheckoutConfig(environment, paymentMethod = '') {
  const channel = environment === 'staging' && paymentMethod === 'PALAWANPAY'
    ? 'staging-palawan'
    : environment;
  if (environment !== 'production' && environment !== 'staging') return null;
  if (environment === 'production' && paymentMethod === 'PALAWANPAY') return null;

  const target = targets.get(channel);
  const credentials = {
    production: ['jbyu', process.env.GIYAPAY_MERCHANT_SECRET],
    staging: [process.env.GIYAPAY_STAGING_MERCHANT_ID || 'merchant1234', process.env.GIYAPAY_STAGING_MERCHANT_SECRET],
    'staging-palawan': [process.env.GIYAPAY_STAGING_PALAWAN_MERCHANT_ID, process.env.GIYAPAY_STAGING_PALAWAN_MERCHANT_SECRET],
  };
  const [merchantId, secret] = credentials[channel];
  if (!/^[A-Za-z0-9._-]{1,80}$/.test(merchantId ?? '') || !secret?.trim()) return null;
  if (environment === 'staging' && secret === process.env.GIYAPAY_MERCHANT_SECRET) return null;

  return { ...target, merchantId, secret };
}

const outcomes = ['success', 'cancel', 'error'];

export function getPaymentReturnRoute(pathname, params) {
  if (pathname === '/api/payment-return') {
    const target = targets.get(params.get('channel') ?? 'production');
    const outcome = params.get('outcome');
    return target && outcomes.includes(outcome) ? { ...target, outcome } : null;
  }

  for (const target of targets.values()) {
    if (!pathname.startsWith(target.returnPath)) continue;
    const outcome = pathname.slice(target.returnPath.length);
    if (outcomes.includes(outcome)) return { ...target, outcome };
  }

  return null;
}
