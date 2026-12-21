(() => {
  "use strict";

  // Phone swipe on the mushaf page (RTL): like turning a printed Arabic
  // page, swiping right goes to the next page and swiping left goes back.
  // This matches the keyboard: ArrowLeft is next, ArrowRight is previous.
  const pageSheet = document.getElementById("pageSheet");
  const nextPageButton = document.getElementById("nextPageButton");
  const previousPageButton = document.getElementById("previousPageButton");
  if (!pageSheet || !nextPageButton || !previousPageButton) return;

  // Keep vertical scrolling and pinch zoom, but let horizontal swipes
  // reach this handler instead of scrolling or chaining sideways.
  pageSheet.style.touchAction = "pan-y pinch-zoom";
  pageSheet.style.overscrollBehaviorX = "none";

  let swipeStart = null;
  let suppressClickUntil = 0;

  pageSheet.addEventListener("touchstart", (event) => {
    if (
      event.touches.length !== 1 ||
      (window.visualViewport && window.visualViewport.scale > 1.05)
    ) {
      swipeStart = null;
      return;
    }
    const touch = event.touches[0];
    // Leave the screen edges to the browser back/forward gesture.
    if (touch.clientX < 24 || touch.clientX > window.innerWidth - 24) {
      swipeStart = null;
      return;
    }
    swipeStart = { x: touch.clientX, y: touch.clientY, time: Date.now() };
  }, { passive: true });

  pageSheet.addEventListener("touchend", (event) => {
    if (!swipeStart || event.changedTouches.length !== 1) {
      swipeStart = null;
      return;
    }
    const touch = event.changedTouches[0];
    const deltaX = touch.clientX - swipeStart.x;
    const deltaY = touch.clientY - swipeStart.y;
    const elapsed = Date.now() - swipeStart.time;
    swipeStart = null;
    if (
      elapsed > 800 ||
      Math.abs(deltaX) < 50 ||
      Math.abs(deltaX) < Math.abs(deltaY) * 1.5
    ) {
      return;
    }
    // Do not let the swipe also tap the ayah hotspot under the finger.
    suppressClickUntil = Date.now() + 400;
    (deltaX > 0 ? nextPageButton : previousPageButton).click();
  }, { passive: true });

  pageSheet.addEventListener("touchcancel", () => {
    swipeStart = null;
  }, { passive: true });

  pageSheet.addEventListener("click", (event) => {
    if (Date.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
})();
