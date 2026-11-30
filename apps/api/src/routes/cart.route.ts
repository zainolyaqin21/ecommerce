import { Elysia, t } from "elysia";
import { requireAuth } from "../middlewares/auth.middleware";
import { CartError, CartService } from "../services/cart.service";

export const cartRoutes = new Elysia({ prefix: "/api/cart" })
  .get(
    "/",
    async ({ cookie, headers, set }) => {
      const auth = await requireAuth(cookie?.sessionId?.value, headers.authorization);
      if (!auth.authenticated || !auth.user) {
        set.status = auth.status;
        return {
          success: false,
          error: auth.error,
        };
      }

      try {
        const data = await CartService.getCart(auth.user.id);
        set.status = 200;
        return {
          success: true,
          data,
        };
      } catch {
        set.status = 500;
        return {
          success: false,
          error: "Internal server error",
        };
      }
    },
    {
      detail: {
        tags: ["Cart"],
        summary: "Get current user's cart",
        description:
          "Mengambil data keranjang belanja beserta daftar item dan ringkasan total milik user yang sedang login",
      },
    }
  )
  .delete(
    "/",
    async ({ cookie, headers, set }) => {
      const auth = await requireAuth(cookie?.sessionId?.value, headers.authorization);
      if (!auth.authenticated || !auth.user) {
        set.status = auth.status;
        return {
          success: false,
          error: auth.error,
        };
      }

      try {
        const data = await CartService.clearCart(auth.user.id);
        set.status = 200;
        return {
          success: true,
          message: "Cart cleared",
          data,
        };
      } catch {
        set.status = 500;
        return {
          success: false,
          error: "Internal server error",
        };
      }
    },
    {
      detail: {
        tags: ["Cart"],
        summary: "Clear current user's cart",
        description:
          "Menghapus seluruh item dari keranjang belanja milik user yang sedang login",
      },
    }
  )
  .post(
  "/item",
  async ({ body, cookie, headers, set }) => {
    const auth = await requireAuth(cookie?.sessionId?.value, headers.authorization);
    if (!auth.authenticated || !auth.user) {
      set.status = auth.status;
      return {
        success: false,
        error: auth.error,
      };
    }

    try {
      const data = await CartService.addItem(
        auth.user.id,
        body.variantId,
        body.quantity
      );
      set.status = 200;
      return {
        success: true,
        message: "Item added to cart",
        data,
      };
    } catch (error) {
      if (error instanceof CartError) {
        set.status = error.statusCode;
        return {
          success: false,
          error: error.message,
        };
      }
      set.status = 500;
      return {
        success: false,
        error: "Internal server error",
      };
    }
  },
  {
    body: t.Object({
      variantId: t.Integer({ minimum: 1 }),
      quantity: t.Integer({ minimum: 1 }),
    }),
    detail: {
      tags: ["Cart"],
      summary: "Add item to cart",
      description:
        "Menambahkan item varian produk ke keranjang belanja user yang sedang login",
    },
  }
)
  .patch(
    "/item/:itemId",
    async ({ params, body, cookie, headers, set }) => {
      const auth = await requireAuth(cookie?.sessionId?.value, headers.authorization);
      if (!auth.authenticated || !auth.user) {
        set.status = auth.status;
        return { success: false, error: auth.error };
      }

      const itemId = Number(params.itemId);
      if (!Number.isInteger(itemId) || itemId < 1) {
        set.status = 400;
        return { success: false, error: "Invalid item ID" };
      }

      try {
        const data = await CartService.updateItem(
          auth.user.id,
          itemId,
          body.quantity
        );
        set.status = 200;
        return {
          success: true,
          message: "Item updated",
          data,
        };
      } catch (error) {
        if (error instanceof CartError) {
          set.status = error.statusCode;
          return { success: false, error: error.message };
        }
        set.status = 500;
        return { success: false, error: "Internal server error" };
      }
    },
    {
      params: t.Object({
        itemId: t.String(),
      }),
      body: t.Object({
        quantity: t.Number({ minimum: 1 }),
      }),
      detail: {
        tags: ["Cart"],
        summary: "Update cart item quantity",
        description:
          "Memperbarui jumlah (quantity) item di keranjang belanja milik user yang sedang login",
      },
    }
  )
  .delete(
    "/item/:itemId",
    async ({ params, cookie, headers, set }) => {
      const auth = await requireAuth(cookie?.sessionId?.value, headers.authorization);
      if (!auth.authenticated || !auth.user) {
        set.status = auth.status;
        return { success: false, error: auth.error };
      }

      const itemId = Number(params.itemId);
      if (!Number.isInteger(itemId) || itemId < 1) {
        set.status = 400;
        return { success: false, error: "Invalid item ID" };
      }

      try {
        const data = await CartService.removeItem(
          auth.user.id,
          itemId
        );
        set.status = 200;
        return {
          success: true,
          message: "Item removed from cart",
          data,
        };
      } catch (error) {
        if (error instanceof CartError) {
          set.status = error.statusCode;
          return { success: false, error: error.message };
        }
        set.status = 500;
        return { success: false, error: "Internal server error" };
      }
    },
    {
      params: t.Object({
        itemId: t.String(),
      }),
      detail: {
        tags: ["Cart"],
        summary: "Remove item from cart",
        description:
          "Menghapus item dari keranjang belanja milik user yang sedang login",
      },
    }
  );
