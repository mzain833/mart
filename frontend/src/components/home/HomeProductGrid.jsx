import ProductCard from "../product/ProductCard";

const SKELETON_ITEMS = Array.from({ length: 4 }, (_, index) => index);

export default function HomeProductGrid({
  products = [],
  isLoading = false,
  error = null,
  onAddToCart,
  onToggleWishlist,
  wishlistItems = [],
  emptyTitle,
  emptyDescription,
}) {
  if (isLoading) {
    return (
      <div className="home-products-grid" aria-label="Loading products">
        {SKELETON_ITEMS.map((item) => (
          <div className="home-product-skeleton" key={item}>
            <div className="home-product-skeleton-image" />
            <div className="home-product-skeleton-line" />
            <div className="home-product-skeleton-line is-short" />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="home-products-message" role="status">
        <h3>Products temporarily unavailable</h3>
        <p>{error}</p>
      </div>
    );
  }

  if (!products.length) {
    return (
      <div className="home-products-message">
        <h3>{emptyTitle}</h3>
        <p>{emptyDescription}</p>
      </div>
    );
  }

  return (
    <div className="home-products-grid">
      {products.map((product) => (
        <ProductCard
          key={product.id}
          product={product}
          onAddToCart={onAddToCart}
          onToggleWishlist={onToggleWishlist}
          isWishlisted={wishlistItems.includes(product.id)}
        />
      ))}
    </div>
  );
}