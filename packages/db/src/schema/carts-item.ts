import { mysqlTable, serial, bigint, int, timestamp, uniqueIndex } from "drizzle-orm/mysql-core";
import { carts } from "./carts";
import { productVariants } from "./product-variants";

export const cartsItem = mysqlTable(
  "carts_item",
  {
    id: serial("id").primaryKey(),
    cartId: bigint("cart_id", { mode: "number", unsigned: true })
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    variantId: bigint("variant_id", { mode: "number", unsigned: true })
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    quantity: int("quantity").default(1).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex("carts_item_cart_variant_unique").on(table.cartId, table.variantId),
  ]
);

export type CartItem = typeof cartsItem.$inferSelect;
export type NewCartItem = typeof cartsItem.$inferInsert;
