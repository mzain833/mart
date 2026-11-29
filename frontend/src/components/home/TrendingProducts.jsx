import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

import HomeProductGrid from "./HomeProductGrid";

export default function TrendingProducts({
  products = [],
  isLoading = false,
  error = null,
  onAddToCart,
  onToggleWishlist,
  wishlistItems = [],
}) {
  return (
    <section className="home-section products-section">
      <div className="home-container">
        <div className="section-heading home-premium-heading">
          <div>
            <span className="section-eyebrow">WHAT'S POPULAR</span>

            <h2>Trending Now</h2>

            <p>Discover products gaining attention in our collection.</p>
          </div>

          <Link to="/shop" className="section-link">
            Explore All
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
          emptyTitle="Something exciting is coming."
          emptyDescription="Trending products will appear here when they become available."
        />
      </div>
    </section>
  );
}