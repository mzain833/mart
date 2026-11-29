import { useEffect, useState } from "react";

import MainLayout from "../layouts/MainLayout";
import { productService } from "../features/products/services/productService";
import useShopStore from "../store/useShopStore";

import HeroSection from "../components/home/HeroSection";
import FeaturedCategories from "../components/home/FeaturedCategories";
import TrendingProducts from "../components/home/TrendingProducts";
import PromotionalBanner from "../components/home/PromotionalBanner";
import BestSellers from "../components/home/BestSellers";
import NewsletterSection from "../components/home/NewsletterSection";

import "../components/home/home.css";
import "../components/home/home-premium.css";
import "../features/products/products.css";

const INITIAL_SECTION_STATE = {
  products: [],
  isLoading: true,
  error: null,
};

export default function HomePage() {
  const [trending, setTrending] = useState(INITIAL_SECTION_STATE);
  const [bestSellers, setBestSellers] = useState(INITIAL_SECTION_STATE);

  const addToCart = useShopStore((state) => state.addToCart);
  const toggleWishlist = useShopStore((state) => state.toggleWishlist);
  const wishlistItems = useShopStore((state) => state.wishlistItems);

  useEffect(() => {
    let isMounted = true;

    async function loadHomepageProducts() {
      const [trendingResult, bestSellerResult] = await Promise.allSettled([
        productService.getProducts({
          sort: "popular",
          limit: 8,
        }),
        productService.getProducts({
          bestSeller: true,
          sort: "popular",
          limit: 8,
        }),
      ]);

      if (!isMounted) return;

      setTrending(
        trendingResult.status === "fulfilled"
          ? {
              products: trendingResult.value,
              isLoading: false,
              error: null,
            }
          : {
              products: [],
              isLoading: false,
              error: "Trending products load nahi ho sake.",
            }
      );

      setBestSellers(
        bestSellerResult.status === "fulfilled"
          ? {
              products: bestSellerResult.value,
              isLoading: false,
              error: null,
            }
          : {
              products: [],
              isLoading: false,
              error: "Best sellers load nahi ho sake.",
            }
      );
    }

    loadHomepageProducts();

    return () => {
      isMounted = false;
    };
  }, []);

  const handleAddToCart = (product) => {
    addToCart(product);
  };

  const handleToggleWishlist = (product) => {
    toggleWishlist(product.id);
  };

  return (
    <MainLayout>
      <div className="home-page">
        {/* Original hero design intentionally preserved */}
        <HeroSection />

        <FeaturedCategories />

        <TrendingProducts
          products={trending.products}
          isLoading={trending.isLoading}
          error={trending.error}
          onAddToCart={handleAddToCart}
          onToggleWishlist={handleToggleWishlist}
          wishlistItems={wishlistItems}
        />

        <PromotionalBanner />

        <BestSellers
          products={bestSellers.products}
          isLoading={bestSellers.isLoading}
          error={bestSellers.error}
          onAddToCart={handleAddToCart}
          onToggleWishlist={handleToggleWishlist}
          wishlistItems={wishlistItems}
        />

        <NewsletterSection />
      </div>
    </MainLayout>
  );
}