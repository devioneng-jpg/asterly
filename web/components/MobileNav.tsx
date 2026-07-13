"use client";

import { useState } from "react";


export default function MobileNav() {
  const [open, setOpen] = useState(false);

  return (
    <div className="mobile-nav">
      <button
        type="button"
        className="mobile-nav-trigger"
        aria-expanded={open}
        aria-controls="mobile-navigation"
        onClick={() => setOpen((current) => !current)}
      >
        <span className="sr-only">Toggle navigation</span>
        <span aria-hidden="true" />
        <span aria-hidden="true" />
      </button>
      {open && (
        <div id="mobile-navigation" className="mobile-nav-panel">
          <a href="#product" onClick={() => setOpen(false)}>Product</a>
          <a href="#features" onClick={() => setOpen(false)}>Features</a>
          <a href="#about" onClick={() => setOpen(false)}>About</a>
          <a className="mobile-nav-cta" href="#product" onClick={() => setOpen(false)}>
            See it in action
          </a>
        </div>
      )}
    </div>
  );
}
