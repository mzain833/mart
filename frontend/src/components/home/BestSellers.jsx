import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

import HomeProductGrid from "./HomeProductGrid";

export default function BestSellers({
  products = [],
  isLoading = false,
  error = null,
  onAddToCart,
  onToggleWishlist,
  wishlistItems = [],
}) {
  return (
    <section className="home-section best-sellers-section">
      <div className="home-container">
        <div className="section-heading home-premium-heading">
          <div>
            <span className="section-eyebrow">CUSTOMER FAVOURITES</span>

            <h2>Best Sellers</h2>

            <p>Explore customer favourites from the NexaMart collection.</p>
          </div>

          <Link to="/shop" className="section-link">
            View Collection
            <ArrowRight size={16} />
          </Link>
        </div>

        <HomeProductGrid
          products={products}
          isLoading={isLoading}
          error={error}
          onAddToCart={onAddToCart}
          onToggleWishlist={onToggleWishlist}
          wishlistItems={wishlistItems}
          emptyTitle="Your next favourite awaits."
          emptyDescription="Our best-selling collection will appear here when products are available."
        />
      </div>
    </section>
  );
}