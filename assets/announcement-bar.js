(function () {
  function initializeAnnouncementBars(scope) {
    const bars = [];

    if (scope.matches && scope.matches("[data-announcement-bar]")) {
      bars.push(scope);
    }

    if (scope.querySelectorAll) {
      bars.push(...scope.querySelectorAll("[data-announcement-bar]"));
    }

    bars.forEach(function (bar) {
      if (bar.dataset.initialized === "true") return;

      const announcements = Array.from(
        bar.querySelectorAll(".announcement-bar__message"),
      );

      if (announcements.length <= 1) return;

      const viewport = bar.querySelector(".announcement-bar__viewport");
      const previousButton = bar.querySelector("[data-announcement-prev]");
      const nextButton = bar.querySelector("[data-announcement-next]");

      if (!viewport || !previousButton || !nextButton) return;

      bar.dataset.initialized = "true";

      const interval = Number(bar.dataset.rotationInterval) * 1000 || 5000;

      const animationsEnabled =
        bar.dataset.animate === "true" &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      let currentIndex = announcements.findIndex(function (message) {
        return message.classList.contains("is-active");
      });

      if (currentIndex < 0) currentIndex = 0;

      let timer = null;
      let transitionTimer = null;
      let animationFrame = null;

      let isHovered = false;
      let isFocused = false;
      let isTouching = false;

      let touchStartX = null;
      let touchStartY = null;

      let transitionToken = 0;

      function shouldPause() {
        return isHovered || isFocused || isTouching || document.hidden;
      }

      function stopTimer() {
        clearInterval(timer);
        timer = null;
        bar._announcementTimer = null;
      }

      function startTimer() {
        stopTimer();

        if (shouldPause()) return;

        timer = setInterval(function () {
          changeAnnouncement(1);
        }, interval);

        bar._announcementTimer = timer;
      }

      function changeAnnouncement(direction) {
        const previousIndex = currentIndex;

        currentIndex =
          (currentIndex + direction + announcements.length) %
          announcements.length;

        const outgoing = announcements[previousIndex];
        const incoming = announcements[currentIndex];

        if (outgoing === incoming) return;

        transitionToken++;

        const token = transitionToken;

        // Cancel any unfinished transition.
        clearTimeout(transitionTimer);
        cancelAnimationFrame(animationFrame);

        // Update direction.
        bar.classList.toggle("is-reverse", direction < 0);

        // Reset all announcement states.
        announcements.forEach(function (announcement) {
          announcement.classList.remove(
            "is-active",
            "is-entering",
            "is-leaving",
          );

          announcement.setAttribute("aria-hidden", "true");
        });

        incoming.setAttribute("aria-hidden", "false");

        if (!animationsEnabled) {
          outgoing.classList.remove("is-leaving");

          incoming.classList.add("is-active");

          bar.classList.remove("is-reverse");

          return;
        }

        // Establish the starting positions.
        outgoing.classList.add("is-leaving");
        incoming.classList.add("is-entering");

        // Force the browser to register the initial styles.
        void incoming.offsetWidth;

        // Start the transition on the next animation frame.
        animationFrame = requestAnimationFrame(function () {
          if (token !== transitionToken) return;

          incoming.classList.remove("is-entering");
          incoming.classList.add("is-active");
        });

        // Clean up the outgoing message after the transition.
        transitionTimer = window.setTimeout(function () {
          if (token !== transitionToken) return;

          outgoing.classList.remove("is-leaving");
        }, 450);
      }

      // Navigation controls.
      function handlePrevious() {
        changeAnnouncement(-1);
        startTimer();
      }

      function handleNext() {
        changeAnnouncement(1);
        startTimer();
      }

      previousButton.addEventListener("click", handlePrevious);
      nextButton.addEventListener("click", handleNext);

      // Mouse interaction.
      function handleMouseEnter() {
        isHovered = true;
        stopTimer();
      }

      function handleMouseLeave() {
        isHovered = false;
        startTimer();
      }

      // Keyboard interaction.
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

      bar.addEventListener("mouseenter", handleMouseEnter);
      bar.addEventListener("mouseleave", handleMouseLeave);
      bar.addEventListener("focusin", handleFocusIn);
      bar.addEventListener("focusout", handleFocusOut);

      // Browser tab visibility.
      function handleVisibilityChange() {
        if (document.hidden) {
          stopTimer();
        } else {
          startTimer();
        }
      }

      document.addEventListener("visibilitychange", handleVisibilityChange);

      // Mobile swipe support.
      function handleTouchStart(event) {
        if (event.touches.length !== 1) return;

        touchStartX = event.touches[0].clientX;
        touchStartY = event.touches[0].clientY;

        isTouching = true;
        stopTimer();
      }

      function handleTouchEnd(event) {
        if (touchStartX === null || !event.changedTouches.length) return;

        const touchEndX = event.changedTouches[0].clientX;
        const touchEndY = event.changedTouches[0].clientY;

        const distanceX = touchEndX - touchStartX;
        const distanceY = touchEndY - touchStartY;

        const isHorizontalSwipe =
          Math.abs(distanceX) > 40 && Math.abs(distanceX) > Math.abs(distanceY);

        isTouching = false;
        touchStartX = null;
        touchStartY = null;

        if (isHorizontalSwipe) {
          // Swipe left = next.
          // Swipe right = previous.
          changeAnnouncement(distanceX < 0 ? 1 : -1);
        }

        startTimer();
      }

      function handleTouchCancel() {
        isTouching = false;
        touchStartX = null;
        touchStartY = null;

        startTimer();
      }

      viewport.addEventListener("touchstart", handleTouchStart, {
        passive: true,
      });

      viewport.addEventListener("touchend", handleTouchEnd, {
        passive: true,
      });

      viewport.addEventListener("touchcancel", handleTouchCancel, {
        passive: true,
      });

      // Cleanup when Shopify unloads the section.
      bar._announcementCleanup = function () {
        stopTimer();

        clearTimeout(transitionTimer);
        cancelAnimationFrame(animationFrame);

        transitionToken++;

        previousButton.removeEventListener("click", handlePrevious);
        nextButton.removeEventListener("click", handleNext);

        bar.removeEventListener("mouseenter", handleMouseEnter);
        bar.removeEventListener("mouseleave", handleMouseLeave);
        bar.removeEventListener("focusin", handleFocusIn);
        bar.removeEventListener("focusout", handleFocusOut);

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
    document.addEventListener("DOMContentLoaded", function () {
      initializeAnnouncementBars(document);
    });
  } else {
    initializeAnnouncementBars(document);
  }

  // Shopify theme editor support.
  if (!window.announcementBarEventsBound) {
    document.addEventListener("shopify:section:load", function (event) {
      initializeAnnouncementBars(event.target);
    });

    document.addEventListener("shopify:section:unload", function (event) {
      const bars = [];

      if (
        event.target.matches &&
        event.target.matches("[data-announcement-bar]")
      ) {
        bars.push(event.target);
      }

      if (event.target.querySelectorAll) {
        bars.push(...event.target.querySelectorAll("[data-announcement-bar]"));
      }

      bars.forEach(function (bar) {
        if (bar._announcementCleanup) {
          bar._announcementCleanup();
        }
      });
    });

    window.announcementBarEventsBound = true;
  }
})();
