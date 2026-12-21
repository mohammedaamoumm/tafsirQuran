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
  pageSheet.addEventListener("dragstart", (event) => event.preventDefault());

  let swipeStart = null;
  let suppressClickUntil = 0;
  let lastSwipeAt = 0;

  function startSwipe(clientX, clientY) {
    if (window.visualViewport && window.visualViewport.scale > 1.05) {
      swipeStart = null;
      return;
    }
    // Leave the screen edges to the browser back/forward gesture.
    if (clientX < 24 || clientX > window.innerWidth - 24) {
      swipeStart = null;
      return;
    }
    swipeStart = { x: clientX, y: clientY, time: Date.now() };
  }

  function endSwipe(clientX, clientY) {
    if (!swipeStart) return;
    const deltaX = clientX - swipeStart.x;
    const deltaY = clientY - swipeStart.y;
    const elapsed = Date.now() - swipeStart.time;
    swipeStart = null;
    // Touch and pointer events can both report the same swipe.
    if (Date.now() - lastSwipeAt < 600) return;
    if (
      elapsed > 800 ||
      Math.abs(deltaX) < 50 ||
      Math.abs(deltaX) < Math.abs(deltaY) * 1.5
    ) {
      return;
    }
    lastSwipeAt = Date.now();
    // Do not let the swipe also tap the ayah hotspot under the finger.
    suppressClickUntil = Date.now() + 400;
    (deltaX > 0 ? nextPageButton : previousPageButton).click();
  }

  pageSheet.addEventListener("touchstart", (event) => {
    if (event.touches.length !== 1) {
      swipeStart = null;
      return;
    }
    startSwipe(event.touches[0].clientX, event.touches[0].clientY);
  }, { passive: true });

  pageSheet.addEventListener("touchend", (event) => {
    if (event.changedTouches.length !== 1) {
      swipeStart = null;
      return;
    }
    endSwipe(event.changedTouches[0].clientX, event.changedTouches[0].clientY);
  }, { passive: true });

  pageSheet.addEventListener("touchcancel", () => {
    swipeStart = null;
  }, { passive: true });

  // Pointer events cover pen and mouse drags as well as touch.
  pageSheet.addEventListener("pointerdown", (event) => {
    if (event.isPrimary === false) {
      swipeStart = null;
      return;
    }
    startSwipe(event.clientX, event.clientY);
  });

  pageSheet.addEventListener("pointerup", (event) => {
    endSwipe(event.clientX, event.clientY);
  });

  pageSheet.addEventListener("pointercancel", () => {
    swipeStart = null;
  });

  pageSheet.addEventListener("click", (event) => {
    if (Date.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
})();
