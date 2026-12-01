(() => {
  "use strict";

  /* =====================================
     SHARED HELPERS
  ===================================== */

  function formatMoney(cents, settings = {}) {
    if (window.Shopify?.formatMoney) {
      return window.Shopify.formatMoney(cents, settings.moneyFormat);
    }

    const currency = settings.currency || "USD";

    return new Intl.NumberFormat(document.documentElement.lang || "en", {
      style: "currency",
      currency,
    }).format(Number(cents) / 100);
  }

  function updateURL(variantId) {
    const url = new URL(window.location.href);

    if (variantId) {
      url.searchParams.set("variant", variantId);
    } else {
      url.searchParams.delete("variant");
    }

    window.history.replaceState({}, "", url);
  }

  /* =====================================
     PRODUCT SECTION
  ===================================== */

  function initProductSection(section) {
    if (section.dataset.productInitialized === "true") return;

    const variantsElement = section.querySelector("[data-product-variants]");

    const settingsElement = section.querySelector("[data-product-settings]");

    if (!variantsElement || !settingsElement) {
      console.error("Product data is missing from the product section.");
      return;
    }

    let variants;
    let settings;

    try {
      variants = JSON.parse(variantsElement.textContent);
      settings = JSON.parse(settingsElement.textContent);
    } catch (error) {
      console.error("Unable to parse product data:", error);
      return;
    }

    if (!Array.isArray(variants) || variants.length === 0) {
      console.error("No product variants were found.");
      return;
    }

    section.dataset.productInitialized = "true";

    /* =====================================
       ELEMENTS
    ===================================== */

    const variantIdInput = section.querySelector("[data-variant-id]");
    const priceElement = section.querySelector("[data-product-price]");
    const comparePriceElement = section.querySelector("[data-compare-price]");
    const availabilityElement = section.querySelector("[data-availability]");
    const addToCartButton = section.querySelector("[data-add-to-cart]");
    const addToCartText = section.querySelector("[data-add-to-cart-text]");

    const optionGroups = Array.from(
      section.querySelectorAll("[data-option-index]"),
    );

    const quantityInput = section.querySelector("[data-quantity]");

    /* =====================================
       IMAGE GALLERY
    ===================================== */

    const galleryImages = Array.from(
      section.querySelectorAll("[data-gallery-image]"),
    );

    const thumbnails = Array.from(
      section.querySelectorAll("[data-gallery-thumbnail]"),
    );

    const thumbnailList = section.querySelector("[data-thumbnail-list]");
    const progressTrack = section.querySelector("[data-gallery-progress]");
    const progressBar = section.querySelector("[data-gallery-progress-bar]");

    function showGalleryImage(imageId) {
      if (!imageId) return false;

      const target = galleryImages.find(
        (image) => image.dataset.imageId === String(imageId),
      );

      if (!target) return false;

      galleryImages.forEach((image) => {
        const active = image === target;

        image.hidden = !active;
        image.classList.toggle("is-active", active);
      });

      thumbnails.forEach((thumbnail) => {
        const active = thumbnail.dataset.imageId === String(imageId);

        thumbnail.classList.toggle("is-active", active);
        thumbnail.setAttribute("aria-pressed", String(active));

        if (active && thumbnailList) {
          thumbnail.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
            inline: "nearest",
          });
        }
      });

      return true;
    }

    thumbnails.forEach((thumbnail) => {
      thumbnail.addEventListener("click", () => {
        showGalleryImage(thumbnail.dataset.imageId);
      });
    });

    /* =====================================
       THUMBNAIL PROGRESS
    ===================================== */

    function updateGalleryProgress() {
      if (!thumbnailList || !progressTrack || !progressBar) return;

      const visibleWidth = thumbnailList.clientWidth;
      const totalWidth = thumbnailList.scrollWidth;
      const maxScroll = totalWidth - visibleWidth;

      if (maxScroll <= 1) {
        progressTrack.hidden = true;
        return;
      }

      progressTrack.hidden = false;

      const barWidth = (visibleWidth / totalWidth) * 100;
      const scrollProgress = thumbnailList.scrollLeft / maxScroll;

      progressBar.style.width = `${barWidth}%`;

      const translate = scrollProgress * (100 - barWidth);

      progressBar.style.transform = `translateX(${(translate / barWidth) * 100}%)`;
    }

    if (thumbnailList) {
      thumbnailList.addEventListener("scroll", updateGalleryProgress, {
        passive: true,
      });

      window.addEventListener("resize", updateGalleryProgress);

      requestAnimationFrame(updateGalleryProgress);
    }

    /* =====================================
       VARIANT SELECTION
    ===================================== */

    function getSelectedOptions() {
      return optionGroups.map((group) => {
        const selected = group.querySelector("[data-option-value]:checked");

        return selected ? selected.value : null;
      });
    }

    function findVariant(selectedOptions) {
      return variants.find((variant) => {
        return variant.options.every((option, index) => {
          return option === selectedOptions[index];
        });
      });
    }

    function updateOptionLabels() {
      optionGroups.forEach((group) => {
        const selected = group.querySelector("[data-option-value]:checked");

        const label = group.querySelector("[data-selected-option]");

        if (label) {
          label.textContent = selected ? selected.value : "";
        }
      });
    }

    function updateOptionAvailability() {
      const selectedOptions = getSelectedOptions();

      optionGroups.forEach((group, optionIndex) => {
        const inputs = group.querySelectorAll("[data-option-value]");

        inputs.forEach((input) => {
          const candidateOptions = [...selectedOptions];

          candidateOptions[optionIndex] = input.value;

          const combinationExists = variants.some((variant) => {
            return variant.options.every((option, index) => {
              return option === candidateOptions[index];
            });
          });

          // Disable only combinations that do not exist.
          // Sold-out variants remain selectable.
          input.disabled = !combinationExists;
        });
      });
    }

    function updateVariant(variant) {
      if (!variant) return;

      /* Variant ID */

      if (variantIdInput) {
        variantIdInput.value = variant.id;
      }

      /* Price */

      if (priceElement) {
        priceElement.textContent = formatMoney(variant.price, settings);
      }

      /* Compare-at price */

      if (comparePriceElement) {
        const discounted =
          Number(variant.compare_at_price) > Number(variant.price);

        comparePriceElement.hidden = !discounted;

        comparePriceElement.textContent = discounted
          ? formatMoney(variant.compare_at_price, settings)
          : "";
      }

      /* Availability */

      if (availabilityElement) {
        availabilityElement.textContent = variant.available
          ? "In stock"
          : "Sold out";

        availabilityElement.classList.toggle("is-sold-out", !variant.available);
      }

      /* Add to cart */

      if (addToCartButton) {
        addToCartButton.disabled = !variant.available;
      }

      if (addToCartText) {
        addToCartText.textContent = variant.available
          ? "Add to cart"
          : "Sold out";
      }

      /* Variant image */

      const imageId = variant.featured_image?.id;

      if (imageId) {
        showGalleryImage(imageId);
      }

      /* URL */

      updateURL(variant.id);
    }

    function showInvalidCombination() {
      if (variantIdInput) {
        variantIdInput.value = "";
      }

      if (availabilityElement) {
        availabilityElement.textContent = "Unavailable combination";

        availabilityElement.classList.add("is-sold-out");
      }

      if (addToCartButton) {
        addToCartButton.disabled = true;
      }

      if (addToCartText) {
        addToCartText.textContent = "Unavailable";
      }

      updateURL(null);
    }

    function handleOptionChange() {
      updateOptionLabels();

      const selectedOptions = getSelectedOptions();
      const variant = findVariant(selectedOptions);

      if (variant) {
        updateVariant(variant);
      } else {
        showInvalidCombination();
      }

      updateOptionAvailability();
    }

    optionGroups.forEach((group) => {
      group.addEventListener("change", handleOptionChange);
    });

    /* =====================================
       QUANTITY
    ===================================== */

    const decreaseButton = section.querySelector("[data-quantity-decrease]");

    const increaseButton = section.querySelector("[data-quantity-increase]");

    function getQuantity() {
      const quantity = Number.parseInt(quantityInput?.value, 10);

      return Number.isFinite(quantity) ? Math.max(1, quantity) : 1;
    }

    if (quantityInput) {
      decreaseButton?.addEventListener("click", () => {
        quantityInput.value = Math.max(1, getQuantity() - 1);
      });

      increaseButton?.addEventListener("click", () => {
        quantityInput.value = getQuantity() + 1;
      });

      quantityInput.addEventListener("change", () => {
        quantityInput.value = getQuantity();
      });
    }

    /* =====================================
       INITIAL STATE
    ===================================== */

    updateOptionLabels();
    updateOptionAvailability();

    const initialVariant = findVariant(getSelectedOptions());

    if (initialVariant) {
      updateVariant(initialVariant);
    } else {
      showInvalidCombination();
    }

    requestAnimationFrame(updateGalleryProgress);
  }

  /* =====================================
     PRODUCT RECOMMENDATIONS
  ===================================== */

  function initRecommendations(section) {
    if (section.dataset.recommendationsInitialized === "true") return;

    const productId = section.dataset.productId;

    const grid = section.querySelector("[data-recommendations-grid]");

    if (!productId || !grid) {
      section.hidden = true;
      return;
    }

    section.dataset.recommendationsInitialized = "true";

    function createProductCard(product, settings) {
      const card = document.createElement("article");
      card.className = "recommendation-card";

      const imageLink = document.createElement("a");
      imageLink.className = "recommendation-card__image";
      imageLink.href = product.url;
      imageLink.setAttribute("aria-label", product.title);

      if (product.featured_image) {
        const image = document.createElement("img");

        image.src = product.featured_image;
        image.alt = product.title;
        image.loading = "lazy";
        image.width = 500;
        image.height = 650;

        imageLink.appendChild(image);
      }

      const info = document.createElement("div");
      info.className = "recommendation-card__info";

      const title = document.createElement("a");
      title.className = "recommendation-card__title";
      title.href = product.url;
      title.textContent = product.title;

      const price = document.createElement("p");
      price.className = "recommendation-card__price";
      price.textContent = formatMoney(product.price, settings);

      info.append(title, price);
      card.append(imageLink, info);

      return card;
    }

    async function loadRecommendations() {
      try {
        const response = await fetch(
          `/recommendations/products.json?product_id=${encodeURIComponent(productId)}&limit=4&intent=related`,
        );

        if (!response.ok) {
          throw new Error(`Recommendation request failed: ${response.status}`);
        }

        const data = await response.json();
        const products = data.products || [];

        if (products.length === 0) {
          section.hidden = true;
          return;
        }

        // Reuse the product's Shopify money settings.
        const productSection = document.querySelector(
          "[data-product-settings]",
        );

        let settings = {};

        if (productSection) {
          try {
            settings = JSON.parse(productSection.textContent);
          } catch {
            settings = {};
          }
        }

        const fragment = document.createDocumentFragment();

        products.forEach((product) => {
          fragment.appendChild(createProductCard(product, settings));
        });

        grid.replaceChildren(fragment);
      } catch (error) {
        console.error("Unable to load product recommendations:", error);
        section.hidden = true;
      }
    }

    loadRecommendations();
  }

  /* =====================================
     INITIALIZATION
  ===================================== */

  function initialize(root = document) {
    if (root.matches?.("[data-product-section]")) {
      initProductSection(root);
    }

    if (root.matches?.("[data-product-recommendations]")) {
      initRecommendations(root);
    }

    root
      .querySelectorAll?.("[data-product-section]")
      .forEach(initProductSection);

    root
      .querySelectorAll?.("[data-product-recommendations]")
      .forEach(initRecommendations);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      initialize();
    });
  } else {
    initialize();
  }

  // Support Shopify theme-editor section reloads.
  document.addEventListener("shopify:section:load", (event) => {
    initialize(event.target);
  });
})();
