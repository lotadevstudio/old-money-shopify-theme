(() => {
  const heroes = document.querySelectorAll("[data-hero-parallax]");

  if (!heroes.length) return;

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  if (reduceMotion.matches) return;

  let ticking = false;

  function updateParallax() {
    const scrollPosition = window.scrollY;

    heroes.forEach((hero) => {
      const image = hero.querySelector(".hero__image");

      if (!image) return;

      image.style.setProperty("--hero-parallax-offset", `${scrollPosition}px`);
    });

    ticking = false;
  }

  function requestUpdate() {
    if (ticking) return;

    ticking = true;
    window.requestAnimationFrame(updateParallax);
  }

  window.addEventListener("scroll", requestUpdate, {
    passive: true,
  });

  window.addEventListener("resize", requestUpdate);

  updateParallax();
})();
