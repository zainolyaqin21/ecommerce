import {
  mysqlTable,
  serial,
  bigint,
  varchar,
  int,
  json,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/mysql-core";
import { users } from "./users";

export const idempotencyKeys = mysqlTable(
  "idempotency_keys",
  {
    id: serial("id").primaryKey(),
    key: varchar("key", { length: 128 }).notNull(),
    userId: bigint("user_id", { mode: "number", unsigned: true })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: varchar("endpoint", { length: 255 }).notNull(),
    requestHash: varchar("request_hash", { length: 128 }),
    responseStatus: int("response_status").notNull(),
    responseBody: json("response_body").$type<unknown>().notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("idempotency_key_user_idx").on(table.key, table.userId),
  ]
);

export type IdempotencyKey = typeof idempotencyKeys.$inferSelect;
export type NewIdempotencyKey = typeof idempotencyKeys.$inferInsert;
