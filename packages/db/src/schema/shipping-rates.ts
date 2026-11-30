import {
  mysqlTable,
  serial,
  varchar,
  int,
  boolean,
  timestamp,
} from "drizzle-orm/mysql-core";

export const shippingRates = mysqlTable("shipping_rates", {
  id: serial("id").primaryKey(),
  province: varchar("province", { length: 100 }).notNull(),
  city: varchar("city", { length: 100 }).notNull(),
  district: varchar("district", { length: 100 }).notNull(),
  courier: varchar("courier", { length: 100 }).notNull(),
  service: varchar("service", { length: 100 }).notNull(),
  cost: int("cost").notNull(),
  estimatedDays: varchar("estimated_days", { length: 50 }).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
});

export type ShippingRate = typeof shippingRates.$inferSelect;
export type NewShippingRate = typeof shippingRates.$inferInsert;
