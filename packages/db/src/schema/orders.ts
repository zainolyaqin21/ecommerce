import {
  mysqlTable,
  serial,
  bigint,
  varchar,
  int,
  json,
  mysqlEnum,
  timestamp,
} from "drizzle-orm/mysql-core";
import { users } from "./users";

export interface ShippingAddressSnapshot {
  label: string;
  recipientName: string;
  phone: string;
  province: string;
  city: string;
  district: string;
  postalCode: string;
  fullAddress: string;
}

export interface ShippingRateSnapshot {
  courier: string;
  service: string;
  cost: number;
  estimatedDays: string;
}

export const orderStatusEnum = mysqlEnum("status", [
  "PENDING",
  "PAID",
  "PROCESSING",
  "SHIPPED",
  "COMPLETED",
  "CANCELLED",
  "EXPIRED",
]);

export const orders = mysqlTable("orders", {
  id: serial("id").primaryKey(),
  userId: bigint("user_id", { mode: "number", unsigned: true })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  orderNumber: varchar("order_number", { length: 50 }).notNull().unique(),
  status: orderStatusEnum.default("PENDING").notNull(),
  subtotal: int("subtotal").notNull(),
  shippingCost: int("shipping_cost").notNull(),
  totalAmount: int("total_amount").notNull(),
  shippingAddressSnapshot: json("shipping_address_snapshot")
    .$type<ShippingAddressSnapshot>()
    .notNull(),
  shippingRateSnapshot: json("shipping_rate_snapshot")
    .$type<ShippingRateSnapshot>()
    .notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
});

export type Order = typeof orders.$inferSelect;
export type NewOrder = typeof orders.$inferInsert;
