(() => {
  const instances = new WeakMap();

  function initialiseHeader(header) {
    if (instances.has(header)) return;

    const section = header.closest('[id^="shopify-section-"]');
    if (!section) return;

    const controller = new AbortController();
    const { signal } = controller;

    const toggle = header.querySelector(".header__menu-toggle");
    const menu = header.querySelector(".header__mobile-menu");
    const isHomePage = header.dataset.headerHome === "true";

    let spacer = null;
    let isSticky = false;
    let originalTop = 0;
    let animationFrame = null;
    let resizeObserver = null;

    function getAnnouncementBar() {
      return document.querySelector("[data-announcement-bar]");
    }

    function updateAnnouncementHeight() {
      const announcementBar = getAnnouncementBar();

      if (!announcementBar) {
        section.style.setProperty("--announcement-bar-height", "0px");
        return;
      }

      const height = announcementBar.getBoundingClientRect().height;
      section.style.setProperty("--announcement-bar-height", `${height}px`);
    }

    function measureOriginalPosition() {
      if (isSticky) return;

      updateAnnouncementHeight();
      originalTop = section.getBoundingClientRect().top + window.scrollY;
    }

    function enableSticky() {
      if (isSticky) return;

      if (!isHomePage) {
        spacer = document.createElement("div");
        spacer.className = "header-sticky-spacer";
        spacer.style.height = `${section.offsetHeight}px`;

        section.parentNode.insertBefore(spacer, section);
      }

      section.classList.add("is-sticky");
      isSticky = true;
    }

    function disableSticky() {
      if (!isSticky) return;

      section.classList.remove("is-sticky");

      if (spacer) {
        spacer.remove();
        spacer = null;
      }

      isSticky = false;
    }

    function updateStickyState() {
      animationFrame = null;

      if (window.scrollY >= originalTop) {
        enableSticky();
      } else {
        disableSticky();
      }
    }

    function requestStickyUpdate() {
      if (animationFrame !== null) return;

      animationFrame = window.requestAnimationFrame(updateStickyState);
    }

    function closeMenu() {
      if (!toggle || !menu) return;

      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-label", "Open menu");
      menu.hidden = true;
    }

    function openMenu() {
      if (!toggle || !menu) return;

      toggle.setAttribute("aria-expanded", "true");
      toggle.setAttribute("aria-label", "Close menu");
      menu.hidden = false;
    }

    function handleMenuToggle() {
      const isOpen = toggle.getAttribute("aria-expanded") === "true";

      if (isOpen) {
        closeMenu();
      } else {
        openMenu();
      }
    }

    function handleOutsideClick(event) {
      if (!header.contains(event.target)) {
        closeMenu();
      }
    }

    function handleKeydown(event) {
      if (event.key === "Escape") {
        closeMenu();
      }
    }

    function handleResize() {
      if (!isSticky) {
        measureOriginalPosition();
      }

      if (spacer) {
        spacer.style.height = `${section.offsetHeight}px`;
      }

      requestStickyUpdate();
    }

    function destroy() {
      controller.abort();

      if (resizeObserver) {
        resizeObserver.disconnect();
      }

      if (animationFrame !== null) {
        window.cancelAnimationFrame(animationFrame);
      }

      disableSticky();
      section.style.removeProperty("--announcement-bar-height");

      instances.delete(header);
    }

    measureOriginalPosition();

    window.addEventListener("scroll", requestStickyUpdate, {
      passive: true,
      signal,
    });

    window.addEventListener("resize", handleResize, {
      passive: true,
      signal,
    });

    document.addEventListener("click", handleOutsideClick, { signal });
    document.addEventListener("keydown", handleKeydown, { signal });

    if (toggle && menu) {
      toggle.addEventListener("click", handleMenuToggle, { signal });

      menu.querySelectorAll("a").forEach((link) => {
        link.addEventListener("click", closeMenu, { signal });
      });
    }

    const announcementBar = getAnnouncementBar();

    if (announcementBar && "ResizeObserver" in window) {
      resizeObserver = new ResizeObserver(() => {
        if (!isSticky) {
          measureOriginalPosition();
          requestStickyUpdate();
        }
      });

      resizeObserver.observe(announcementBar);
    }

    requestStickyUpdate();

    instances.set(header, { destroy });
  }

  function initialiseWithin(root = document) {
    if (root.matches?.("[data-site-header]")) {
      initialiseHeader(root);
    }

    root.querySelectorAll?.("[data-site-header]").forEach(initialiseHeader);
  }

  function destroyWithin(root) {
    if (root.matches?.("[data-site-header]")) {
      instances.get(root)?.destroy();
    }

    root.querySelectorAll?.("[data-site-header]").forEach((header) => {
      instances.get(header)?.destroy();
    });
  }

  initialiseWithin();

  document.addEventListener("shopify:section:load", (event) => {
    initialiseWithin(event.target);
  });

  document.addEventListener("shopify:section:unload", (event) => {
    destroyWithin(event.target);
  });
})();
