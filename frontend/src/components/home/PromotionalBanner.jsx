import { ArrowRight, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";

export default function PromotionalBanner() {
  return (
    <section className="promotion-section">
      <div className="home-container">
        <div className="promotion-banner">
          <div className="promotion-content">
            <span className="section-eyebrow">
              <Sparkles size={13} />
              A NEW WAY TO DISCOVER
            </span>

            <h2>
              Shopping that
              <span>feels different.</span>
            </h2>

            <p>
              Thoughtfully selected products, effortless discovery and
              an experience designed to make everyday shopping better.
            </p>

            <Link to="/shop" className="home-button promotion-button">
              Discover the Collection
              <ArrowRight size={17} />
            </Link>
          </div>

          <div className="promotion-decoration" aria-hidden="true">
            <div className="promotion-orbit promotion-orbit-one" />
            <div className="promotion-orbit promotion-orbit-two" />

            <div className="promotion-monogram">N</div>

            <span className="promotion-decoration-dot" />
          </div>

          <span className="promotion-watermark" aria-hidden="true">
            NEXAMART
          </span>
        </div>
      </div>
    </section>
  );
}