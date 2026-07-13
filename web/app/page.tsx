import SupportChat from "@/components/SupportChat";
import MobileNav from "@/components/MobileNav";

function Asteroid({ className }: { className: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
    >
      <path
        className="asteroid-body"
        d="M50 6C62 6 68 13 78 19C88 26 94 36 91 48C96 60 88 70 80 78C72 89 61 95 48 91C36 95 25 88 19 78C8 72 5 60 10 49C5 38 12 27 22 21C29 11 39 8 50 6Z"
      />
      <circle className="asteroid-crater" cx="34" cy="35" r="10" />
      <circle className="asteroid-crater" cx="65" cy="57" r="13" />
      <circle className="asteroid-crater" cx="38" cy="72" r="6" />
    </svg>
  );
}

const capabilities = [
  {
    eyebrow: "01 · Understand",
    title: "Classify every issue",
    copy: "Asterly identifies the topic, urgency, and escalation path before a reply is drafted.",
    className: "capability capability-lilac",
    iconClass: "capability-icon icon-purple",
  },
  {
    eyebrow: "02 · Resolve",
    title: "Ground every answer",
    copy: "Responses stay anchored to approved support documentation and cite the source used.",
    className: "capability capability-cream",
    iconClass: "capability-icon icon-orange",
  },
  {
    eyebrow: "03 · Escalate",
    title: "Know when to hand off",
    copy: "Security, billing exceptions, and production blockers reach the right team with context.",
    className: "capability capability-mint",
    iconClass: "capability-icon icon-blue",
  },
];

export default function Home() {
  return (
    <>
      <main>
        <section className="hero" aria-labelledby="hero-title">
          <nav className="site-nav" aria-label="Primary navigation">
            <a className="brand" href="#" aria-label="Asterly home">
              <span className="brand-mark" aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
              </span>
              <span>Asterly</span>
            </a>

            <div className="nav-links">
              <a href="#product">Product</a>
              <a href="#features">Features</a>
              <a href="#about">About</a>
            </div>

            <MobileNav />
            <a className="nav-cta" href="#product">
              See it in action
              <span aria-hidden="true">↗</span>
            </a>
          </nav>

          <Asteroid className="decorative-spark spark-left" />
          <Asteroid className="decorative-spark spark-right" />
          <span className="decorative-dot dot-left" aria-hidden="true" />
          <span className="decorative-dot dot-right" aria-hidden="true" />

          <div className="hero-copy">
            <p className="kicker">
              <span />
              Customer support, made intelligent
            </p>
            <h1 id="hero-title">
              Don&apos;t just answer,
              <em> understand.</em>
            </h1>
            <p className="hero-description">
              Asterly turns every customer issue into a clear next step—grounded
              in your documentation, routed with confidence, and ready to resolve.
            </p>
            <a className="primary-cta" href="#product">
              Explore Asterly
              <span className="cta-spark" aria-hidden="true">
                <Asteroid className="cta-asteroid" />
              </span>
            </a>
            <p className="cta-note">Built for fast, thoughtful support</p>
          </div>

          <div className="capability-stage" id="product">
            {capabilities.map((capability) => (
              <article className={capability.className} key={capability.title}>
                <p>{capability.eyebrow}</p>
                <div className={capability.iconClass} aria-hidden="true">
                  <Asteroid className="card-spark" />
                </div>
                <h2>{capability.title}</h2>
                <p className="capability-copy">{capability.copy}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="principles" id="features" aria-labelledby="principles-title">
          <div>
            <p className="section-label">The Asterly difference</p>
            <h2 id="principles-title">Support that knows the next best move.</h2>
          </div>
          <div className="principle-list" id="about">
            <div>
              <strong>Clear by default</strong>
              <p>Structured answers make decisions easy to understand and review.</p>
            </div>
            <div>
              <strong>Safe by design</strong>
              <p>Escalation rules and approved boundaries keep sensitive cases human-led.</p>
            </div>
            <div>
              <strong>Grounded in truth</strong>
              <p>Every response points back to the support source that informed it.</p>
            </div>
          </div>
        </section>
      </main>
      <SupportChat />
    </>
  );
}
