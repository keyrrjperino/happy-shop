const catalog = [
  { id: 'iphone-6s', price: 11_000 },
  { id: 'redmi-note-5-pro', price: 19_999 },
  { id: 'iphone-11-pro', price: 53_000 },
];

const paymentMethods = new Map([
  ['gcash', 'GCash'],
  ['instapay', 'InstaPay'],
  ['qrph', 'QR Ph'],
  ['alipay', 'Alipay'],
  ['grabpay', 'GrabPay'],
  ['unionpay', 'UnionPay'],
  ['wechatpay', 'WeChat Pay'],
]);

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
const paymentButtons = document.querySelectorAll('[data-payment-method]');

const dialog = document.getElementById('checkout-dialog');
const checkoutTitle = document.getElementById('checkout-title');
const checkoutMessage = document.getElementById('checkout-message');
const methodPicker = document.getElementById('checkout-method-picker');
const methodSelect = document.getElementById('checkout-method');
const confirmButton = document.getElementById('checkout-confirm');
const cancelButton = document.getElementById('checkout-cancel');
let selectedPaymentMethod = '';
let checkoutFinished = false;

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
  return total;
}

function openCheckout(method) {
  const total = renderCart();
  const useChooser = method === 'giyapay';
  selectedPaymentMethod = method;
  checkoutFinished = false;
  checkoutTitle.textContent = useChooser ? 'Pay with GiyaPay' : `Pay with ${paymentMethods.get(method)}`;
  checkoutMessage.textContent = `Simulate a ${pesos.format(total)} payment. No money will be collected.`;
  methodPicker.hidden = !useChooser;
  confirmButton.textContent = 'Simulate payment';
  cancelButton.hidden = false;
  dialog.showModal();
}

function showCheckoutResult(paid) {
  const method = selectedPaymentMethod === 'giyapay' ? methodSelect.value : selectedPaymentMethod;
  checkoutFinished = true;
  checkoutTitle.textContent = paid ? 'Demo payment successful' : 'Demo payment cancelled';
  checkoutMessage.textContent = paid
    ? `Your simulated ${paymentMethods.get(method)} payment of ${pesos.format(demoCharge)} is complete.`
    : 'Your cart is ready whenever you want to try checkout again.';
  methodPicker.hidden = true;
  confirmButton.textContent = 'Back to cart';
  confirmButton.focus();
  cancelButton.hidden = true;
}

for (const { quantity } of products) {
  quantity.addEventListener('input', renderCart);
  quantity.addEventListener('change', () => {
    quantity.value = getQuantity(quantity);
    renderCart();
  });
}

for (const button of paymentButtons) {
  button.addEventListener('click', () => openCheckout(button.dataset.paymentMethod));
}

confirmButton.addEventListener('click', () => {
  if (checkoutFinished) {
    dialog.close();
    return;
  }
  showCheckoutResult(true);
});
cancelButton.addEventListener('click', () => showCheckoutResult(false));
renderCart();
