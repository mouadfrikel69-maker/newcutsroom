import { ArrowUpRight } from "lucide-react";
import { Logo } from "@/components/brand/Logo";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="wrap site-footer__grid">
        <div className="site-footer__brand">
          <Logo />
          <p>Long footage in. Sharp clips out. Built for creators who would rather post than scrub a timeline.</p>
        </div>
        <nav className="site-footer__col" aria-label="Product links">
          <p className="site-footer__title">Product</p>
          <a href="#how">How it works</a>
          <a href="#inside">Inside the cut</a>
          <a href="#use-cases">Use cases</a>
        </nav>
        <nav className="site-footer__col" aria-label="Account links">
          <p className="site-footer__title">Get started</p>
          <a href="/sign-up">Create an account</a>
          <a href="/sign-in">Sign in</a>
          <a href="/sign-up" className="site-footer__cta">
            Open the studio
            <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </nav>
      </div>
      <div className="wrap site-footer__base">
        <span>© {new Date().getFullYear()} Cutsroom</span>
        <span>Made for the cutting room.</span>
      </div>
    </footer>
  );
}
