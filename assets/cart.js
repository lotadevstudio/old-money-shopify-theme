(() => {
  "use strict";

  const drawer = document.querySelector("[data-cart-drawer]");
  const cartPage = document.querySelector("[data-cart-page]");

  const surfaces = [drawer, cartPage].filter(Boolean);

  if (
    !surfaces.length ||
    surfaces.some((surface) => surface.dataset.initialized === "true")
  ) {
    return;
  }

  surfaces.forEach((surface) => {
    surface.dataset.initialized = "true";
  });

  const panel = drawer?.querySelector(".cart-drawer__panel");

  const DEBOUNCE_DELAY = 600;
  const root = window.Shopify?.routes?.root || "/";

  const settingsSource = drawer || cartPage;

  const shippingEnabled = settingsSource.dataset.freeShippingEnabled === "true";

  const shippingGoal = Number(settingsSource.dataset.freeShippingGoal) || 0;

  let lastCart = null;
  let lastFocusedElement = null;
  let requestInProgress = false;
  let messageTimer = null;

  const pendingChanges = new Map();
  const readyChanges = new Set();
  const debounceTimers = new Map();
  const changeVersions = new Map();
  const updatingKeys = new Set();

  /* =====================================
     HELPERS
  ===================================== */

  function formatMoney(cents, currency = "USD") {
    if (window.Shopify?.formatMoney) {
      return window.Shopify.formatMoney(cents, window.Shopify.money_format);
    }

    return new Intl.NumberFormat(document.documentElement.lang || "en", {
      style: "currency",
      currency,
    }).format(Number(cents) / 100);
  }

  async function cartRequest(endpoint, options = {}) {
    const response = await fetch(`${root}${endpoint}`, {
      ...options,
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.description || data.message || "Unable to update your cart.",
      );
    }

    return data;
  }

  function showMessage(message) {
    surfaces.forEach((surface) => {
      const messageElement = surface.querySelector(
        "[data-cart-drawer-message]",
      );

      if (!messageElement) return;

      messageElement.textContent = message;
      messageElement.hidden = false;
    });

    window.clearTimeout(messageTimer);

    messageTimer = window.setTimeout(() => {
      surfaces.forEach((surface) => {
        const messageElement = surface.querySelector(
          "[data-cart-drawer-message]",
        );

        if (messageElement) {
          messageElement.hidden = true;
        }
      });
    }, 4500);
  }

  function createElement(tag, className = "", text) {
    const element = document.createElement(tag);

    if (className) {
      element.className = className;
    }

    if (text !== undefined) {
      element.textContent = text;
    }

    return element;
  }

  function getImageUrl(item) {
    const image = item.featured_image;

    if (image && typeof image === "object" && image.url) {
      return image.url;
    }

    return item.image || "";
  }

  function getImageAlt(item) {
    const image = item.featured_image;

    if (image && typeof image === "object" && image.alt) {
      return image.alt;
    }

    return item.product_title || "";
  }

  function getDisplayedQuantity(item) {
    return pendingChanges.has(item.key)
      ? pendingChanges.get(item.key)
      : item.quantity;
  }

  function getDisplayedSubtotal(cart) {
    return cart.items.reduce((total, item) => {
      const quantity = getDisplayedQuantity(item);

      if (quantity <= 0) return total;

      if (quantity === item.quantity) {
        return total + item.final_line_price;
      }

      const unitPrice =
        item.quantity > 0
          ? item.final_line_price / item.quantity
          : item.final_price;

      return total + Math.round(unitPrice * quantity);
    }, 0);
  }

  /* =====================================
     FREE SHIPPING
  ===================================== */

  function renderShipping(surface, subtotal, currency) {
    const shippingSection = surface.querySelector("[data-cart-shipping]");

    if (!shippingSection) return;

    const shippingMessage = surface.querySelector(
      "[data-cart-shipping-message]",
    );

    const shippingTrack = surface.querySelector("[data-cart-shipping-track]");

    const shippingProgress = surface.querySelector(
      "[data-cart-shipping-progress]",
    );

    const enabled = shippingEnabled && shippingGoal > 0;

    shippingSection.hidden = !enabled;

    if (!enabled) return;

    const remaining = Math.max(shippingGoal - subtotal, 0);

    const percentage = Math.min((subtotal / shippingGoal) * 100, 100);

    const qualified = remaining <= 0;

    shippingMessage.textContent = qualified
      ? "You've unlocked free shipping!"
      : `You're ${formatMoney(remaining, currency)} away from free shipping.`;

    shippingProgress.style.width = `${percentage}%`;

    shippingTrack.setAttribute("aria-valuenow", String(Math.round(percentage)));

    shippingTrack.setAttribute(
      "aria-valuetext",
      qualified
        ? "Free shipping unlocked"
        : `${Math.round(percentage)}% of free shipping goal reached`,
    );

    shippingSection.classList.toggle("is-qualified", qualified);
  }

  /* =====================================
     CART ITEM RENDERING
  ===================================== */

  function createCartItem(item, currency) {
    const key = item.key;
    const quantity = getDisplayedQuantity(item);

    const row = createElement("article", "cart-drawer__item");

    row.dataset.lineKey = key;

    /* Product image */

    const imageLink = createElement("a", "cart-drawer__item-image");

    imageLink.href = item.url;

    imageLink.setAttribute("aria-label", item.product_title || "View product");

    const imageUrl = getImageUrl(item);

    if (imageUrl) {
      const image = createElement("img");

      image.src = imageUrl;
      image.alt = getImageAlt(item);
      image.loading = "lazy";
      image.width = 240;
      image.height = 320;

      imageLink.appendChild(image);
    }

    /* Product details */

    const details = createElement("div", "cart-drawer__item-details");

    const title = createElement(
      "a",
      "cart-drawer__item-title",
      item.product_title,
    );

    title.href = item.url;

    details.appendChild(title);

    if (item.variant_title && item.variant_title !== "Default Title") {
      details.appendChild(
        createElement("p", "cart-drawer__item-variant", item.variant_title),
      );
    }

    details.appendChild(
      createElement(
        "p",
        "cart-drawer__item-price",
        formatMoney(item.final_price, currency),
      ),
    );

    /* Quantity controls */

    const actions = createElement("div", "cart-drawer__item-actions");

    const controls = createElement("div", "cart-drawer__quantity");

    const decrease = createElement("button", "", "−");

    decrease.type = "button";
    decrease.dataset.cartDecrease = "";
    decrease.setAttribute("aria-label", "Decrease quantity");

    const quantityDisplay = createElement(
      "span",
      "cart-drawer__quantity-value",
      String(quantity),
    );

    quantityDisplay.setAttribute("aria-live", "polite");

    const increase = createElement("button", "", "+");

    increase.type = "button";
    increase.dataset.cartIncrease = "";
    increase.setAttribute("aria-label", "Increase quantity");

    const remove = createElement("button", "cart-drawer__remove", "Remove");

    remove.type = "button";
    remove.dataset.cartRemove = "";

    controls.append(decrease, quantityDisplay, increase);

    actions.append(controls, remove);

    details.appendChild(actions);

    /* Line total */

    const unitPrice =
      item.quantity > 0
        ? item.final_line_price / item.quantity
        : item.final_price;

    const lineTotal =
      quantity === item.quantity
        ? item.final_line_price
        : Math.round(unitPrice * quantity);

    const total = createElement(
      "p",
      "cart-drawer__item-total",
      formatMoney(lineTotal, currency),
    );

    /* Updating indicator */

    const loading = createElement(
      "span",
      "cart-drawer__item-loading",
      "Updating...",
    );

    loading.hidden = !updatingKeys.has(key);

    if (updatingKeys.has(key)) {
      row.classList.add("is-updating");
    }

    row.append(imageLink, details, total, loading);

    return row;
  }

  /* =====================================
     CART RENDERING
  ===================================== */

  function renderCart(cart) {
    if (!cart) return;

    lastCart = cart;

    const currency = cart.currency || "USD";
    const displayedSubtotal = getDisplayedSubtotal(cart);

    let visibleCount = 0;

    cart.items.forEach((item) => {
      visibleCount += Math.max(getDisplayedQuantity(item), 0);
    });

    surfaces.forEach((surface) => {
      const itemsContainer = surface.querySelector("[data-cart-drawer-items]");

      const emptyState = surface.querySelector("[data-cart-drawer-empty]");

      const continueShopping = surface.querySelector(
        "[data-cart-continue-shopping]",
      );

      const footer = surface.querySelector("[data-cart-drawer-footer]");

      const subtotalElement = surface.querySelector(
        "[data-cart-drawer-subtotal]",
      );

      const countElement = surface.querySelector("[data-cart-drawer-count]");

      if (!itemsContainer) return;

      const fragment = document.createDocumentFragment();

      cart.items.forEach((item) => {
        if (getDisplayedQuantity(item) <= 0) return;

        fragment.appendChild(createCartItem(item, currency));
      });

      itemsContainer.replaceChildren(fragment);

      const isEmpty = visibleCount === 0;

      if (emptyState) {
        emptyState.hidden = !isEmpty;
      }

      if (continueShopping) {
        continueShopping.hidden = isEmpty;
      }

      if (footer) {
        footer.hidden = isEmpty;
      }

      if (countElement) {
        countElement.textContent = String(visibleCount);
      }

      if (subtotalElement) {
        subtotalElement.textContent = formatMoney(displayedSubtotal, currency);
      }

      renderShipping(surface, displayedSubtotal, currency);
    });
  }

  /* =====================================
     FETCH CART
  ===================================== */

  async function refresh() {
    try {
      const cart = await cartRequest("cart.js");

      renderCart(cart);

      return cart;
    } catch (error) {
      console.error("Unable to fetch cart:", error);

      showMessage("Unable to load your cart. Please try again.");

      return null;
    }
  }

  /* =====================================
     LOCAL QUANTITY CHANGES
  ===================================== */

  function updateLocalQuantity(key, quantity) {
    const safeQuantity = Math.max(0, Math.floor(quantity));

    pendingChanges.set(key, safeQuantity);

    const version = (changeVersions.get(key) || 0) + 1;

    changeVersions.set(key, version);

    readyChanges.delete(key);

    window.clearTimeout(debounceTimers.get(key));

    // Update the interface immediately.
    renderCart(lastCart);

    // Wait until the customer stops interacting.
    const timer = window.setTimeout(() => {
      debounceTimers.delete(key);
      readyChanges.add(key);
      flushChanges();
    }, DEBOUNCE_DELAY);

    debounceTimers.set(key, timer);
  }

  /* =====================================
     PROCESS QUEUED CHANGES
  ===================================== */

  async function flushChanges() {
    if (requestInProgress) return;

    const key = readyChanges.values().next().value;

    if (key === undefined) return;

    readyChanges.delete(key);

    if (!pendingChanges.has(key)) {
      flushChanges();
      return;
    }

    const quantity = pendingChanges.get(key);
    const requestVersion = changeVersions.get(key);

    requestInProgress = true;
    updatingKeys.add(key);

    renderCart(lastCart);

    try {
      const cart = await cartRequest("cart/change.js", {
        method: "POST",
        body: JSON.stringify({
          id: key,
          quantity,
        }),
      });

      const confirmedItem = cart.items.find((item) => item.key === key);

      // Shopify may adjust quantities to match available inventory.
      if (
        quantity > 0 &&
        changeVersions.get(key) === requestVersion &&
        (!confirmedItem || confirmedItem.quantity < quantity)
      ) {
        const available = confirmedItem?.quantity || 0;

        showMessage(
          available > 0
            ? `Only ${available} item(s) are currently available. Your cart has been adjusted.`
            : "This item is no longer available and has been removed from your cart.",
        );
      }

      if (changeVersions.get(key) === requestVersion) {
        pendingChanges.delete(key);
      }

      renderCart(cart);
    } catch (error) {
      console.error("Unable to update cart:", error);

      if (changeVersions.get(key) === requestVersion) {
        pendingChanges.delete(key);
        readyChanges.delete(key);

        window.clearTimeout(debounceTimers.get(key));
        debounceTimers.delete(key);

        showMessage(
          error.message || "Unable to update your cart. Please try again.",
        );
      }

      // Restore confirmed cart state while preserving newer changes.
      renderCart(lastCart);
    } finally {
      updatingKeys.delete(key);
      requestInProgress = false;

      renderCart(lastCart);

      // Process any other changes waiting in the queue.
      flushChanges();
    }
  }

  /* =====================================
     CART CONTROL EVENTS
  ===================================== */

  document.addEventListener("click", (event) => {
    const target = event.target;

    if (!(target instanceof Element)) return;

    const increase = target.closest("[data-cart-increase]");
    const decrease = target.closest("[data-cart-decrease]");
    const remove = target.closest("[data-cart-remove]");

    const button = increase || decrease || remove;

    if (!button) return;

    const row = button.closest("[data-line-key]");

    if (!row) return;

    const key = row.dataset.lineKey;

    const item = lastCart?.items.find((entry) => entry.key === key);

    if (!item) return;

    const currentQuantity = pendingChanges.has(key)
      ? pendingChanges.get(key)
      : item.quantity;

    if (increase) {
      updateLocalQuantity(key, currentQuantity + 1);
    } else if (decrease) {
      updateLocalQuantity(key, currentQuantity - 1);
    } else if (remove) {
      updateLocalQuantity(key, 0);
    }
  });

  /* =====================================
     OPEN DRAWER
  ===================================== */

  function open() {
    if (!drawer || !panel || !drawer.hidden) return;

    lastFocusedElement = document.activeElement;

    drawer.hidden = false;

    document.body.classList.add("cart-drawer-open");

    requestAnimationFrame(() => {
      drawer.classList.add("is-open");
      drawer.setAttribute("aria-hidden", "false");
      panel.focus();
    });

    refresh();
  }

  /* =====================================
     CLOSE DRAWER
  ===================================== */

  function close() {
    if (!drawer || !panel || drawer.hidden) return;

    drawer.classList.remove("is-open");
    drawer.setAttribute("aria-hidden", "true");

    document.body.classList.remove("cart-drawer-open");

    const finishClosing = () => {
      drawer.hidden = true;

      if (lastFocusedElement?.isConnected) {
        lastFocusedElement.focus();
      }
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finishClosing();
      return;
    }

    let finished = false;
    let fallbackTimer;

    const finishOnce = () => {
      if (finished) return;

      finished = true;

      drawer.removeEventListener("transitionend", handleTransitionEnd);

      window.clearTimeout(fallbackTimer);

      finishClosing();
    };

    function handleTransitionEnd(event) {
      if (event.target === panel && event.propertyName === "transform") {
        finishOnce();
      }
    }

    drawer.addEventListener("transitionend", handleTransitionEnd);

    fallbackTimer = window.setTimeout(finishOnce, 450);
  }

  /* =====================================
     DRAWER EVENTS
  ===================================== */

  if (drawer) {
    document.addEventListener("click", (event) => {
      const target = event.target;

      if (!(target instanceof Element)) return;

      const trigger = target.closest("[data-cart-drawer-open]");

      if (trigger) {
        event.preventDefault();
        open();
      }
    });

    drawer.querySelectorAll("[data-cart-drawer-close]").forEach((button) => {
      button.addEventListener("click", close);
    });

    document.addEventListener("keydown", (event) => {
      if (drawer.hidden) return;

      if (event.key === "Escape") {
        close();
        return;
      }

      if (event.key !== "Tab" || !panel) return;

      const focusable = panel.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (!first || !last) {
        event.preventDefault();
        panel.focus();
        return;
      }

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
  }

  /* =====================================
     PUBLIC API
  ===================================== */

  if (drawer) {
    window.CartDrawer = {
      open,
      close,
      refresh,
      isOpen: () => !drawer.hidden,
    };
  }

  /* =====================================
     INITIALIZE
  ===================================== */

  refresh();
})();
