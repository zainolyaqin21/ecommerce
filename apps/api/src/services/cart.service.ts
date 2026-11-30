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

export class CartService {
  private static async getOrCreateCartId(userId: number): Promise<number> {
    const [existingCart] = await db
      .select({ id: carts.id })
      .from(carts)
      .where(eq(carts.userId, userId))
      .limit(1);

    if (existingCart) {
      return existingCart.id;
    }

    const [inserted] = await db.insert(carts).values({ userId });
    return inserted.insertId;
  }

  static async getCartById(cartId: number): Promise<CartResponse> {
    const rows = await db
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

    const [variant] = await db
      .select()
      .from(productVariants)
      .where(eq(productVariants.id, variantId))
      .limit(1);

    if (!variant) {
      throw new CartError("Product variant not found", 404);
    }

    const cartId = await this.getOrCreateCartId(userId);

    const [existingItem] = await db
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
      await db
        .update(cartsItem)
        .set({ quantity: newQuantity })
        .where(eq(cartsItem.id, existingItem.id));
    } else {
      await db.insert(cartsItem).values({
        cartId,
        variantId,
        quantity: newQuantity,
      });
    }

    return this.getCartById(cartId);
  }
}
