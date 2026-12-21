const ZOOM_EXEMPT_SELECTOR = '.image-zoom-stage';

function isZoomExempt(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(ZOOM_EXEMPT_SELECTOR) !== null;
}

/**
 * Browsers keep page-level pinch and double-tap zoom even when the viewport
 * meta asks for `user-scalable=no` (iOS Safari ignores it). This blocks those
 * gestures everywhere except inside the image zoom viewer, where pinch is the
 * point.
 */
export function installPageZoomLock(): () => void {
  const preventGesture = (event: Event) => {
    if (!isZoomExempt(event.target)) event.preventDefault();
  };

  const preventMultiTouch = (event: TouchEvent) => {
    if (event.touches.length > 1 && !isZoomExempt(event.target)) event.preventDefault();
  };

  const preventCtrlWheel = (event: WheelEvent) => {
    if (event.ctrlKey && !isZoomExempt(event.target)) event.preventDefault();
  };

  const options: AddEventListenerOptions = { passive: false };
  const target = document as EventTarget;
  target.addEventListener('gesturestart', preventGesture, options);
  target.addEventListener('gesturechange', preventGesture, options);
  target.addEventListener('gestureend', preventGesture, options);
  target.addEventListener('touchmove', preventMultiTouch as EventListener, options);
  target.addEventListener('wheel', preventCtrlWheel as EventListener, options);

  return () => {
    target.removeEventListener('gesturestart', preventGesture);
    target.removeEventListener('gesturechange', preventGesture);
    target.removeEventListener('gestureend', preventGesture);
    target.removeEventListener('touchmove', preventMultiTouch as EventListener);
    target.removeEventListener('wheel', preventCtrlWheel as EventListener);
  };
}
