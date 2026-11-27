import { animate, scroll } from 'motion';

let stopScroll: (() => void) | null = null;

function resetMotion() {
  if (stopScroll) {
    try {
      stopScroll();
    } catch {
      // ignore cleanup errors on detached nodes
    }
    stopScroll = null;
  }
}

function setupMotion() {
  resetMotion();

  const progressBar = document.getElementById('reading-progress');
  if (!progressBar) return;

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    progressBar.style.transform = 'scaleX(0)';
    return;
  }

  const stop = scroll(
    animate(progressBar, { scaleX: [0, 1] }, { ease: 'linear' })
  );
  if (typeof stop === 'function') {
    stopScroll = stop;
  }
}

document.addEventListener('astro:before-preparation', resetMotion);
document.addEventListener('astro:page-load', setupMotion);
if (document.readyState !== 'loading') {
  setupMotion();
} else {
  document.addEventListener('DOMContentLoaded', setupMotion);
}
