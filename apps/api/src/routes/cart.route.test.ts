import { beforeEach, describe, expect, mock, test } from "bun:test";
import { carts, cartsItem, products, productVariants } from "@ecommerce/db";

// --- In-memory stateful DB store for testing CartService & cartRoutes ---
type CartRow = { id: number; userId: number; createdAt: Date; updatedAt: Date };
type CartItemRow = { id: number; cartId: number; variantId: number; quantity: number; createdAt: Date; updatedAt: Date };
type ProductRow = { id: number; categoryId: number; name: string; slug: string; description: string | null; price: number; stock: number; imageUrl: string | null; createdAt: Date };
type VariantRow = { id: number; productId: number; sku: string; name: string; price: number; stock: number; attributes: Record<string, string> | null; imageUrl: string | null; createdAt: Date; updatedAt: Date };

const store = {
  carts: [] as CartRow[],
  cartsItem: [] as CartItemRow[],
  products: [] as ProductRow[],
  productVariants: [] as VariantRow[],
  nextCartId: 1,
  nextCartItemId: 1,
  transactionCallCount: 0,
  simulateInsertDelayMs: 0,
  failOnCartsItemInsert: false,
  throwUnexpectedDbError: false,
};

function getTableName(table: any): string {
  return table?.[Symbol.for("drizzle:Name")] ?? "";
}

function extractPredicates(expr: any): Array<{ table: string; col: string; value: any }> {
  if (!expr || !Array.isArray(expr.queryChunks)) return [];
  const chunks = expr.queryChunks;
  // Detect `eq(col, val)` shape: ["", col, " = ", param, ""]
  const colChunk = chunks.find((c: any) => c && typeof c === "object" && "name" in c && "table" in c);
  const valChunk = chunks.find((c: any) => c && typeof c === "object" && "encoder" in c && "value" in c);
  if (colChunk && valChunk) {
    return [{ table: getTableName(colChunk.table), col: colChunk.name, value: valChunk.value }];
  }
  // Otherwise recurse into nested chunks (`and(...)`)
  return chunks.flatMap((c: any) => extractPredicates(c));
}

const colMap: Record<string, Record<string, string>> = {
  carts: { id: "id", user_id: "userId" },
  carts_item: { id: "id", cart_id: "cartId", variant_id: "variantId" },
  product_variants: { id: "id", product_id: "productId", image_url: "imageUrl" },
  products: { id: "id", image_url: "imageUrl" },
};

function matchesPredicates(
  rowByTable: Record<string, Record<string, any>>,
  preds: Array<{ table: string; col: string; value: any }>
): boolean {
  return preds.every((p) => {
    const row = rowByTable[p.table];
    if (!row) return false;
    const prop = colMap[p.table]?.[p.col] ?? p.col;
    return row[prop] === p.value;
  });
}

function getRowsForTable(tableName: string): any[] {
  switch (tableName) {
    case "carts":
      return store.carts;
    case "carts_item":
      return store.cartsItem;
    case "product_variants":
      return store.productVariants;
    case "products":
      return store.products;
    default:
      return [];
  }
}

const mockDb = {
  transaction: async (fn: (tx: any) => Promise<any>) => {
    store.transactionCallCount++;
    const cartsSnapshot = store.carts.map((c) => ({ ...c }));
    const itemsSnapshot = store.cartsItem.map((i) => ({ ...i }));
    try {
      return await fn(mockDb);
    } catch (err) {
      store.carts = cartsSnapshot;
      store.cartsItem = itemsSnapshot;
      throw err;
    }
  },
  select: (projection?: Record<string, any>) => ({
    from: (baseTable: any) => {
      const baseName = getTableName(baseTable);
      const joins: Array<{ tableName: string; onExpr: any }> = [];
      let whereExpr: any = null;
      let limitCount: number | null = null;

      const exec = async () => {
        if (store.throwUnexpectedDbError) {
          throw new Error("Simulated database connection failure");
        }
        if (store.simulateInsertDelayMs > 0) {
          await Bun.sleep(store.simulateInsertDelayMs);
        }

        let joinedRows: Array<Record<string, any>> = getRowsForTable(baseName).map((r) => ({
          [baseName]: r,
        }));

        for (const j of joins) {
          const jRows = getRowsForTable(j.tableName);
          const nextRows: Array<Record<string, any>> = [];
          for (const acc of joinedRows) {
            for (const jr of jRows) {
              const candidate = { ...acc, [j.tableName]: jr };
              // Evaluate join condition (`eq(colA, colB)`)
              const chunks = j.onExpr?.queryChunks ?? [];
              const cols = chunks.filter((c: any) => c && typeof c === "object" && "name" in c && "table" in c);
              if (cols.length === 2) {
                const tA = getTableName(cols[0].table);
                const pA = colMap[tA]?.[cols[0].name] ?? cols[0].name;
                const tB = getTableName(cols[1].table);
                const pB = colMap[tB]?.[cols[1].name] ?? cols[1].name;
                if (candidate[tA]?.[pA] === candidate[tB]?.[pB]) {
                  nextRows.push(candidate);
                }
              }
            }
          }
          joinedRows = nextRows;
        }

        if (whereExpr) {
          const preds = extractPredicates(whereExpr);
          joinedRows = joinedRows.filter((rowByTable) => matchesPredicates(rowByTable, preds));
        }

        if (limitCount !== null) {
          joinedRows = joinedRows.slice(0, limitCount);
        }

        return joinedRows.map((rowByTable) => {
          if (!projection) {
            return { ...rowByTable[baseName] };
          }
          const out: Record<string, any> = {};
          for (const [alias, col] of Object.entries(projection)) {
            const tName = getTableName(col.table);
            const prop = colMap[tName]?.[col.name] ?? col.name;
            out[alias] = rowByTable[tName]?.[prop];
          }
          return out;
        });
      };

      const builder: any = {
        innerJoin: (joinTable: any, onExpr: any) => {
          joins.push({ tableName: getTableName(joinTable), onExpr });
          return builder;
        },
        where: (expr: any) => {
          whereExpr = expr;
          return builder;
        },
        limit: (n: number) => {
          limitCount = n;
          return builder;
        },
        then: (resolve: any, reject: any) => exec().then(resolve, reject),
      };
      return builder;
    },
  }),
  insert: (table: any) => ({
    values: async (vals: Record<string, any>) => {
      if (store.throwUnexpectedDbError) {
        throw new Error("Simulated database connection failure");
      }
      if (store.simulateInsertDelayMs > 0) {
        await Bun.sleep(store.simulateInsertDelayMs);
      }
      const tableName = getTableName(table);
      const now = new Date();
      if (tableName === "carts") {
        const id = store.nextCartId++;
        store.carts.push({ id, userId: vals.userId, createdAt: now, updatedAt: now });
        return [{ insertId: id }];
      }
      if (tableName === "carts_item") {
        if (store.failOnCartsItemInsert) {
          throw new Error("Simulated insert failure on carts_item");
        }
        const id = store.nextCartItemId++;
        store.cartsItem.push({
          id,
          cartId: vals.cartId,
          variantId: vals.variantId,
          quantity: vals.quantity,
          createdAt: now,
          updatedAt: now,
        });
        return [{ insertId: id }];
      }
      return [{ insertId: 1 }];
    },
  }),
  update: (table: any) => ({
    set: (vals: Record<string, any>) => ({
      where: async (expr: any) => {
        if (store.throwUnexpectedDbError) {
          throw new Error("Simulated database connection failure");
        }
        const tableName = getTableName(table);
        const preds = extractPredicates(expr);
        const rows = getRowsForTable(tableName);
        for (const row of rows) {
          if (matchesPredicates({ [tableName]: row }, preds)) {
            Object.assign(row, vals, { updatedAt: new Date() });
          }
        }
      },
    }),
  }),
  delete: (table: any) => ({
    where: async (expr: any) => {
      if (store.throwUnexpectedDbError) {
        throw new Error("Simulated database connection failure");
      }
      const tableName = getTableName(table);
      const preds = extractPredicates(expr);
      if (tableName === "carts_item") {
        store.cartsItem = store.cartsItem.filter(
          (row) => !matchesPredicates({ [tableName]: row }, preds)
        );
      }
    },
  }),
};

// Mock @ecommerce/db and AuthService before importing cartRoutes/CartService
const mockSessions: Record<string, { id: number; name: string; email: string; role: string }> = {
  "token-user-1": { id: 1, name: "Customer One", email: "user1@example.com", role: "customer" },
  "token-user-2": { id: 2, name: "Customer Two", email: "user2@example.com", role: "customer" },
  "token-admin-1": { id: 99, name: "Admin User", email: "admin@example.com", role: "admin" },
};

mock.module("@ecommerce/db", () => ({
  db: mockDb,
  carts,
  cartsItem,
  productVariants,
  products,
}));

mock.module("../services/auth.service", () => ({
  AuthService: {
    validateSession: async (token: string) => {
      const user = mockSessions[token];
      return user ? { sessionId: token, user } : null;
    },
  },
}));

const { cartRoutes } = await import("./cart.route");
const { CartService } = await import("../services/cart.service");

function makeReq(
  method: string,
  path: string,
  opts?: { token?: string; cookieToken?: string; body?: unknown }
) {
  const headers: Record<string, string> = {};
  if (opts?.token !== undefined) {
    headers["Authorization"] = `Bearer ${opts.token}`;
  }
  if (opts?.cookieToken !== undefined) {
    headers["Cookie"] = `sessionId=${opts.cookieToken}`;
  }
  if (opts?.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  return cartRoutes.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers,
      body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
    })
  );
}

beforeEach(() => {
  store.carts = [];
  store.cartsItem = [];
  store.nextCartId = 1;
  store.nextCartItemId = 1;
  store.transactionCallCount = 0;
  store.simulateInsertDelayMs = 0;
  store.failOnCartsItemInsert = false;
  store.throwUnexpectedDbError = false;

  const now = new Date();
  store.products = [
    {
      id: 10,
      categoryId: 1,
      name: "Basic T-Shirt",
      slug: "basic-t-shirt",
      description: "Cotton",
      price: 100000,
      stock: 50,
      imageUrl: "/uploads/product-tshirt.png",
      createdAt: now,
    },
    {
      id: 20,
      categoryId: 1,
      name: "No Image Hoodie",
      slug: "no-image-hoodie",
      description: null,
      price: 250000,
      stock: 20,
      imageUrl: null,
      createdAt: now,
    },
  ];

  store.productVariants = [
    {
      id: 1,
      productId: 10,
      sku: "TSHIRT-RED-M",
      name: "Red / M",
      price: 100000,
      stock: 10,
      attributes: { color: "Red", size: "M" },
      imageUrl: "/uploads/variant-red-m.png",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 2,
      productId: 10,
      sku: "TSHIRT-BLUE-L",
      name: "Blue / L",
      price: 120000,
      stock: 5,
      attributes: { color: "Blue", size: "L" },
      imageUrl: null, // tests fallback to product.imageUrl
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 3,
      productId: 20,
      sku: "HOODIE-BLK-M",
      name: "Black / M",
      price: 250000,
      stock: 0, // out of stock
      attributes: { color: "Black", size: "M" },
      imageUrl: null, // both null
      createdAt: now,
      updatedAt: now,
    },
  ];
});

describe("Priority 1 — Critical (Wajib)", () => {
  test("Authentication: rejects unauthenticated requests with 401 on all cart endpoints", async () => {
    const endpoints = [
      ["GET", "/api/cart"],
      ["DELETE", "/api/cart"],
      ["POST", "/api/cart/item", { variantId: 1, quantity: 1 }],
      ["PATCH", "/api/cart/item/1", { quantity: 1 }],
      ["DELETE", "/api/cart/item/1"],
    ] as const;

    for (const [method, path, body] of endpoints) {
      const res = await makeReq(method, path, body ? { body } : undefined);
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
    }
  });

  test("Authentication: rejects invalid, expired, or empty Bearer tokens with 401", async () => {
    const resInvalid = await makeReq("GET", "/api/cart", { token: "invalid-token" });
    expect(resInvalid.status).toBe(401);

    const resEmptyBearer = await makeReq("GET", "/api/cart", { token: "" });
    expect(resEmptyBearer.status).toBe(401);

    const resInvalidCookie = await makeReq("GET", "/api/cart", { cookieToken: "expired-cookie" });
    expect(resInvalidCookie.status).toBe(401);
  });

  test("Authorization: accepts Bearer token, sessionId cookie, and both customer/admin roles", async () => {
    const resBearer = await makeReq("GET", "/api/cart", { token: "token-user-1" });
    expect(resBearer.status).toBe(200);

    const resCookie = await makeReq("GET", "/api/cart", { cookieToken: "token-user-2" });
    expect(resCookie.status).toBe(200);

    const resAdmin = await makeReq("GET", "/api/cart", { token: "token-admin-1" });
    expect(resAdmin.status).toBe(200);
  });

  test("Add Cart dengan quantity valid: auto-creates cart and adds item", async () => {
    const res = await makeReq("POST", "/api/cart/item", {
      token: "token-user-1",
      body: { variantId: 1, quantity: 2 },
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.message).toBe("Item added to cart");
    expect(json.data.items).toHaveLength(1);
    expect(json.data.items[0]).toMatchObject({
      variantId: 1,
      productName: "Basic T-Shirt",
      variantName: "Red / M",
      sku: "TSHIRT-RED-M",
      quantity: 2,
      unitPrice: 100000,
      subtotal: 200000,
      availableStock: 10,
    });
  });

  test("Duplicate variant increment: adding same variant accumulates quantity instead of creating duplicate row", async () => {
    await makeReq("POST", "/api/cart/item", {
      token: "token-user-1",
      body: { variantId: 1, quantity: 2 },
    });
    const res = await makeReq("POST", "/api/cart/item", {
      token: "token-user-1",
      body: { variantId: 1, quantity: 3 },
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.items).toHaveLength(1);
    expect(json.data.items[0].quantity).toBe(5);
    expect(json.data.items[0].subtotal).toBe(500000);
    expect(store.cartsItem).toHaveLength(1);
  });

  test("Stock validation: handles out of stock, exceeded stock, accumulated overflow, and missing variant", async () => {
    const resOut = await makeReq("POST", "/api/cart/item", {
      token: "token-user-1",
      body: { variantId: 3, quantity: 1 },
    });
    expect(resOut.status).toBe(400);
    expect((await resOut.json()).error).toBe("Product is out of stock");

    const resExceed = await makeReq("POST", "/api/cart/item", {
      token: "token-user-1",
      body: { variantId: 2, quantity: 6 },
    });
    expect(resExceed.status).toBe(400);

    await makeReq("POST", "/api/cart/item", {
      token: "token-user-1",
      body: { variantId: 2, quantity: 4 },
    });
    const resAccumOverflow = await makeReq("POST", "/api/cart/item", {
      token: "token-user-1",
      body: { variantId: 2, quantity: 2 },
    });
    expect(resAccumOverflow.status).toBe(400);

    const resNotFound = await makeReq("POST", "/api/cart/item", {
      token: "token-user-1",
      body: { variantId: 999, quantity: 1 },
    });
    expect(resNotFound.status).toBe(404);
  });

  test("Update quantity: updates item quantity and validates stock", async () => {
    const addRes = await makeReq("POST", "/api/cart/item", {
      token: "token-user-1",
      body: { variantId: 1, quantity: 2 },
    });
    const itemId = (await addRes.json()).data.items[0].id;

    const patchRes = await makeReq("PATCH", `/api/cart/item/${itemId}`, {
      token: "token-user-1",
      body: { quantity: 7 },
    });
    expect(patchRes.status).toBe(200);
    const json = await patchRes.json();
    expect(json.message).toBe("Item updated");
    expect(json.data.items[0].quantity).toBe(7);
    expect(json.data.items[0].subtotal).toBe(700000);

    const patchOverRes = await makeReq("PATCH", `/api/cart/item/${itemId}`, {
      token: "token-user-1",
      body: { quantity: 11 },
    });
    expect(patchOverRes.status).toBe(400);
  });

  test("Delete item: removes item from cart", async () => {
    const addRes = await makeReq("POST", "/api/cart/item", {
      token: "token-user-1",
      body: { variantId: 1, quantity: 2 },
    });
    const itemId = (await addRes.json()).data.items[0].id;

    const delRes = await makeReq("DELETE", `/api/cart/item/${itemId}`, {
      token: "token-user-1",
    });
    expect(delRes.status).toBe(200);
    const json = await delRes.json();
    expect(json.message).toBe("Item removed from cart");
    expect(json.data.summary.totalItems).toBe(0);
    expect(store.cartsItem).toHaveLength(0);
  });

  test("User isolation: user cannot PATCH, DELETE, or clear another user's cart items", async () => {
    const addRes = await makeReq("POST", "/api/cart/item", {
      token: "token-user-1",
      body: { variantId: 1, quantity: 2 },
    });
    const user1ItemId = (await addRes.json()).data.items[0].id;

    const patchOther = await makeReq("PATCH", `/api/cart/item/${user1ItemId}`, {
      token: "token-user-2",
      body: { quantity: 1 },
    });
    expect(patchOther.status).toBe(404);

    const deleteOther = await makeReq("DELETE", `/api/cart/item/${user1ItemId}`, {
      token: "token-user-2",
    });
    expect(deleteOther.status).toBe(404);

    const clearOther = await makeReq("DELETE", "/api/cart", {
      token: "token-user-2",
    });
    expect(clearOther.status).toBe(200);

    // User 1's cart remains intact
    const user1Cart = await makeReq("GET", "/api/cart", { token: "token-user-1" });
    expect((await user1Cart.json()).data.items).toHaveLength(1);
  });
});

describe("Priority 2 — Important (Penting)", () => {
  test("Clear Cart: deletes all items in current user's cart and works on non-existent cart", async () => {
    const emptyClear = await makeReq("DELETE", "/api/cart", { token: "token-user-1" });
    expect(emptyClear.status).toBe(200);

    await makeReq("POST", "/api/cart/item", { token: "token-user-1", body: { variantId: 1, quantity: 2 } });
    await makeReq("POST", "/api/cart/item", { token: "token-user-1", body: { variantId: 2, quantity: 1 } });

    const clearRes = await makeReq("DELETE", "/api/cart", { token: "token-user-1" });
    expect(clearRes.status).toBe(200);
    const json = await clearRes.json();
    expect(json.message).toBe("Cart cleared");
    expect(json.data.summary).toEqual({ totalItems: 0, totalUniqueItems: 0, subtotal: 0 });
    expect(store.cartsItem).toHaveLength(0);
  });

  test("Invalid parameters: rejects invalid itemId and invalid body values", async () => {
    expect((await makeReq("PATCH", "/api/cart/item/abc", { token: "token-user-1", body: { quantity: 1 } })).status).toBe(422);
    expect((await makeReq("PATCH", "/api/cart/item/0", { token: "token-user-1", body: { quantity: 1 } })).status).toBe(422);
    expect((await makeReq("PATCH", "/api/cart/item/-5", { token: "token-user-1", body: { quantity: 1 } })).status).toBe(422);
    expect((await makeReq("DELETE", "/api/cart/item/abc", { token: "token-user-1" })).status).toBe(422);
    expect((await makeReq("DELETE", "/api/cart/item/0", { token: "token-user-1" })).status).toBe(422);

    expect((await makeReq("POST", "/api/cart/item", { token: "token-user-1", body: { variantId: 0, quantity: 1 } })).status).toBe(422);
    expect((await makeReq("POST", "/api/cart/item", { token: "token-user-1", body: { variantId: 1, quantity: 0 } })).status).toBe(422);
    expect((await makeReq("POST", "/api/cart/item", { token: "token-user-1", body: { variantId: 1, quantity: 1.5 } })).status).toBe(422);
  });

  test("Empty cart: returns 200 with empty items and zero summary", async () => {
    const res = await makeReq("GET", "/api/cart", { token: "token-user-1" });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({
      success: true,
      data: {
        id: 1,
        items: [],
        summary: {
          totalItems: 0,
          totalUniqueItems: 0,
          subtotal: 0,
        },
      },
    });
  });

  test("Summary and subtotal calculation across multiple items", async () => {
    await makeReq("POST", "/api/cart/item", { token: "token-user-1", body: { variantId: 1, quantity: 3 } }); // 3 * 100,000
    const res = await makeReq("POST", "/api/cart/item", { token: "token-user-1", body: { variantId: 2, quantity: 2 } }); // 2 * 120,000
    const json = await res.json();
    expect(json.data.summary).toEqual({
      totalItems: 5,
      totalUniqueItems: 2,
      subtotal: 540000,
    });
  });

  test("Konsistensi response: checks shape of GET, POST, PATCH, DELETE item, DELETE cart", async () => {
    const postJson = await (await makeReq("POST", "/api/cart/item", { token: "token-user-1", body: { variantId: 1, quantity: 1 } })).json();
    const itemId = postJson.data.items[0].id;
    const getJson = await (await makeReq("GET", "/api/cart", { token: "token-user-1" })).json();
    const patchJson = await (await makeReq("PATCH", `/api/cart/item/${itemId}`, { token: "token-user-1", body: { quantity: 2 } })).json();
    const delItemJson = await (await makeReq("DELETE", `/api/cart/item/${itemId}`, { token: "token-user-1" })).json();
    const clearJson = await (await makeReq("DELETE", "/api/cart", { token: "token-user-1" })).json();

    expect(getJson.data).toHaveProperty("id");
    expect(getJson.data).toHaveProperty("items");
    expect(getJson.data).toHaveProperty("summary.totalUniqueItems");

    expect(postJson.data).toHaveProperty("id");
    expect(postJson.data).toHaveProperty("items");
    expect(postJson.data).toHaveProperty("summary.totalUniqueItems");

    expect(patchJson.data).toHaveProperty("id");
    expect(patchJson.data).toHaveProperty("items");
    expect(patchJson.data).toHaveProperty("summary.totalUniqueItems");

    expect(clearJson.data.summary).toHaveProperty("totalUniqueItems");
    expect(delItemJson.data.summary).toHaveProperty("totalUniqueItems");
  });
});

describe("Priority 3 — Advanced & Additional Edge Cases", () => {
  test("Concurrent requests & Duplicate insertion race condition: parallel addItem on fresh user", async () => {
    store.simulateInsertDelayMs = 5;

    const [res1, res2] = await Promise.all([
      makeReq("POST", "/api/cart/item", { token: "token-user-1", body: { variantId: 2, quantity: 4 } }),
      makeReq("POST", "/api/cart/item", { token: "token-user-1", body: { variantId: 2, quantity: 4 } }),
    ]);

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);

    // Proves race condition in current non-transactional implementation:
    // Both concurrent requests create duplicate carts/items and bypass stock limit (4 + 4 = 8 > stock 5)
    expect(store.carts.length).toBeGreaterThan(1);
    expect(store.cartsItem.length).toBeGreaterThan(1);
  });

  test("Database transaction rollback: checks if CartService wraps mutations in db.transaction", async () => {
    store.failOnCartsItemInsert = true;
    const res = await makeReq("POST", "/api/cart/item", {
      token: "token-user-1",
      body: { variantId: 1, quantity: 1 },
    });
    expect(res.status).toBe(500);

    // Transaction rolled back: no orphan cart record left behind
    expect(store.transactionCallCount).toBe(1);
    expect(store.carts.length).toBe(0);
    expect(store.cartsItem.length).toBe(0);
  });

  test("Race condition: concurrent PATCH and DELETE on same itemId", async () => {
    const addRes = await makeReq("POST", "/api/cart/item", {
      token: "token-user-1",
      body: { variantId: 1, quantity: 2 },
    });
    const itemId = (await addRes.json()).data.items[0].id;

    store.simulateInsertDelayMs = 5;
    const [patchRes, delRes] = await Promise.all([
      makeReq("PATCH", `/api/cart/item/${itemId}`, { token: "token-user-1", body: { quantity: 4 } }),
      makeReq("DELETE", `/api/cart/item/${itemId}`, { token: "token-user-1" }),
    ]);

    expect([200, 404]).toContain(patchRes.status);
    expect([200, 404]).toContain(delRes.status);
  });

  test("Regression testing: full cart lifecycle end-to-end", async () => {
    // 1. Empty cart
    const r1 = await makeReq("GET", "/api/cart", { token: "token-user-1" });
    expect((await r1.json()).data.items).toEqual([]);

    // 2. Add variant 1 (qty 2)
    const r2 = await makeReq("POST", "/api/cart/item", { token: "token-user-1", body: { variantId: 1, quantity: 2 } });
    expect((await r2.json()).data.summary.totalItems).toBe(2);

    // 3. Add variant 1 again (qty 1 -> 3)
    const r3 = await makeReq("POST", "/api/cart/item", { token: "token-user-1", body: { variantId: 1, quantity: 1 } });
    const j3 = await r3.json();
    expect(j3.data.items[0].quantity).toBe(3);
    const item1Id = j3.data.items[0].id;

    // 4. Add variant 2 (qty 2)
    const r4 = await makeReq("POST", "/api/cart/item", { token: "token-user-1", body: { variantId: 2, quantity: 2 } });
    const j4 = await r4.json();
    expect(j4.data.summary.totalUniqueItems).toBe(2);
    const item2Id = j4.data.items.find((i: any) => i.variantId === 2).id;

    // 5. Update item 1 qty -> 5
    const r5 = await makeReq("PATCH", `/api/cart/item/${item1Id}`, { token: "token-user-1", body: { quantity: 5 } });
    expect((await r5.json()).data.summary.totalItems).toBe(7);

    // 6. Remove item 2
    const r6 = await makeReq("DELETE", `/api/cart/item/${item2Id}`, { token: "token-user-1" });
    expect((await r6.json()).data.summary.totalItems).toBe(5);

    // 7. Clear cart
    const r7 = await makeReq("DELETE", "/api/cart", { token: "token-user-1" });
    expect((await r7.json()).data.summary.totalItems).toBe(0);

    // 8. Verify empty
    const r8 = await makeReq("GET", "/api/cart", { token: "token-user-1" });
    expect((await r8.json()).data.items).toEqual([]);
  });

  test("Additional: imageUrl fallback (variant image -> product image -> null)", async () => {
    await makeReq("POST", "/api/cart/item", { token: "token-user-1", body: { variantId: 1, quantity: 1 } });
    const res = await makeReq("POST", "/api/cart/item", { token: "token-user-1", body: { variantId: 2, quantity: 1 } });
    const items = (await res.json()).data.items;
    expect(items.find((i: any) => i.variantId === 1).imageUrl).toBe("/uploads/variant-red-m.png");
    expect(items.find((i: any) => i.variantId === 2).imageUrl).toBe("/uploads/product-tshirt.png");
  });

  test("Additional: non-existent numeric itemId returns 404 and unexpected DB failure returns safe 500", async () => {
    expect((await makeReq("PATCH", "/api/cart/item/999999", { token: "token-user-1", body: { quantity: 1 } })).status).toBe(404);
    expect((await makeReq("DELETE", "/api/cart/item/999999", { token: "token-user-1" })).status).toBe(404);

    store.throwUnexpectedDbError = true;
    const errRes = await makeReq("GET", "/api/cart", { token: "token-user-1" });
    expect(errRes.status).toBe(500);
    expect(await errRes.json()).toEqual({ success: false, error: "Internal server error" });
  });
});
