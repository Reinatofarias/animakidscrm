// Vídeos do site: tocam mudos quando aparecem na tela e pausam quando saem (economiza dados no celular).
(() => {
  const videos = document.querySelectorAll('video[data-auto]');
  if (!videos.length) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !('IntersectionObserver' in window)) {
    videos.forEach(video => { video.controls = true; });
    return;
  }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const video = entry.target;
      if (entry.isIntersecting) video.play().catch(() => { video.controls = true; });
      else video.pause();
    }
  }, { rootMargin: '120px 0px', threshold: 0.25 });
  videos.forEach(video => observer.observe(video));
})();
