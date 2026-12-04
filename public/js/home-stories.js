// A user-controlled, scroll-snap story carousel: no autoplay and full keyboard access.
document.querySelectorAll('[data-story-carousel]').forEach((viewport) => {
  const section = viewport.closest('.home-story');
  const slides = Array.from(viewport.querySelectorAll('.home-story__card'));
  const previous = section && section.querySelector('[data-story-prev]');
  const next = section && section.querySelector('[data-story-next]');
  const count = section && section.querySelector('[data-story-count]');
  if (!section || slides.length < 2 || !previous || !next) return;

  const stepSize = () => {
    const first = slides[0];
    const gap = parseFloat(getComputedStyle(viewport.querySelector('.home-story__track')).columnGap) || 0;
    return first.getBoundingClientRect().width + gap;
  };

  const update = () => {
    const step = stepSize();
    const index = Math.min(slides.length, Math.max(1, Math.round(viewport.scrollLeft / step) + 1));
    previous.disabled = viewport.scrollLeft <= 2;
    next.disabled = viewport.scrollLeft + viewport.clientWidth >= viewport.scrollWidth - 2;
    if (count) count.textContent = `${index} / ${slides.length}`;
  };

  const move = (direction) => viewport.scrollBy({ left: direction * stepSize(), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  previous.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  viewport.addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });
  window.addEventListener('resize', update, { passive: true });
  update();
});
