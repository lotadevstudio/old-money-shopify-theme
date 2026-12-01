document.addEventListener("DOMContentLoaded", () => {
  const cart = document.querySelector("[data-cart]");

  if (!cart) return;

  const form = cart.querySelector("[data-cart-form]");
  const message = cart.querySelector("[data-cart-message]");
  const content = cart.querySelector("[data-cart-content]");
  const emptyTemplate = cart.querySelector("[data-cart-empty-template]");
  const summary = cart.querySelector("[data-cart-summary]");
  const countElement = cart.querySelector("[data-cart-count]");
  const subtotalElement = cart.querySelector("[data-cart-subtotal]");

  let isUpdating = false;

  const getCartRoot = () => {
    return window.Shopify?.routes?.root || "/";
  };

  const formatMoney = (cents, currency) => {
    const activeCurrency =
      currency || window.Shopify?.currency?.active || "USD";

    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: activeCurrency,
      }).format(cents / 100);
    } catch {
      return (cents / 100).toFixed(2);
    }
  };

  const showMessage = (text) => {
    if (message) message.textContent = text || "";
  };

  const setLoading = (loading) => {
    isUpdating = loading;
    cart.classList.toggle("is-loading", loading);

    cart
      .querySelectorAll(
        "[data-cart-quantity-change], [data-cart-remove], [data-cart-quantity]",
      )
      .forEach((control) => {
        control.disabled = loading;
      });
  };

  const updateCount = (itemCount) => {
    if (!countElement) return;

    countElement.textContent = `${itemCount} ${itemCount === 1 ? "item" : "items"}`;
  };

  const updateCartDisplay = (cartData) => {
    updateCount(cartData.item_count);

    if (cartData.items.length === 0) {
      const currentContent = cart.querySelector("[data-cart-content]");

      if (currentContent && emptyTemplate) {
        currentContent.replaceWith(emptyTemplate.content.cloneNode(true));
      }

      if (summary) summary.remove();

      return;
    }

    const rows = cart.querySelectorAll("[data-cart-item]");

    rows.forEach((row) => {
      const key = row.dataset.cartKey;

      const updatedItem = cartData.items.find((item) => item.key === key);

      if (!updatedItem) {
        row.remove();
        return;
      }

      const quantityInput = row.querySelector("[data-cart-quantity]");
      const linePrice = row.querySelector("[data-cart-line-price]");

      if (quantityInput) {
        quantityInput.value = updatedItem.quantity;
      }

      if (linePrice) {
        linePrice.textContent = formatMoney(
          updatedItem.final_line_price,
          cartData.currency,
        );
      }
    });

    if (subtotalElement) {
      subtotalElement.textContent = formatMoney(
        cartData.total_price,
        cartData.currency,
      );
    }
  };

  const updateItem = async (key, quantity) => {
    if (isUpdating) return;

    setLoading(true);
    showMessage("");

    try {
      const response = await fetch(`${getCartRoot()}cart/change.js`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          id: key,
          quantity: Math.max(0, quantity),
        }),
      });

      const cartData = await response.json();

      if (!response.ok) {
        throw new Error(
          cartData.description ||
            cartData.message ||
            "Unable to update your cart. Please try again.",
        );
      }

      updateCartDisplay(cartData);
    } catch (error) {
      showMessage(error.message || "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // Quantity input changes.
  cart.addEventListener("change", (event) => {
    const input = event.target.closest("[data-cart-quantity]");

    if (!input || !form) return;

    const row = input.closest("[data-cart-item]");
    if (!row) return;

    const quantity = Math.max(0, Math.floor(Number(input.value) || 0));

    input.value = quantity;

    updateItem(row.dataset.cartKey, quantity);
  });

  // Plus, minus and remove buttons.
  cart.addEventListener("click", (event) => {
    const quantityButton = event.target.closest("[data-cart-quantity-change]");

    const removeButton = event.target.closest("[data-cart-remove]");

    if (quantityButton) {
      event.preventDefault();

      if (isUpdating) return;

      const row = quantityButton.closest("[data-cart-item]");
      const input = row?.querySelector("[data-cart-quantity]");

      if (!row || !input) return;

      const change = Number(quantityButton.dataset.cartQuantityChange);
      const currentQuantity = Number(input.value) || 1;
      const nextQuantity = Math.max(0, currentQuantity + change);

      input.value = nextQuantity;

      updateItem(row.dataset.cartKey, nextQuantity);
    }

    if (removeButton) {
      event.preventDefault();

      if (isUpdating) return;

      const row = removeButton.closest("[data-cart-item]");

      if (!row) return;

      updateItem(row.dataset.cartKey, 0);
    }
  });
});
