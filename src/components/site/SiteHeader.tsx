"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { Logo } from "@/components/brand/Logo";

const links = [
  { href: "/#how", label: "How it works" },
  { href: "/#inside", label: "Inside the cut" },
  { href: "/#use-cases", label: "Use cases" },
];

export function SiteHeader() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth >= 900) setOpen(false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return (
    <header className="site-header">
      <div className="wrap site-header__inner">
        <Logo />
        <nav className="site-nav" aria-label="Main navigation">
          {links.map((link) => (
            <a key={link.href} href={link.href} className="site-nav__link">
              {link.label}
            </a>
          ))}
          <a href="/pricing" className="site-nav__link">
            Pricing
          </a>
        </nav>
        <div className="site-header__actions">
          <a href="/pricing" className="site-header__pricing">
            Pricing
          </a>
          <a href="/sign-in" className="site-header__signin">
            Sign in
          </a>
          <a href="/sign-up" className="btn btn-primary btn-sm site-header__cta">
            Start free
            <ArrowUpRight size={16} aria-hidden="true" />
          </a>
          <button
            type="button"
            className="menu-toggle"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
        </div>
      </div>
      {open && (
        <div id="mobile-menu" className="mobile-menu">
          <nav className="wrap mobile-menu__nav" aria-label="Mobile navigation">
            {links.map((link) => (
              <a key={link.href} href={link.href} className="mobile-menu__link" onClick={() => setOpen(false)}>
                {link.label}
              </a>
            ))}
            <a href="/sign-in" className="mobile-menu__link" onClick={() => setOpen(false)}>
              Sign in
            </a>
            <a href="/sign-up" className="btn btn-primary btn-block" onClick={() => setOpen(false)}>
              Start cutting free
              <ArrowUpRight size={18} aria-hidden="true" />
            </a>
          </nav>
        </div>
      )}
    </header>
  );
}
