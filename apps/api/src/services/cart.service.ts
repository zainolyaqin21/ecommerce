import { db, carts, cartsItem, productVariants, products } from "@ecommerce/db";
import { and, eq } from "drizzle-orm";

export class CartError extends Error {
  constructor(
    message: string,
    public readonly statusCode: 400 | 404 = 400
  ) {
    super(message);
    this.name = "CartError";
  }
}

export interface CartItemResponse {
  id: number;
  variantId: number;
  productName: string;
  variantName: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  availableStock: number;
  imageUrl: string | null;
}

export interface CartSummary {
  totalItems: number;
  totalUniqueItems: number;
  subtotal: number;
}

export interface CartResponse {
  id: number;
  items: CartItemResponse[];
  summary: CartSummary;
}

type DbClient = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export class CartService {
  private static async getOrCreateCartId(
    userId: number,
    tx: DbClient = db
  ): Promise<number> {
    const [existingCart] = await tx
      .select({ id: carts.id })
      .from(carts)
      .where(eq(carts.userId, userId))
      .limit(1);

    if (existingCart) {
      return existingCart.id;
    }

    const [inserted] = await tx.insert(carts).values({ userId });
    return inserted.insertId;
  }

  static async getCartById(
    cartId: number,
    tx: DbClient = db
  ): Promise<CartResponse> {
    const rows = await tx
      .select({
        id: cartsItem.id,
        variantId: cartsItem.variantId,
        quantity: cartsItem.quantity,
        variantName: productVariants.name,
        sku: productVariants.sku,
        unitPrice: productVariants.price,
        availableStock: productVariants.stock,
        variantImageUrl: productVariants.imageUrl,
        productName: products.name,
        productImageUrl: products.imageUrl,
      })
      .from(cartsItem)
      .innerJoin(productVariants, eq(cartsItem.variantId, productVariants.id))
      .innerJoin(products, eq(productVariants.productId, products.id))
      .where(eq(cartsItem.cartId, cartId));

    const items: CartItemResponse[] = rows.map((row) => ({
      id: row.id,
      variantId: row.variantId,
      productName: row.productName,
      variantName: row.variantName,
      sku: row.sku,
      quantity: row.quantity,
      unitPrice: row.unitPrice,
      subtotal: row.unitPrice * row.quantity,
      availableStock: row.availableStock,
      imageUrl: row.variantImageUrl ?? row.productImageUrl ?? null,
    }));

    const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);
    const subtotal = items.reduce((sum, item) => sum + item.subtotal, 0);

    return {
      id: cartId,
      items,
      summary: {
        totalItems,
        totalUniqueItems: items.length,
        subtotal,
      },
    };
  }

  static async getCart(userId: number): Promise<CartResponse> {
    const cartId = await this.getOrCreateCartId(userId);
    return this.getCartById(cartId);
  }

  static async addItem(
    userId: number,
    variantId: number,
    quantity: number
  ): Promise<CartResponse> {
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new CartError("Quantity must be a positive integer", 400);
    }

    return db.transaction(async (tx) => {
      const [variant] = await tx
        .select()
        .from(productVariants)
        .where(eq(productVariants.id, variantId))
        .limit(1);

      if (!variant) {
        throw new CartError("Product variant not found", 404);
      }

      if (variant.stock <= 0) {
        throw new CartError("Product is out of stock", 400);
      }

      const cartId = await this.getOrCreateCartId(userId, tx);

      const [existingItem] = await tx
        .select()
        .from(cartsItem)
        .where(and(eq(cartsItem.cartId, cartId), eq(cartsItem.variantId, variantId)))
        .limit(1);

      const newQuantity = existingItem ? existingItem.quantity + quantity : quantity;

      if (newQuantity > variant.stock) {
        throw new CartError(
          `Insufficient stock. Available stock: ${variant.stock}`,
          400
        );
      }

      if (existingItem) {
        await tx
          .update(cartsItem)
          .set({ quantity: newQuantity })
          .where(eq(cartsItem.id, existingItem.id));
      } else {
        await tx.insert(cartsItem).values({
          cartId,
          variantId,
          quantity: newQuantity,
        });
      }

      return this.getCartById(cartId, tx);
    });
  }

  static async updateItem(
    userId: number,
    itemId: number,
    quantity: number
  ): Promise<CartResponse> {
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new CartError("Quantity must be a positive integer", 400);
    }

    return db.transaction(async (tx) => {
      // Verify item belongs to this user's cart
      const [existingItem] = await tx
        .select({
          id: cartsItem.id,
          cartId: cartsItem.cartId,
          variantId: cartsItem.variantId,
          quantity: cartsItem.quantity,
          cartUserId: carts.userId,
        })
        .from(cartsItem)
        .innerJoin(carts, eq(cartsItem.cartId, carts.id))
        .where(and(eq(cartsItem.id, itemId), eq(carts.userId, userId)))
        .limit(1);

      if (!existingItem) {
        throw new CartError("Cart item not found", 404);
      }

      // Validate stock
      const [variant] = await tx
        .select({ stock: productVariants.stock })
        .from(productVariants)
        .where(eq(productVariants.id, existingItem.variantId))
        .limit(1);

      if (!variant || quantity > variant.stock) {
        throw new CartError(
          `Insufficient stock. Available stock: ${variant?.stock ?? 0}`,
          400
        );
      }

      await tx
        .update(cartsItem)
        .set({ quantity })
        .where(eq(cartsItem.id, itemId));

      return this.getCartById(existingItem.cartId, tx);
    });
  }

  static async removeItem(
    userId: number,
    itemId: number
  ): Promise<{ summary: CartSummary }> {
    return db.transaction(async (tx) => {
      // Verify item belongs to this user's cart
      const [existingItem] = await tx
        .select({
          id: cartsItem.id,
          cartId: cartsItem.cartId,
          cartUserId: carts.userId,
        })
        .from(cartsItem)
        .innerJoin(carts, eq(cartsItem.cartId, carts.id))
        .where(and(eq(cartsItem.id, itemId), eq(carts.userId, userId)))
        .limit(1);

      if (!existingItem) {
        throw new CartError("Cart item not found", 404);
      }

      await tx.delete(cartsItem).where(eq(cartsItem.id, itemId));

      const cart = await this.getCartById(existingItem.cartId, tx);

      return {
        summary: cart.summary,
      };
    });
  }

  static async clearCart(
    userId: number
  ): Promise<{ summary: CartSummary }> {
    return db.transaction(async (tx) => {
      const [existingCart] = await tx
        .select({ id: carts.id })
        .from(carts)
        .where(eq(carts.userId, userId))
        .limit(1);

      if (existingCart) {
        await tx.delete(cartsItem).where(eq(cartsItem.cartId, existingCart.id));
      }

      return {
        summary: {
          totalItems: 0,
          totalUniqueItems: 0,
          subtotal: 0,
        },
      };
    });
  }
}
