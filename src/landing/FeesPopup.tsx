import { useEffect, useRef } from "react";
import { MdClose } from "react-icons/md";

import "@fontsource-variable/plus-jakarta-sans";

interface FeesPopupProps {
  open: boolean;
  onClose: () => void;
  serviceFeePercent: number;
}

export function FeesPopup({ open, onClose, serviceFeePercent }: FeesPopupProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;

    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = window.requestAnimationFrame(() => closeButtonRef.current?.focus());

    const focusableElements = () => {
      const dialog = dialogRef.current;
      if (!dialog) return [];
      return Array.from(
        dialog.querySelectorAll<HTMLElement>(
          "button, [href], input, select, textarea, [tabindex]:not([tabindex=\"-1\"])",
        ),
      ).filter((element) => !element.hasAttribute("disabled"));
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const elements = focusableElements();
      if (elements.length === 0) {
        event.preventDefault();
        return;
      }
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const onMouseDown = (event: MouseEvent) => {
      if (dialogRef.current && !dialogRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);

    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
      document.body.style.overflow = previousOverflow;
      previousFocus.current?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="gf-fees-popup-backdrop" role="presentation">
      <div
        ref={dialogRef}
        className="gf-fees-popup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gf-fees-popup-title"
        tabIndex={-1}
      >
        <header className="gf-fees-popup__header">
          <div>
            <span className="gf-fees-popup__eyebrow">STAAVLO · FEES</span>
            <h2 id="gf-fees-popup-title">How fees work</h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="gf-fees-popup__close"
            onClick={onClose}
            aria-label="Close fee details"
          >
            <MdClose size={20} />
          </button>
        </header>
        <div className="gf-fees-popup__body">
          <div className="gf-fees-popup__summary">
            <strong>{serviceFeePercent}%</strong>
            <span>Staavlo service fee on every gift</span>
          </div>
          <p>
            This fee keeps Staavlo operating, funds payout monitoring and helps us support senders and
            receivers when something goes wrong.
          </p>
          <section>
            <h3>Other costs</h3>
            <p>
              Conversion, delivery and network costs vary. They are listed separately in the review
              screen before you sign.
            </p>
          </section>
          <section>
            <h3>No hidden deductions</h3>
            <p>
              The receiver’s estimated GH¢ amount and the total charged to you are both shown before
              approval.
            </p>
          </section>
        </div>
        <footer className="gf-fees-popup__footer">
          <button type="button" className="gf-fees-popup__action" onClick={onClose}>
            I understand
          </button>
        </footer>
      </div>
    </div>
  );
}