/* Reglas comerciales puras: se usan en la página y se prueban en tests/rules.test.js */
(function (global) {
  'use strict';

  var MIN_DIFFERENT = 3;
  var FREE_THRESHOLD = 20000;
  var SHIPPING_COST = 5000;
  var HIGH_PRICE_THRESHOLD = 50000;
  var DEFAULT_MARKUP = 0.3;
  var HIGH_PRICE_MARKUP = 0.2;

  function money(value) {
    var number = Number(value) || 0;
    return '$' + new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(Math.round(number));
  }

  /* Ganancia: 30% por defecto; 20% cuando el precio original supera $50.000. */
  function markupFor(wholesale) {
    return Number(wholesale) > HIGH_PRICE_THRESHOLD ? HIGH_PRICE_MARKUP : DEFAULT_MARKUP;
  }

  function finalPrice(wholesale) {
    var value = Number(wholesale) || 0;
    return Math.round(value * (1 + markupFor(value)));
  }

  function normalizePhone(value) {
    var digits = String(value == null ? '' : value).replace(/\D/g, '');
    if (digits.indexOf('00') === 0) digits = digits.slice(2);
    return digits;
  }

  /* El envío gratis es SOLO con total estrictamente mayor a $20.000. */
  function cartSummary(cart, products) {
    var byId = {};
    (products || []).forEach(function (product) { byId[product.id] = product; });

    var items = [];
    var total = 0;

    Object.keys(cart || {}).forEach(function (id) {
      var product = byId[id];
      var qty = Math.floor(Number(cart[id]) || 0);
      if (!product || product.active === false || qty < 1) return;
      qty = Math.min(qty, 99);
      var subtotal = product.price * qty;
      total += subtotal;
      items.push({ id: id, name: product.name, price: product.price, qty: qty, subtotal: subtotal });
    });

    var different = items.length;
    var freeShipping = total > FREE_THRESHOLD;
    var remaining = freeShipping ? 0 : Math.max(0, FREE_THRESHOLD + 1 - total);
    var shippingCost = freeShipping ? 0 : SHIPPING_COST;

    return {
      items: items,
      total: total,
      different: different,
      freeShipping: freeShipping,
      shippingCost: shippingCost,
      grandTotal: total + shippingCost,
      remaining: remaining,
      missingDifferent: Math.max(0, MIN_DIFFERENT - different),
      meetsMinimum: different >= MIN_DIFFERENT,
      canCheckout: different >= MIN_DIFFERENT
    };
  }

  function whatsappMessage(summary, customer) {
    customer = customer || {};
    var shipping = summary.freeShipping ? 'Gratis' : 'A coordinar.';
    var shippingCost = summary.freeShipping ? 0 : SHIPPING_COST;
    var productsText = summary.items.map(function (item) {
      return '- ' + item.name + '\n' +
        '  Cantidad: ' + item.qty + '\n' +
        '  Precio unitario: ' + money(item.price) + '\n' +
        '  Subtotal: ' + money(item.subtotal);
    }).join('\n');

    return [
      '¡Hola! Quiero realizar un pedido en Bazar Móvil.',
      '',
      'MI PEDIDO:',
      '',
      productsText,
      '',
      'TOTAL DE PRODUCTOS: ' + money(summary.total),
      '',
      'ENVÍO: ' + shipping + (shippingCost ? ' Costo: ' + money(shippingCost) + '.' : ''),
      '',
      'TOTAL: ' + money(summary.total),
      shippingCost ? 'TOTAL CON ENVÍO: ' + money(summary.total + shippingCost) : null,
      '',
      'Mis datos para coordinar la entrega:',
      '',
      'Nombre: ' + (customer.nombre || '-'),
      'Dirección: ' + (customer.direccion || '-'),
      'Barrio o localidad: ' + (customer.barrio || '-'),
      '',
      '¡Espero tu confirmación!'
    ].filter(function (line) { return line !== null; }).join('\n');
  }

  function whatsappLink(number, message) {
    var digits = normalizePhone(number);
    if (!digits) return null;
    return 'https://wa.me/' + digits + '?text=' + encodeURIComponent(message);
  }

  global.BazarRules = {
    MIN_DIFFERENT: MIN_DIFFERENT,
    FREE_THRESHOLD: FREE_THRESHOLD,
    SHIPPING_COST: SHIPPING_COST,
    HIGH_PRICE_THRESHOLD: HIGH_PRICE_THRESHOLD,
    DEFAULT_MARKUP: DEFAULT_MARKUP,
    HIGH_PRICE_MARKUP: HIGH_PRICE_MARKUP,
    markupFor: markupFor,
    finalPrice: finalPrice,
    money: money,
    normalizePhone: normalizePhone,
    cartSummary: cartSummary,
    whatsappMessage: whatsappMessage,
    whatsappLink: whatsappLink
  };
})(typeof window !== 'undefined' ? window : globalThis);
