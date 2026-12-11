const catalog = [
  { id: 'iphone-6s', price: 11_000 },
  { id: 'redmi-note-5-pro', price: 19_999 },
  { id: 'iphone-11-pro', price: 53_000 },
];

const shippingFee = 99;
const demoCharge = 1;
const pesos = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
const products = catalog.map(({ id, price }) => {
  const line = document.querySelector(`[data-cart-line="${id}"]`);
  return {
    price,
    line,
    quantity: document.querySelector(`[data-quantity="${id}"]`),
    lineQuantity: line.querySelector('[data-line-quantity]'),
    linePrice: line.querySelector('[data-line-price]'),
  };
});

const countOutput = document.getElementById('cart-count');
const discountOutput = document.getElementById('cart-discount');
const shippingOutput = document.getElementById('cart-shipping');
const totalOutput = document.getElementById('cart-total');
const emptyMessage = document.getElementById('cart-empty');
const checkoutForm = document.getElementById('checkout-form');
const production = new URLSearchParams(window.location.search).get('environment') === 'production';
if (production) {
  document.getElementById('staging-view').hidden = true;
  document.getElementById('staging-tab').removeAttribute('aria-current');
  document.getElementById('production-tab').setAttribute('aria-current', 'page');
  checkoutForm.hidden = false;
}
const paymentButtons = checkoutForm.querySelectorAll('button.payment-button');
let submitting = false;

function getQuantity(input) {
  const quantity = Number(input.value);
  return Number.isFinite(quantity)
    ? Math.min(Number(input.max), Math.max(0, Math.trunc(quantity)))
    : 0;
}

function renderCart() {
  let itemCount = 0;
  let subtotal = 0;

  for (const product of products) {
    const quantity = getQuantity(product.quantity);
    const price = product.price * quantity;

    itemCount += quantity;
    subtotal += price;
    product.line.hidden = quantity === 0;
    product.lineQuantity.textContent = quantity;
    product.linePrice.textContent = pesos.format(price);
  }

  const empty = itemCount === 0;
  const shipping = empty ? 0 : shippingFee;
  const total = empty ? 0 : demoCharge;
  const discount = total - subtotal - shipping;

  countOutput.textContent = itemCount;
  discountOutput.textContent = pesos.format(discount);
  shippingOutput.textContent = pesos.format(shipping);
  totalOutput.textContent = pesos.format(total);
  emptyMessage.hidden = !empty;
  for (const button of paymentButtons) button.disabled = empty;
}

for (const { quantity } of products) {
  quantity.addEventListener('input', renderCart);
  quantity.addEventListener('change', () => {
    quantity.value = getQuantity(quantity);
    renderCart();
  });
}

checkoutForm.addEventListener('submit', (event) => {
  if (submitting) event.preventDefault();
  submitting = true;
});
window.addEventListener('pageshow', () => {
  submitting = false;
  renderCart();
});
renderCart();
