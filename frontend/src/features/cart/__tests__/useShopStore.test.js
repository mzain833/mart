import { beforeEach, describe, expect, it } from "vitest";

import useShopStore from "../../../store/useShopStore";

const product = {
  id: "product-1",
  name: "Test Product",
  price: 150,
  stock: 3,
};

beforeEach(() => {
  localStorage.clear();
  useShopStore.setState({ cartItems: [], wishlistItems: [] });
});

describe("useShopStore cart", () => {
  it("adds items to the cart and merges duplicate products", () => {
    useShopStore.getState().addToCart(product, 2);
    useShopStore.getState().addToCart(product, 1);

    const { cartItems, getCartCount, getCartSubtotal } = useShopStore.getState();

    expect(cartItems).toHaveLength(1);
    expect(cartItems[0].quantity).toBe(3);
    expect(getCartCount()).toBe(3);
    expect(getCartSubtotal()).toBe(450);
  });

  it("clamps quantities to available stock and ignores invalid products", () => {
    useShopStore.getState().addToCart(product, 10);

    expect(useShopStore.getState().cartItems[0].quantity).toBe(3);

    useShopStore.getState().updateQuantity(product.id, 99);
    expect(useShopStore.getState().cartItems[0].quantity).toBe(3);

    useShopStore.getState().updateQuantity(product.id, 0);
    expect(useShopStore.getState().cartItems[0].quantity).toBe(1);

    useShopStore.getState().addToCart({ ...product, id: "no-stock", stock: 0 });
    useShopStore.getState().addToCart({ ...product, id: "missing-stock", stock: undefined });
    useShopStore.getState().addToCart({ ...product, id: undefined });

    expect(useShopStore.getState().cartItems).toHaveLength(1);
    expect(useShopStore.getState().cartItems[0].product.id).toBe(product.id);
  });

  it("removes an item and clears the cart", () => {
    useShopStore.getState().addToCart(product, 2);
    useShopStore.getState().addToCart({ ...product, id: "product-2", price: 50, stock: 4 }, 1);

    useShopStore.getState().removeFromCart(product.id);

    expect(useShopStore.getState().cartItems).toHaveLength(1);
    expect(useShopStore.getState().getCartSubtotal()).toBe(50);

    useShopStore.getState().clearCart();

    expect(useShopStore.getState().cartItems).toEqual([]);
    expect(useShopStore.getState().getCartCount()).toBe(0);
  });
});

describe("useShopStore wishlist", () => {
  it("toggles wishlist items and removes them", () => {
    useShopStore.getState().toggleWishlist("product-1");
    useShopStore.getState().toggleWishlist("product-2");

    expect(useShopStore.getState().wishlistItems).toEqual([
      "product-1",
      "product-2",
    ]);
    expect(useShopStore.getState().getWishlistCount()).toBe(2);

    useShopStore.getState().toggleWishlist("product-1");
    expect(useShopStore.getState().wishlistItems).toEqual(["product-2"]);

    useShopStore.getState().removeFromWishlist("product-2");
    expect(useShopStore.getState().wishlistItems).toEqual([]);
  });
});
