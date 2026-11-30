import {
  mysqlTable,
  serial,
  bigint,
  int,
  timestamp,
} from "drizzle-orm/mysql-core";
import { stockReservations } from "./stock-reservations";
import { products } from "./products";
import { productVariants } from "./product-variants";

export const stockReservationItems = mysqlTable("stock_reservation_items", {
  id: serial("id").primaryKey(),
  reservationId: bigint("reservation_id", { mode: "number", unsigned: true })
    .notNull()
    .references(() => stockReservations.id, { onDelete: "cascade" }),
  productId: bigint("product_id", { mode: "number", unsigned: true })
    .notNull()
    .references(() => products.id, { onDelete: "cascade" }),
  variantId: bigint("variant_id", { mode: "number", unsigned: true }).references(
    () => productVariants.id,
    { onDelete: "cascade" }
  ),
  quantity: int("quantity").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type StockReservationItem = typeof stockReservationItems.$inferSelect;
export type NewStockReservationItem = typeof stockReservationItems.$inferInsert;
