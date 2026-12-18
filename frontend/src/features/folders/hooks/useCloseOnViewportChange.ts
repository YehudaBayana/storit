import { useEffect } from "react";

/** Close floating menus or popovers when the viewport scrolls, resizes, or loses window focus. */
export function useCloseOnViewportChange(isOpen: boolean, onClose: () => void) {
  useEffect(() => {
    if (!isOpen) return;
    window.addEventListener("scroll", onClose, true);
    window.addEventListener("resize", onClose);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("scroll", onClose, true);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("blur", onClose);
    };
  }, [isOpen, onClose]);
}
