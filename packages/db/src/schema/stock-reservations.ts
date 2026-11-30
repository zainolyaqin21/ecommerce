import {
  mysqlTable,
  serial,
  bigint,
  mysqlEnum,
  timestamp,
} from "drizzle-orm/mysql-core";
import { users } from "./users";
import { orders } from "./orders";

export const reservationStatusEnum = mysqlEnum("status", [
  "ACTIVE",
  "CONFIRMED",
  "RELEASED",
  "EXPIRED",
]);

export const stockReservations = mysqlTable("stock_reservations", {
  id: serial("id").primaryKey(),
  userId: bigint("user_id", { mode: "number", unsigned: true })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  orderId: bigint("order_id", { mode: "number", unsigned: true }).references(
    () => orders.id,
    { onDelete: "set null" }
  ),
  status: reservationStatusEnum.default("ACTIVE").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
});

export type StockReservation = typeof stockReservations.$inferSelect;
export type NewStockReservation = typeof stockReservations.$inferInsert;
