(() => {
  const modal = document.querySelector("[data-search-modal]");

  if (!modal) return;

  const input = modal.querySelector("[data-search-input]");
  const form = modal.querySelector("[data-search-form]");
  const closeButton = modal.querySelector("[data-search-close]");
  const clearButton = modal.querySelector("[data-search-clear]");
  const results = modal.querySelector("[data-search-results]");
  const viewAll = modal.querySelector("[data-search-view-all]");
  const initialState = modal.querySelector("[data-search-initial]");

  const predictiveUrl = modal.dataset.predictiveSearchUrl;

  let lastTrigger = null;
  let debounceTimer = null;
  let activeRequest = null;

  const MIN_QUERY_LENGTH = 2;
  const MAX_RESULTS = 5;
  const DEBOUNCE_DELAY = 250;

  /* -----------------------------------------
     Modal controls
  ----------------------------------------- */

  function openSearch(event) {
    lastTrigger = event.currentTarget;

    if (!modal.open) {
      modal.showModal();
    }

    requestAnimationFrame(() => {
      input.focus();
    });
  }

  function closeSearch() {
    if (modal.open) {
      modal.close();
    }
  }

  document.querySelectorAll("[data-search-open]").forEach((button) => {
    button.addEventListener("click", openSearch);
  });

  closeButton.addEventListener("click", closeSearch);

  modal.addEventListener("click", (event) => {
    if (event.target === modal) {
      closeSearch();
    }
  });

  modal.addEventListener("close", () => {
    clearTimeout(debounceTimer);

    if (activeRequest) {
      activeRequest.abort();
      activeRequest = null;
    }

    if (lastTrigger) {
      lastTrigger.focus();
    }
  });

  /* -----------------------------------------
     Helpers
  ----------------------------------------- */

  function createElement(tag, className, text) {
    const element = document.createElement(tag);

    if (className) {
      element.className = className;
    }

    if (text !== undefined) {
      element.textContent = text;
    }

    return element;
  }

  function setLoading(isLoading) {
    results.setAttribute("aria-busy", String(isLoading));
  }

  function showInitialState() {
    results.replaceChildren(initialState.cloneNode(true));

    input.setAttribute("aria-expanded", "false");
    viewAll.hidden = true;
    setLoading(false);
  }

  function showMessage(title, description) {
    const message = createElement("div", "search-modal__message");

    if (title) {
      message.appendChild(createElement("strong", "", title));
    }

    if (description) {
      message.appendChild(createElement("span", "", description));
    }

    results.replaceChildren(message);

    input.setAttribute("aria-expanded", "true");
    viewAll.hidden = true;
    setLoading(false);
  }

  function showLoading() {
    const loading = createElement("div", "search-modal__loading");
    const spinner = createElement("span", "search-modal__spinner");

    spinner.setAttribute("aria-hidden", "true");

    loading.append(spinner, createElement("span", "", "Finding products..."));

    results.replaceChildren(loading);

    input.setAttribute("aria-expanded", "true");
    viewAll.hidden = true;
    setLoading(true);
  }

  function updateViewAll(query) {
    const url = new URL(form.action, window.location.origin);

    url.searchParams.set("q", query);
    url.searchParams.set("type", "product");

    viewAll.href = url.toString();
    viewAll.hidden = false;
  }

  /* -----------------------------------------
     Product rendering
  ----------------------------------------- */

  function createProduct(product, index) {
    const link = createElement("a", "search-modal__product");

    link.href = product.url || "#";
    link.style.animationDelay = `${index * 45}ms`;

    const imageWrapper = createElement("span", "search-modal__product-image");

    const imageUrl =
      product.featured_image?.url || product.featured_image || product.image;

    if (imageUrl) {
      const image = document.createElement("img");

      image.src = imageUrl;
      image.alt = product.title || "";
      image.loading = "lazy";

      imageWrapper.appendChild(image);
    }

    const info = createElement("span", "search-modal__product-info");

    info.appendChild(
      createElement(
        "span",
        "search-modal__product-title",
        product.title || "Untitled product",
      ),
    );

    const price = product.price ? product.price : "";

    const priceText =
      product.available === false
        ? price
          ? `${price} · Sold out`
          : "Sold out"
        : price;

    if (priceText) {
      info.appendChild(
        createElement("span", "search-modal__product-price", priceText),
      );
    }

    const arrow = createElement("span", "search-modal__product-arrow", "↗");

    arrow.setAttribute("aria-hidden", "true");

    link.append(imageWrapper, info, arrow);

    return link;
  }

  function renderProducts(products, query) {
    if (!products.length) {
      showMessage(
        "No products found",
        "Try another search or check your spelling.",
      );

      return;
    }

    const heading = createElement(
      "p",
      "search-modal__results-heading",
      "Suggested products",
    );

    const productList = createElement("div", "search-modal__product-list");

    products.slice(0, MAX_RESULTS).forEach((product, index) => {
      productList.appendChild(createProduct(product, index));
    });

    results.replaceChildren(heading, productList);

    input.setAttribute("aria-expanded", "true");

    updateViewAll(query);
    setLoading(false);
  }

  /* -----------------------------------------
     Shopify predictive search
  ----------------------------------------- */

  async function searchProducts(query) {
    if (activeRequest) {
      activeRequest.abort();
    }

    const controller = new AbortController();
    activeRequest = controller;

    const params = new URLSearchParams({
      q: query,
      "resources[type]": "product",
      "resources[limit]": String(MAX_RESULTS),
      "resources[options][unavailable_products]": "last",
      "resources[options][fields]": "title,product_type,variants.title,vendor",
    });

    showLoading();

    try {
      const response = await fetch(`${predictiveUrl}?${params.toString()}`, {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error("Predictive search request failed.");
      }

      const data = await response.json();

      // Ignore stale responses.
      if (activeRequest !== controller) return;

      const products = data.resources?.results?.products || [];

      renderProducts(products, query);
    } catch (error) {
      if (error.name === "AbortError") return;

      if (activeRequest !== controller) return;

      showMessage("Search unavailable", "Please try again in a moment.");
    } finally {
      if (activeRequest === controller) {
        activeRequest = null;
      }
    }
  }

  /* -----------------------------------------
     Input behaviour
  ----------------------------------------- */

  input.addEventListener("input", () => {
    const query = input.value.trim();

    clearButton.hidden = !query;

    clearTimeout(debounceTimer);

    if (activeRequest) {
      activeRequest.abort();
      activeRequest = null;
    }

    if (!query) {
      showInitialState();
      return;
    }

    if (query.length < MIN_QUERY_LENGTH) {
      showMessage(
        "Keep typing",
        "Enter at least two characters to find products.",
      );

      return;
    }

    debounceTimer = setTimeout(() => {
      searchProducts(query);
    }, DEBOUNCE_DELAY);
  });

  clearButton.addEventListener("click", () => {
    input.value = "";
    input.dispatchEvent(new Event("input"));
    input.focus();
  });

  showInitialState();
})();
