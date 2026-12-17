(() => {
  function initializeAnnouncementBars(scope = document) {
    const bars = [];

    if (scope.matches?.("[data-announcement-bar]")) {
      bars.push(scope);
    }

    if (scope.querySelectorAll) {
      bars.push(...scope.querySelectorAll("[data-announcement-bar]"));
    }

    bars.forEach((bar) => {
      if (bar.dataset.initialized === "true") return;

      const messages = Array.from(
        bar.querySelectorAll(".announcement-bar__message"),
      );

      if (messages.length <= 1) return;

      const viewport = bar.querySelector(".announcement-bar__viewport");
      const previousButton = bar.querySelector("[data-announcement-prev]");
      const nextButton = bar.querySelector("[data-announcement-next]");

      if (!viewport) return;

      bar.dataset.initialized = "true";

      const interval =
        Math.max(2, Number(bar.dataset.rotationInterval) || 5) * 1000;

      const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      );

      let currentIndex = messages.findIndex((message) =>
        message.classList.contains("is-active"),
      );

      if (currentIndex < 0) currentIndex = 0;

      let timer = null;
      let transitionTimer = null;
      let animationFrame = null;
      let isFocused = false;
      let isHovered = false;
      let isTouching = false;
      let transitionToken = 0;

      function stopTimer() {
        clearInterval(timer);
        timer = null;
      }

      function startTimer() {
        stopTimer();

        if (document.hidden || isFocused || isHovered || isTouching) {
          return;
        }

        timer = window.setInterval(() => {
          changeAnnouncement(1);
        }, interval);
      }

      function changeAnnouncement(direction) {
        const previousIndex = currentIndex;

        currentIndex =
          (currentIndex + direction + messages.length) % messages.length;

        if (previousIndex === currentIndex) return;

        const outgoing = messages[previousIndex];
        const incoming = messages[currentIndex];

        transitionToken++;
        const token = transitionToken;

        clearTimeout(transitionTimer);
        cancelAnimationFrame(animationFrame);

        bar.classList.toggle("is-reverse", direction < 0);

        messages.forEach((message) => {
          message.classList.remove("is-active", "is-entering", "is-leaving");

          message.setAttribute("aria-hidden", "true");
        });

        incoming.setAttribute("aria-hidden", "false");

        const animationsEnabled =
          bar.dataset.animate === "true" && !reducedMotion.matches;

        if (!animationsEnabled) {
          incoming.classList.add("is-active");
          bar.classList.remove("is-reverse");
          return;
        }

        outgoing.classList.add("is-active", "is-leaving");
        incoming.classList.add("is-entering");

        // Establish the initial animation positions.
        void viewport.offsetWidth;

        animationFrame = requestAnimationFrame(() => {
          if (token !== transitionToken) return;

          incoming.classList.remove("is-entering");
          incoming.classList.add("is-active");
        });

        transitionTimer = window.setTimeout(() => {
          if (token !== transitionToken) return;

          outgoing.classList.remove("is-active", "is-leaving");
          bar.classList.remove("is-reverse");
        }, 400);
      }

      function handlePrevious() {
        changeAnnouncement(-1);
        startTimer();
      }

      function handleNext() {
        changeAnnouncement(1);
        startTimer();
      }

      function handleFocusIn() {
        isFocused = true;
        stopTimer();
      }

      function handleFocusOut(event) {
        if (!bar.contains(event.relatedTarget)) {
          isFocused = false;
          startTimer();
        }
      }

      function handlePointerEnter() {
        isHovered = true;
        stopTimer();
      }

      function handlePointerLeave() {
        isHovered = false;
        startTimer();
      }

      function handleVisibilityChange() {
        if (document.hidden) {
          stopTimer();
        } else {
          startTimer();
        }
      }

      let touchStartX = null;
      let touchStartY = null;

      function handleTouchStart(event) {
        if (event.touches.length !== 1) return;

        touchStartX = event.touches[0].clientX;
        touchStartY = event.touches[0].clientY;

        isTouching = true;
        stopTimer();
      }

      function handleTouchEnd(event) {
        if (touchStartX === null || !event.changedTouches.length) {
          isTouching = false;
          startTimer();
          return;
        }

        const distanceX = event.changedTouches[0].clientX - touchStartX;
        const distanceY = event.changedTouches[0].clientY - touchStartY;

        const horizontalSwipe =
          Math.abs(distanceX) > 40 && Math.abs(distanceX) > Math.abs(distanceY);

        touchStartX = null;
        touchStartY = null;
        isTouching = false;

        if (horizontalSwipe) {
          changeAnnouncement(distanceX < 0 ? 1 : -1);
        }

        startTimer();
      }

      function handleTouchCancel() {
        touchStartX = null;
        touchStartY = null;
        isTouching = false;
        startTimer();
      }

      previousButton?.addEventListener("click", handlePrevious);
      nextButton?.addEventListener("click", handleNext);

      bar.addEventListener("focusin", handleFocusIn);
      bar.addEventListener("focusout", handleFocusOut);
      bar.addEventListener("pointerenter", handlePointerEnter);
      bar.addEventListener("pointerleave", handlePointerLeave);

      document.addEventListener("visibilitychange", handleVisibilityChange);

      viewport.addEventListener("touchstart", handleTouchStart, {
        passive: true,
      });

      viewport.addEventListener("touchend", handleTouchEnd, {
        passive: true,
      });

      viewport.addEventListener("touchcancel", handleTouchCancel, {
        passive: true,
      });

      // Cleanup when Shopify reloads the section.
      bar._announcementCleanup = () => {
        stopTimer();

        clearTimeout(transitionTimer);
        cancelAnimationFrame(animationFrame);

        transitionToken++;

        previousButton?.removeEventListener("click", handlePrevious);
        nextButton?.removeEventListener("click", handleNext);

        bar.removeEventListener("focusin", handleFocusIn);
        bar.removeEventListener("focusout", handleFocusOut);
        bar.removeEventListener("pointerenter", handlePointerEnter);
        bar.removeEventListener("pointerleave", handlePointerLeave);

        document.removeEventListener(
          "visibilitychange",
          handleVisibilityChange,
        );

        viewport.removeEventListener("touchstart", handleTouchStart);
        viewport.removeEventListener("touchend", handleTouchEnd);
        viewport.removeEventListener("touchcancel", handleTouchCancel);

        bar.classList.remove("is-reverse");

        delete bar.dataset.initialized;
        delete bar._announcementCleanup;
      };

      startTimer();
    });
  }

  // Initial page load.
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      initializeAnnouncementBars();
    });
  } else {
    initializeAnnouncementBars();
  }

  // Shopify theme editor support.
  document.addEventListener("shopify:section:load", (event) => {
    initializeAnnouncementBars(event.target);
  });

  document.addEventListener("shopify:section:unload", (event) => {
    const bars = [];

    if (event.target.matches?.("[data-announcement-bar]")) {
      bars.push(event.target);
    }

    if (event.target.querySelectorAll) {
      bars.push(...event.target.querySelectorAll("[data-announcement-bar]"));
    }

    bars.forEach((bar) => {
      bar._announcementCleanup?.();
    });
  });
})();
