
import { useState } from "react";

const CATEGORIES = [
  {
    id: "electronics",
    name: "Electronics",
    description: "Technology for everyday life",
    symbol: "01",
    theme: "category-electronics",
    image:
      "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=900&auto=format&fit=crop&q=85",
    href: "/categories?category=Electronics",
  },
  {
    id: "fashion",
    name: "Fashion",
    description: "Style that speaks for you",
    symbol: "02",
    theme: "category-fashion",
    image:
      "https://images.unsplash.com/photo-1483985988355-763728e1935b?w=900&auto=format&fit=crop&q=85",
    href: "/categories?category=Fashion",
  },
  {
    id: "home-living",
    name: "Home & Living",
    description: "Make your space yours",
    symbol: "03",
    theme: "category-living",
    image:
      "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?w=900&auto=format&fit=crop&q=85",
    href: "/categories?category=Home%20%26%20Living",
  },
  {
    id: "beauty",
    name: "Beauty",
    description: "Everyday care and essentials",
    symbol: "04",
    theme: "category-beauty",
    image:
      "https://images.unsplash.com/photo-1596462502278-27bfdc403348?w=900&auto=format&fit=crop&q=85",
    href: "/categories?category=Beauty",
  },
];

function FeaturedCategoryCard({ category }) {
  const [imageLoaded, setImageLoaded] = useState(false);

  return (
    <a
      href={category.href}
      className={`category-card ${category.theme} ${
        imageLoaded ? "has-image" : ""
      }`}
    >
      <img
        className="category-card-image"
        src={category.image}
        alt=""
        aria-hidden="true"
        loading="lazy"
        decoding="async"
        onLoad={() => setImageLoaded(true)}
        onError={() => setImageLoaded(false)}
      />

      <span className="category-number">
        {category.symbol}
      </span>

      <div className="category-card-content">
        <h3>{category.name}</h3>

        <p>{category.description}</p>

        <span className="category-arrow" aria-hidden="true">
          →
        </span>
      </div>
    </a>
  );
}

export default function FeaturedCategories() {
  return (
    <section className="home-section categories-section">
      <div className="home-container">
        <div className="section-heading">
          <div>
            <span className="section-eyebrow">
              EXPLORE THE STORE
            </span>

            <h2>Find Your Category</h2>

            <p>
              Explore collections that fit your lifestyle.
            </p>
          </div>

          <a href="/categories" className="section-link">
            All Categories <span aria-hidden="true">→</span>
          </a>
        </div>

        <div className="categories-grid">
          {CATEGORIES.map((category) => (
            <FeaturedCategoryCard
              category={category}
              key={category.id}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
