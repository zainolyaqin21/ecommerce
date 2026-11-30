import {
  mysqlTable,
  serial,
  bigint,
  int,
  json,
  timestamp,
} from "drizzle-orm/mysql-core";
import { orders } from "./orders";
import { products } from "./products";
import { productVariants } from "./product-variants";

export interface OrderProductSnapshot {
  productName: string;
  variantName: string | null;
  sku: string | null;
  price: number;
  imageUrl: string | null;
}

export const orderItems = mysqlTable("order_items", {
  id: serial("id").primaryKey(),
  orderId: bigint("order_id", { mode: "number", unsigned: true })
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  productId: bigint("product_id", { mode: "number", unsigned: true })
    .notNull()
    .references(() => products.id, { onDelete: "restrict" }),
  variantId: bigint("variant_id", { mode: "number", unsigned: true }).references(
    () => productVariants.id,
    { onDelete: "set null" }
  ),
  quantity: int("quantity").notNull(),
  unitPrice: int("unit_price").notNull(),
  subtotal: int("subtotal").notNull(),
  productSnapshot: json("product_snapshot")
    .$type<OrderProductSnapshot>()
    .notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type OrderItem = typeof orderItems.$inferSelect;
export type NewOrderItem = typeof orderItems.$inferInsert;
