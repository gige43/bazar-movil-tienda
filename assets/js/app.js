/* BAZAR MÓVIL - lógica de la tienda, carrito y administración */
(function () {
  'use strict';

  var R = window.BazarRules;
  var DEFAULTS = window.BAZAR_DEFAULTS;
  var KEY_STATE = 'bazar_movil_state_v1';
  var KEY_CART = 'bazar_movil_cart_v1';
  var KEY_DELIVERY = 'bazar_movil_delivery_v1';
  var KEY_SESSION = 'bazar_movil_admin_session';
  var KEY_PAGE_SIZE = 'bazar_movil_page_size_v1';
  var SEED_VERSION = 7; /* 7 = ganancia del 20% cuando el precio original supera $50.000 */
  var SAMPLE_IDS = ['p01', 'p02', 'p03', 'p04', 'p05', 'p06', 'p07', 'p08', 'p09',
    'p10', 'p11', 'p12', 'p13', 'p14', 'p15', 'p16', 'p17'];
  var PRICE_UPDATES = {
    p197: { was: 26500, wholesalePrice: 27000, price: 35100 },
    p198: { was: 26500, wholesalePrice: 18000, price: 23400 }
  };
  /* Precios que pasaron del 30% al 20% por superar los $50.000 originales. */
  var MARGIN_UPDATES = {
    p29: { was: 73229, price: 67596 },
    p86: { was: 93860, price: 86640 },
    p106: { was: 77090, price: 71160 },
    p127: { was: 67600, price: 62400 },
    p145: { was: 73060, price: 67440 },
    p201: { was: 83200, price: 76800 },
    p203: { was: 85150, price: 78600 },
    p204: { was: 72800, price: 67200 }
  };
  var pageSize = loadJSON(KEY_PAGE_SIZE, 12);
  if (pageSize !== 'all' && !(Number(pageSize) > 0)) pageSize = 12;
  function batchSize() { return pageSize === 'all' ? Infinity : Number(pageSize); }
  var shownLimit = batchSize();

  var ICONS = [
    ['olla', 'Olla'], ['sarten', 'Sartén'], ['cuchillos', 'Cuchillos'], ['tabla', 'Tabla'],
    ['utensilios', 'Utensilios'], ['escoba', 'Escoba'], ['balde', 'Balde'], ['trapos', 'Trapos'],
    ['cajas', 'Cajas'], ['frascos', 'Frascos'], ['recipientes', 'Recipientes'], ['jabonera', 'Jabonera'],
    ['alfombra', 'Alfombra'], ['florero', 'Florero'], ['lampara', 'Lámpara'], ['perchas', 'Perchas'],
    ['cuadro', 'Cuadro']
  ];

  var state = loadState();
  var cart = loadJSON(KEY_CART, {});
  var delivery = loadJSON(KEY_DELIVERY, { nombre: '', direccion: '', barrio: '' });
  var activeCategory = 'todos';
  var searchTerm = '';
  var toastTimer = null;

  function $(id) { return document.getElementById(id); }

  function clone(value) { return JSON.parse(JSON.stringify(value)); }

  function loadJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : clone(fallback);
    } catch (error) {
      return clone(fallback);
    }
  }

  function persist(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      showToast('No se pudo guardar. Si subiste fotos muy grandes, probá con imágenes más chicas.');
      return false;
    }
  }

  function loadState() {
    var stored = loadJSON(KEY_STATE, null);
    if (!stored || !Array.isArray(stored.products) || !Array.isArray(stored.categories)) {
      stored = clone(DEFAULTS);
      stored.seedVersion = SEED_VERSION;
      persist(KEY_STATE, stored);
    } else if ((stored.seedVersion || 1) < SEED_VERSION) {
      /* Sumamos las novedades sin pisar productos ni categorías creadas por el propietario. */
      DEFAULTS.categories.forEach(function (category) {
        if (!stored.categories.some(function (c) { return c.id === category.id; })) {
          stored.categories.push(clone(category));
        }
      });
      DEFAULTS.products.forEach(function (product) {
        if (!stored.products.some(function (p) { return p.id === product.id; })) {
          stored.products.push(clone(product));
        }
      });
      /* Quitamos los 17 productos de muestra que tenían ilustraciones SVG. */
      stored.products = stored.products.filter(function (p) {
        return SAMPLE_IDS.indexOf(p.id) === -1;
      });
      /* Actualizamos precios publicados nuevos sin pisar cambios hechos a mano. */
      Object.keys(PRICE_UPDATES).forEach(function (id) {
        var update = PRICE_UPDATES[id];
        stored.products.forEach(function (p) {
          if (p.id === id && p.wholesalePrice === update.was) {
            p.wholesalePrice = update.wholesalePrice;
            p.price = update.price;
          }
        });
      });
      /* Ganancia 20% cuando el precio original supera $50.000. Solo tocamos
         precios que siguen calculados con el 30% anterior, para respetar
         cualquier precio editado a mano por el propietario. La lista explícita
         también funciona en la versión pública, que no expone wholesalePrice. */
      Object.keys(MARGIN_UPDATES).forEach(function (id) {
        var update = MARGIN_UPDATES[id];
        stored.products.forEach(function (p) {
          if (p.id === id && p.price === update.was) {
            p.price = update.price;
          }
        });
      });
      stored.seedVersion = SEED_VERSION;
      persist(KEY_STATE, stored);
    }
    if (!stored.whatsapp) stored.whatsapp = DEFAULTS.whatsapp;
    if (!stored.password) stored.password = DEFAULTS.password;
    return stored;
  }

  function saveState() { persist(KEY_STATE, state); }
  function saveCart() { persist(KEY_CART, cart); }
  function saveDelivery() { persist(KEY_DELIVERY, delivery); }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char];
    });
  }

  function showToast(message) {
    var toast = $('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('show'); }, 2600);
  }

  function summary() { return R.cartSummary(cart, state.products); }

  function prettyPhone(number) {
    var digits = R.normalizePhone(number);
    if (digits.length === 13 && digits.indexOf('549') === 0) {
      return '+54 9 ' + digits.slice(3, 7) + ' ' + digits.slice(7, 10) + '-' + digits.slice(10);
    }
    return digits ? '+' + digits : 'Sin configurar';
  }

  function productSrc(product) {
    var src = product.image || 'assets/images/placeholder.svg';
    var icon = /^icon:([a-z0-9-]+)$/.exec(src);
    if (icon) return 'assets/images/' + icon[1] + '.svg';
    if (!/^data:image\//.test(src) && !/^assets\/images\/[a-z0-9/-]+\.(svg|webp|jpe?g|png)$/i.test(src)) {
      return 'assets/images/placeholder.svg';
    }
    return src;
  }

  function productImage(product, className, eager) {
    return '<img class="' + esc(className || '') + '" src="' + esc(productSrc(product)) + '" alt="' + esc(product.name) + '" loading="' + (eager ? 'eager' : 'lazy') + '">';
  }

  /* ---------- Indicadores permanentes ---------- */
  function renderStatus() {
    var s = summary();
    var units = s.items.reduce(function (sum, item) { return sum + item.qty; }, 0);

    var count = $('cartCount');
    count.textContent = units;
    count.hidden = units === 0;

    $('minLabel').textContent = 'Llevás ' + s.different + ' de 3 productos diferentes';
    $('minSub').textContent = s.meetsMinimum
      ? 'Ya podés finalizar tu pedido'
      : 'Te faltan ' + s.missingDifferent + ' producto' + (s.missingDifferent === 1 ? '' : 's') + ' distinto' + (s.missingDifferent === 1 ? '' : 's');
    $('minBar').style.width = Math.min(100, (s.different / R.MIN_DIFFERENT) * 100) + '%';
    $('minProgress').setAttribute('aria-valuenow', s.different);
    $('statusMin').classList.toggle('is-ok', s.meetsMinimum);

    $('shipLabel').textContent = s.freeShipping
      ? '¡FELICIDADES! Tu pedido tiene ENVÍO GRATIS'
      : 'Envío gratis: faltan ' + R.money(s.remaining);
    $('shipSub').textContent = s.freeShipping
      ? 'Tu compra supera los $20.000'
      : 'Envío ' + R.money(s.shippingCost) + ' a coordinar por WhatsApp hasta superar los $20.000';
    $('shipBar').style.width = (s.freeShipping ? 100 : Math.min(100, (s.total / (R.FREE_THRESHOLD + 1)) * 100)) + '%';
    $('shipProgress').setAttribute('aria-valuenow', s.freeShipping ? 100 : Math.round((s.total / (R.FREE_THRESHOLD + 1)) * 100));
    $('statusShip').classList.toggle('is-ok', s.freeShipping);
  }

  function updateWhatsappLinks() {
    var link = R.whatsappLink(state.whatsapp, '¡Hola! Tengo una consulta sobre Bazar Móvil.');
    $('whatsappFloat').href = link || '#';
    $('footerPhone').textContent = 'WhatsApp: ' + prettyPhone(state.whatsapp);
  }

  /* ---------- Catálogo ---------- */
  function renderChips() {
    var categories = [{ id: 'todos', name: 'Todos los productos' }].concat(state.categories);
    $('categoryChips').innerHTML = categories.map(function (category) {
      var active = activeCategory === category.id ? ' active' : '';
      var ofertaClass = category.id === 'ofertas' ? ' chip-oferta' : '';
      return '<button type="button" class="chip' + active + ofertaClass + '" data-action="filter" data-cat="' + esc(category.id) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' + esc(category.name) + '</button>';
    }).join('');
  }

  function visibleProducts() {
    var term = searchTerm.trim().toLocaleLowerCase('es-AR');
    return state.products.filter(function (product) {
      if (product.active === false) return false;
      if (activeCategory === 'ofertas') {
        if (!product.oferta) return false;
      } else if (activeCategory !== 'todos' && product.category !== activeCategory) {
        return false;
      }
      if (!term) return true;
      return (product.name + ' ' + (product.description || '')).toLocaleLowerCase('es-AR').indexOf(term) !== -1;
    });
  }

  function renderCatalog() {
    var list = visibleProducts();
    var limit = Math.min(shownLimit, list.length);
    var shown = list.slice(0, limit);
    var hasMore = limit < list.length;
    $('resultCount').textContent = limit >= list.length
      ? list.length + (list.length === 1 ? ' producto' : ' productos')
      : 'Mostrando ' + shown.length + ' de ' + list.length + ' productos';
    $('pageSize').value = pageSize;
    $('catalogMore').hidden = !hasMore;
    if (hasMore) {
      $('loadMoreBtn').textContent = 'Ver más productos (' + (list.length - limit) + ' restantes)';
    }

    if (!shown.length) {
      $('productGrid').innerHTML = '<div class="empty-state"><strong>No encontramos productos</strong>Probá con otra búsqueda o elegí otra categoría.</div>';
      return;
    }

    $('productGrid').innerHTML = shown.map(function (product) {
      return '<article class="product-card">' +
        '<button class="product-media" type="button" data-action="view-product" data-id="' + esc(product.id) + '" aria-label="Ver más grande: ' + esc(product.name) + '">' +
          (product.oferta ? '<span class="badge">Oferta</span>' : '') +
          productImage(product, '') +
          '<span class="media-zoom" aria-hidden="true">🔍 Ver grande</span>' +
        '</button>' +
        '<div class="product-body">' +
          '<h3 class="product-name">' + esc(product.name) + '</h3>' +
          '<div class="price-row"><span class="price">' + R.money(product.price) + '</span>' +
            (product.oldPrice ? '<span class="old-price">' + R.money(product.oldPrice) + '</span>' : '') +
          '</div>' +
          '<button class="btn btn-primary" type="button" data-action="add" data-id="' + esc(product.id) + '">AGREGAR AL CARRITO</button>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  /* ---------- Visor de fotos ---------- */
  var lastFocused = null;

  function openProduct(id) {
    var product = state.products.find(function (p) { return p.id === id; });
    if (!product) return;
    closeCart();
    lastFocused = document.activeElement;

    $('lightboxMedia').innerHTML = '<img src="' + esc(productSrc(product)) + '" alt="' + esc(product.name) + '">';
    $('lightboxTitle').textContent = product.name;
    $('lightboxPrice').innerHTML = '<span class="price">' + R.money(product.price) + '</span>' +
      (product.oldPrice ? '<span class="old-price">' + R.money(product.oldPrice) + '</span>' : '');

    var description = (product.description || '').trim();
    $('lightboxDesc').textContent = description;
    $('lightboxDesc').hidden = !description;
    $('lightboxAdd').setAttribute('data-id', product.id);

    $('productLightbox').hidden = false;
    document.body.classList.add('modal-open');
    $('lightboxClose').focus();
  }

  function closeProduct() {
    var lightbox = $('productLightbox');
    if (lightbox.hidden) return;
    lightbox.hidden = true;
    document.body.classList.remove('modal-open');
    if (lastFocused && document.contains(lastFocused)) lastFocused.focus();
    lastFocused = null;
  }

  function addToCart(id) {
    if (!id || !state.products.some(function (p) { return p.id === id && p.active !== false; })) return;
    cart[id] = (Number(cart[id]) || 0) + 1;
    saveCart();
    renderStatus();
    renderCart();
    showToast('Producto agregado al carrito');
  }

  /* ---------- Carrito ---------- */
  function progressHTML(s, compact) {
    var css = compact ? 'cart-progress' : '';
    var minOk = s.meetsMinimum;
    var shipOk = s.freeShipping;
    return '<div class="' + css + '">' +
      '<div class="status-item' + (minOk ? ' is-ok' : '') + '">' +
        '<span class="status-icon" aria-hidden="true">🛵</span>' +
        '<span class="status-label">Llevás <strong>' + s.different + ' de 3</strong> productos diferentes' + (minOk ? ' ✓' : '') + '</span>' +
        '<div class="progress"><span style="width:' + Math.min(100, (s.different / 3) * 100) + '%"></span></div>' +
      '</div>' +
      '<div class="status-item' + (shipOk ? ' is-ok' : '') + '">' +
        '<span class="status-icon" aria-hidden="true">🎁</span>' +
        '<span class="status-label">' + (shipOk
          ? '¡FELICIDADES! Tu pedido tiene ENVÍO GRATIS'
          : 'Te faltan ' + R.money(s.remaining) + ' para envío gratis') + '</span>' +
        '<div class="progress"><span style="width:' + (shipOk ? 100 : Math.min(100, (s.total / (R.FREE_THRESHOLD + 1)) * 100)) + '%"></span></div>' +
      '</div>' +
    '</div>';
  }

  function missingHTML(s) {
    var missing = [];
    if (!s.meetsMinimum) missing.push('Sumá ' + s.missingDifferent + ' producto' + (s.missingDifferent === 1 ? '' : 's') + ' distinto' + (s.missingDifferent === 1 ? '' : 's') + ' más (mínimo 3 productos diferentes).');
    if (!s.freeShipping) missing.push('Agregá ' + R.money(s.remaining) + ' más para envío gratis (el envío se coordina por WhatsApp).');
    if (!missing.length) return '';
    return '<div class="missing-list"><strong>Para finalizar tenés que:</strong><ul>' +
      missing.map(function (item) { return '<li>' + esc(item) + '</li>'; }).join('') + '</ul></div>';
  }

  function renderCart() {
    var s = summary();

    if (!s.items.length) {
      $('cartItems').innerHTML = '<div class="cart-empty"><strong>Tu carrito está vacío</strong>Agregá al menos 3 productos diferentes para empezar.</div>';
    } else {
      $('cartItems').innerHTML = s.items.map(function (item) {
        var product = state.products.find(function (p) { return p.id === item.id; }) || { name: item.name, image: '' };
        return '<div class="cart-item">' +
          productImage(product, 'cart-thumb') +
          '<div>' +
            '<div class="cart-item-top"><p class="cart-item-name">' + esc(item.name) + '</p>' +
              '<button class="remove-btn" type="button" data-action="remove" data-id="' + esc(item.id) + '" aria-label="Eliminar ' + esc(item.name) + ' (×)">×</button></div>' +
            '<div class="cart-item-price">Precio unitario: ' + R.money(item.price) + '</div>' +
            '<div class="cart-item-bottom">' +
              '<div class="qty-control">' +
                '<button type="button" data-action="qty-dec" data-id="' + esc(item.id) + '" aria-label="− Restar uno">−</button>' +
                '<span>' + item.qty + '</span>' +
                '<button type="button" data-action="qty-inc" data-id="' + esc(item.id) + '" aria-label="+ Sumar uno">+</button>' +
              '</div>' +
              '<span class="item-subtotal">' + R.money(item.subtotal) + '</span>' +
            '</div>' +
          '</div>' +
        '</div>';
      }).join('') + '<button class="btn btn-sm btn-danger btn-block" type="button" data-action="clear-cart" style="margin-top:14px">VACIAR CARRITO</button>';
    }

    $('cartProgress').innerHTML = progressHTML(s, true);
    $('cartMissing').innerHTML = missingHTML(s);
    $('cartSummary').innerHTML =
      '<div class="summary-line"><span>Productos diferentes</span><span>' + s.different + ' de 3</span></div>' +
      '<div class="summary-line"><span>Total de productos</span><span>' + R.money(s.total) + '</span></div>' +
      '<div class="summary-line"><span>Envío</span><span>' + (s.freeShipping ? 'Gratis' : 'A coordinar · ' + R.money(s.shippingCost)) + '</span></div>' +
      '<div class="summary-line total"><span>TOTAL</span><span>' + R.money(s.total) + '</span></div>' +
      (s.freeShipping ? '' : '<div class="summary-line"><span>Total con envío</span><span>' + R.money(s.grandTotal) + '</span></div>');

    var button = $('checkoutBtn');
    button.disabled = !s.canCheckout;
    button.setAttribute('aria-disabled', s.canCheckout ? 'false' : 'true');
    button.textContent = s.canCheckout ? 'FINALIZAR PEDIDO' : 'FALTAN ' + s.missingDifferent + ' PRODUCTOS DIFERENTES';
  }

  function openCart() {
    $('cartDrawer').classList.add('open');
    $('cartDrawer').setAttribute('aria-hidden', 'false');
    $('cartDrawer').removeAttribute('inert');
    $('overlay').classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeCart() {
    $('cartDrawer').classList.remove('open');
    $('cartDrawer').setAttribute('aria-hidden', 'true');
    $('cartDrawer').setAttribute('inert', '');
    $('overlay').classList.remove('open');
    document.body.style.overflow = '';
  }

  function checkout() {
    var s = summary();
    if (!s.canCheckout) {
      showToast('Necesitás al menos 3 productos diferentes para finalizar.');
      return;
    }
    var message = R.whatsappMessage(s, {
      nombre: delivery.nombre,
      direccion: delivery.direccion,
      barrio: delivery.barrio
    });
    var url = R.whatsappLink(state.whatsapp, message);
    if (!url) {
      showToast('Configurá el número de WhatsApp desde la administración.');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  /* ---------- Administración ---------- */
  function loggedIn() { return sessionStorage.getItem(KEY_SESSION) === '1'; }

  function renderAdmin() {
    var adminRoute = location.hash === '#admin';
    document.body.classList.toggle('admin-mode', adminRoute);
    $('adminLogin').hidden = !adminRoute || loggedIn();
    $('adminDash').hidden = !adminRoute || !loggedIn();
    if (!adminRoute || !loggedIn()) return;

    if (document.activeElement !== $('adminPhone')) $('adminPhone').value = state.whatsapp;
    if (document.activeElement !== $('adminPassword')) $('adminPassword').value = '';
    renderAdminProducts();
    renderCategories();
  }

  function categoryName(id) {
    var category = state.categories.find(function (c) { return c.id === id; });
    return category ? category.name : 'Sin categoría';
  }

  function renderAdminProducts() {
    $('productCategory').innerHTML = state.categories.filter(function (c) { return !c.virtual; }).map(function (c) {
      return '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>';
    }).join('');

    $('adminProductTable').innerHTML = state.products.map(function (product) {
      var status = product.active === false
        ? '<span class="tag tag-gray">Inactivo</span>'
        : (product.oferta ? '<span class="tag tag-yellow">Oferta</span>' : '<span class="tag">Activo</span>');
      return '<tr>' +
        '<td>' + productImage(product, '') + '</td>' +
        '<td><strong>' + esc(product.name) + '</strong><br><small>' + esc(product.description || '') + '</small></td>' +
        '<td>' + esc(categoryName(product.category)) + '</td>' +
        '<td>' + R.money(product.price) + '</td>' +
        '<td>' + status + '</td>' +
        '<td><div class="row-actions">' +
          '<button class="btn btn-sm btn-outline" type="button" data-action="product-edit" data-id="' + esc(product.id) + '">Editar</button>' +
          '<button class="btn btn-sm btn-outline" type="button" data-action="product-toggle" data-id="' + esc(product.id) + '">' + (product.active === false ? 'Activar' : 'Desactivar') + '</button>' +
          '<button class="btn btn-sm btn-danger" type="button" data-action="product-delete" data-id="' + esc(product.id) + '">Eliminar</button>' +
        '</div></td>' +
      '</tr>';
    }).join('');
  }

  function renderCategories() {
    $('categoryList').innerHTML = state.categories.map(function (category) {
      if (category.virtual) {
        return '<div class="category-row"><strong>' + esc(category.name) + '</strong><span class="tag tag-yellow">Automática</span><span class="spacer"></span><span class="settings-note">Se arma con los productos marcados como oferta.</span></div>';
      }
      return '<div class="category-row">' +
        '<input class="input" type="text" data-cat-name="' + esc(category.id) + '" value="' + esc(category.name) + '" maxlength="40" aria-label="Nombre de categoría">' +
        '<button class="btn btn-sm btn-dark" type="button" data-action="category-save" data-id="' + esc(category.id) + '">Guardar</button>' +
        '<button class="btn btn-sm btn-danger" type="button" data-action="category-delete" data-id="' + esc(category.id) + '">Eliminar</button>' +
        '<span class="spacer"></span>' +
      '</div>';
    }).join('');
  }

  function imageChoiceHTML() {
    return ICONS.map(function (item) {
      return '<option value="icon:' + item[0] + '">' + item[1] + '</option>';
    }).join('');
  }

  function setPreview(src) {
    $('productImageValue').value = src || 'assets/images/placeholder.svg';
    $('imagePreview').src = /^icon:/.test(src) ? 'assets/images/' + src.slice(5) + '.svg' : (src || 'assets/images/placeholder.svg');
  }

  function resetProductForm() {
    $('productForm').reset();
    $('productId').value = '';
    $('productActive').checked = true;
    $('productOferta').checked = false;
    $('productImageChoice').value = 'icon:olla';
    setPreview('icon:olla');
    $('productFormTitle').textContent = 'Agregar producto';
  }

  function editProduct(id) {
    var product = state.products.find(function (p) { return p.id === id; });
    if (!product) return;
    $('productId').value = product.id;
    $('productName').value = product.name;
    $('productDesc').value = product.description || '';
    $('productPrice').value = product.price;
    $('productOldPrice').value = product.oldPrice || '';
    $('productCategory').value = product.category;
    $('productOferta').checked = !!product.oferta;
    $('productActive').checked = product.active !== false;
    var src = product.image || 'assets/images/placeholder.svg';
    var icon = /^assets\/images\/([a-z0-9-]+)\.svg$/.exec(src);
    if (icon) src = 'icon:' + icon[1];
    if (/^icon:/.test(src) && !Array.prototype.some.call($('productImageChoice').options, function (o) { return o.value === src; })) {
      $('productImageChoice').innerHTML += '<option value="' + esc(src) + '">Ilustración personalizada</option>';
    }
    if (/^icon:/.test(src)) {
      $('productImageChoice').value = src;
    } else if (src !== 'assets/images/placeholder.svg') {
      var option = 'Foto actual (' + src.split('/').pop() + ')';
      if (!Array.prototype.some.call($('productImageChoice').options, function (o) { return o.value === src; })) {
        $('productImageChoice').innerHTML += '<option value="' + esc(src) + '">' + esc(option) + '</option>';
      }
      $('productImageChoice').value = src;
    } else {
      $('productImageChoice').value = 'icon:olla';
    }
    setPreview(src);
    $('productFormTitle').textContent = 'Editar producto';
    $('productForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function compressImage(file, callback) {
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) {
      showToast('Elegí una imagen JPG, PNG o WebP.');
      return;
    }
    var reader = new FileReader();
    reader.onload = function (event) {
      var image = new Image();
      image.onload = function () {
        var scale = Math.min(1, 800 / Math.max(image.width, image.height));
        var canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        callback(canvas.toDataURL('image/jpeg', 0.78));
      };
      image.onerror = function () { showToast('No se pudo leer la imagen.'); };
      image.src = event.target.result;
    };
    reader.readAsDataURL(file);
  }

  function renderAll() {
    shownLimit = batchSize();
    renderChips();
    renderCatalog();
    renderStatus();
    renderCart();
    updateWhatsappLinks();
    renderAdmin();
  }

  /* ---------- Eventos ---------- */
  document.addEventListener('click', function (event) {
    var target = event.target.closest('[data-action], [data-tab]');
    if (!target) return;
    var action = target.getAttribute('data-action');
    var id = target.getAttribute('data-id');

    switch (action) {
      case 'open-cart': openCart(); break;
      case 'close-cart': closeCart(); break;
      case 'toggle-menu': {
        var nav = $('mainNav');
        nav.classList.toggle('open');
        target.setAttribute('aria-expanded', nav.classList.contains('open') ? 'true' : 'false');
        break;
      }
      case 'filter':
        activeCategory = target.getAttribute('data-cat');
        shownLimit = batchSize();
        renderChips();
        renderCatalog();
        break;
      case 'add':
        addToCart(id);
        break;
      case 'load-more': {
        var start = shownLimit;
        shownLimit += Number(pageSize);
        renderCatalog();
        if ($('catalogMore').hidden) {
          var cards = document.querySelectorAll('.product-card');
          var next = cards[start] && cards[start].querySelector('.product-media');
          if (next) next.focus();
        } else {
          $('loadMoreBtn').focus();
        }
        break;
      }
      case 'view-product':
        openProduct(id);
        break;
      case 'close-product':
        closeProduct();
        break;
      case 'lightbox-add':
        addToCart(id);
        closeProduct();
        break;
      case 'qty-inc':
        cart[id] = Math.min(99, (Number(cart[id]) || 0) + 1);
        saveCart();
        renderStatus();
        renderCart();
        break;
      case 'qty-dec':
        if ((Number(cart[id]) || 0) <= 1) delete cart[id];
        else cart[id] -= 1;
        saveCart();
        renderStatus();
        renderCart();
        break;
      case 'remove':
        delete cart[id];
        saveCart();
        renderStatus();
        renderCart();
        break;
      case 'clear-cart':
        if (window.confirm('¿Vaciar el carrito?')) {
          cart = {};
          saveCart();
          renderStatus();
          renderCart();
        }
        break;
      case 'checkout': checkout(); break;

      case 'admin-login':
        if ($('adminPassInput').value === state.password) {
          sessionStorage.setItem(KEY_SESSION, '1');
          $('adminPassInput').value = '';
          renderAdmin();
          showToast('Sesión de administrador iniciada');
        } else {
          showToast('Contraseña incorrecta');
        }
        break;
      case 'admin-logout':
        sessionStorage.removeItem(KEY_SESSION);
        renderAdmin();
        break;
      case 'admin-exit':
        location.hash = '#inicio';
        renderAdmin();
        break;
      case 'product-reset': resetProductForm(); break;
      case 'product-edit': editProduct(id); break;
      case 'product-toggle': {
        var toggled = state.products.find(function (p) { return p.id === id; });
        if (toggled) {
          toggled.active = toggled.active === false;
          if (toggled.active === false) delete cart[id];
          saveState();
          saveCart();
          renderAll();
        }
        break;
      }
      case 'product-delete':
        if (window.confirm('¿Eliminar este producto del catálogo?')) {
          state.products = state.products.filter(function (p) { return p.id !== id; });
          delete cart[id];
          saveState();
          saveCart();
          renderAll();
          showToast('Producto eliminado');
        }
        break;
      case 'category-save': {
        var category = state.categories.find(function (c) { return c.id === id; });
        var nameInput = document.querySelector('[data-cat-name="' + id + '"]');
        if (category && nameInput && nameInput.value.trim()) {
          category.name = nameInput.value.trim();
          saveState();
          renderAll();
          showToast('Categoría actualizada');
        }
        break;
      }
      case 'category-delete': {
        var inUse = state.products.some(function (p) { return p.category === id; });
        if (inUse) {
          showToast('No se puede eliminar: hay productos que la usan.');
        } else if (window.confirm('¿Eliminar esta categoría?')) {
          state.categories = state.categories.filter(function (c) { return c.id !== id; });
          if (activeCategory === id) activeCategory = 'todos';
          saveState();
          renderAll();
        }
        break;
      }
      case 'admin-save-settings': {
        var phone = R.normalizePhone($('adminPhone').value);
        if (phone.length < 8) {
          showToast('Ingresá un número de WhatsApp válido con código de país.');
          return;
        }
        var password = $('adminPassword').value;
        if (password && password.length < 4) {
          showToast('La contraseña debe tener al menos 4 caracteres.');
          return;
        }
        state.whatsapp = phone;
        if (password) state.password = password;
        saveState();
        renderAdmin();
        updateWhatsappLinks();
        showToast('Ajustes guardados');
        break;
      }
      case 'admin-export': {
        var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var link = document.createElement('a');
        link.href = url;
        link.download = 'bazar-movil-catalogo.json';
        link.click();
        URL.revokeObjectURL(url);
        break;
      }
      case 'admin-reset':
        if (window.confirm('¿Restablecer el catálogo original? Se perderán los cambios actuales.')) {
          state = clone(DEFAULTS);
          cart = {};
          saveState();
          saveCart();
          resetProductForm();
          renderAll();
          showToast('Catálogo original restablecido');
        }
        break;
      default:
        if (target.getAttribute('data-tab')) {
          document.querySelectorAll('.admin-tab').forEach(function (tab) {
            tab.classList.toggle('active', tab === target);
          });
          document.querySelectorAll('.admin-panel').forEach(function (panel) {
            panel.classList.toggle('active', panel.id === 'panel' + target.getAttribute('data-tab').charAt(0).toUpperCase() + target.getAttribute('data-tab').slice(1));
          });
        }
    }
  });

  document.addEventListener('input', function (event) {
    if (event.target.id === 'searchInput') {
      searchTerm = event.target.value;
      shownLimit = batchSize();
      renderCatalog();
    }
    if (event.target.id === 'deliveryNombre') { delivery.nombre = event.target.value; saveDelivery(); }
    if (event.target.id === 'deliveryDireccion') { delivery.direccion = event.target.value; saveDelivery(); }
    if (event.target.id === 'deliveryBarrio') { delivery.barrio = event.target.value; saveDelivery(); }
  });

  document.addEventListener('change', function (event) {
    if (event.target.id === 'pageSize') {
      pageSize = event.target.value === 'all' ? 'all' : Number(event.target.value);
      persist(KEY_PAGE_SIZE, pageSize);
      shownLimit = batchSize();
      renderCatalog();
    }
    if (event.target.id === 'productImageChoice') {
      setPreview(event.target.value);
    }
    if (event.target.id === 'productImageFile' && event.target.files && event.target.files[0]) {
      compressImage(event.target.files[0], function (dataUrl) {
        setPreview(dataUrl);
        showToast('Foto lista para guardar');
      });
    }
    if (event.target.id === 'importFile' && event.target.files && event.target.files[0]) {
      var reader = new FileReader();
      reader.onload = function (e) {
        try {
          var imported = JSON.parse(e.target.result);
          if (!Array.isArray(imported.products) || !Array.isArray(imported.categories)) throw new Error('formato');
          if (!window.confirm('¿Reemplazar el catálogo actual con el archivo importado?')) return;
          state = imported;
          state.whatsapp = state.whatsapp || DEFAULTS.whatsapp;
          state.password = state.password || DEFAULTS.password;
          cart = {};
          saveState();
          saveCart();
          renderAll();
          showToast('Catálogo importado');
        } catch (error) {
          showToast('El archivo no tiene un formato válido.');
        }
      };
      reader.readAsText(event.target.files[0]);
      event.target.value = '';
    }
  });

  document.addEventListener('submit', function (event) {
    if (event.target.id === 'productForm') {
      event.preventDefault();
      var name = $('productName').value.trim();
      var price = Math.max(0, Math.round(Number($('productPrice').value) || 0));
      if (!name || price <= 0) {
        showToast('Completá el nombre y un precio mayor a cero.');
        return;
      }
      var id = $('productId').value || 'p' + Date.now().toString(36);
      var existing = state.products.find(function (p) { return p.id === id; });
      var image = $('productImageValue').value || 'assets/images/placeholder.svg';
      var data = {
        id: id,
        name: name,
        description: $('productDesc').value.trim(),
        price: price,
        oldPrice: Number($('productOldPrice').value) || null,
        category: $('productCategory').value || 'hogar',
        image: image,
        oferta: $('productOferta').checked,
        active: $('productActive').checked
      };
      if (existing) Object.assign(existing, data);
      else state.products.push(data);
      saveState();
      resetProductForm();
      renderAll();
      showToast(existing ? 'Producto actualizado' : 'Producto agregado');
    }

    if (event.target.id === 'categoryForm') {
      event.preventDefault();
      var raw = $('categoryName').value.trim();
      if (!raw) return;
      var base = raw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'categoria';
      var slug = base;
      var index = 2;
      while (state.categories.some(function (c) { return c.id === slug; })) slug = base + '-' + index++;
      state.categories.push({ id: slug, name: raw });
      $('categoryName').value = '';
      saveState();
      renderAll();
      showToast('Categoría agregada');
    }
  });

  window.addEventListener('hashchange', function () {
    closeCart();
    closeProduct();
    renderAdmin();
  });

  document.addEventListener('keydown', function (event) {
    var lightbox = $('productLightbox');
    if (event.key === 'Escape') {
      if (lightbox.hidden) closeCart();
      else closeProduct();
      return;
    }
    if (event.key !== 'Tab' || lightbox.hidden) return;

    var focusables = Array.prototype.filter.call(
      lightbox.querySelectorAll('button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      function (node) { return node.offsetParent !== null; }
    );
    if (!focusables.length) return;
    var first = focusables[0];
    var last = focusables[focusables.length - 1];
    if (!lightbox.contains(document.activeElement)) {
      event.preventDefault();
      first.focus();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  /* ---------- Inicio ---------- */
  Object.keys(cart).forEach(function (id) {
    var product = state.products.find(function (p) { return p.id === id; });
    if (!product || product.active === false) delete cart[id];
  });
  $('productImageChoice').innerHTML = imageChoiceHTML();
  delivery.nombre = delivery.nombre || '';
  delivery.direccion = delivery.direccion || '';
  delivery.barrio = delivery.barrio || '';
  $('deliveryNombre').value = delivery.nombre;
  $('deliveryDireccion').value = delivery.direccion;
  $('deliveryBarrio').value = delivery.barrio;
  resetProductForm();
  renderAll();
})();
