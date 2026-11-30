import { api, API_BASE_URL, getAuthToken } from "$lib/api";

export interface CartItem {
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

const EMPTY_SUMMARY: CartSummary = {
  totalItems: 0,
  totalUniqueItems: 0,
  subtotal: 0,
};

function extractErrorMessage(error: unknown, fallback: string): string {
  if (
    error &&
    typeof error === "object" &&
    "value" in error &&
    error.value &&
    typeof error.value === "object" &&
    "error" in error.value
  ) {
    return String((error.value as { error: unknown }).error);
  }
  return fallback;
}

class CartState {
  id = $state<number | null>(null);
  items = $state<CartItem[]>([]);
  summary = $state<CartSummary>({ ...EMPTY_SUMMARY });
  loading = $state<boolean>(false);
  clearing = $state<boolean>(false);
  pendingItems = $state<Record<number, boolean>>({});
  error = $state<string | null>(null);

  clearError() {
    this.error = null;
  }

  reset() {
    this.id = null;
    this.items = [];
    this.summary = { ...EMPTY_SUMMARY };
    this.loading = false;
    this.clearing = false;
    this.pendingItems = {};
    this.error = null;
  }

  isItemPending(itemId: number): boolean {
    return Boolean(this.pendingItems[itemId]);
  }

  private setItemPending(itemId: number, value: boolean) {
    if (value) {
      this.pendingItems = { ...this.pendingItems, [itemId]: true };
    } else {
      const next = { ...this.pendingItems };
      delete next[itemId];
      this.pendingItems = next;
    }
  }

  async fetchCart() {
    this.loading = true;
    this.error = null;
    try {
      const { data, error } = await api.api.cart.get();
      if (error) {
        if ((error as { status?: number }).status === 401) {
          this.reset();
          return;
        }
        this.error = extractErrorMessage(error, "Gagal memuat keranjang belanja");
        return;
      }
      if (data?.success && "data" in data && data.data) {
        this.id = data.data.id;
        this.items = data.data.items;
        this.summary = data.data.summary;
      }
    } catch {
      this.error = "Gagal terhubung ke server saat memuat keranjang";
    } finally {
      this.loading = false;
    }
  }

  async addItem(variantId: number, quantity = 1): Promise<{ success: boolean; error?: string }> {
    this.error = null;
    try {
      const { data, error } = await api.api.cart.item.post({ variantId, quantity });
      if (error) {
        const msg = extractErrorMessage(error, "Gagal menambahkan item ke keranjang");
        this.error = msg;
        return { success: false, error: msg };
      }
      if (data?.success && "data" in data && data.data) {
        this.id = data.data.id;
        this.items = data.data.items;
        this.summary = data.data.summary;
        return { success: true };
      }
      return { success: false, error: "Gagal menambahkan item ke keranjang" };
    } catch {
      const msg = "Gagal terhubung ke server";
      this.error = msg;
      return { success: false, error: msg };
    }
  }

  private getAuthHeaders(): Record<string, string> {
    const token = getAuthToken();
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    return headers;
  }

  async updateItem(itemId: number, quantity: number): Promise<boolean> {
    if (this.isItemPending(itemId)) return false;
    this.setItemPending(itemId, true);
    this.error = null;
    try {
      const res = await fetch(`${API_BASE_URL}/api/cart/item/${itemId}`, {
        method: "PATCH",
        headers: this.getAuthHeaders(),
        credentials: "include",
        body: JSON.stringify({ quantity }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        this.error = json?.error || "Gagal memperbarui jumlah item";
        return false;
      }
      if (json.data) {
        this.id = json.data.id;
        this.items = json.data.items;
        this.summary = json.data.summary;
        return true;
      }
      return false;
    } catch {
      this.error = "Gagal terhubung ke server";
      return false;
    } finally {
      this.setItemPending(itemId, false);
    }
  }

  async removeItem(itemId: number): Promise<boolean> {
    if (this.isItemPending(itemId)) return false;
    this.setItemPending(itemId, true);
    this.error = null;
    try {
      const res = await fetch(`${API_BASE_URL}/api/cart/item/${itemId}`, {
        method: "DELETE",
        headers: this.getAuthHeaders(),
        credentials: "include",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        this.error = json?.error || "Gagal menghapus item dari keranjang";
        return false;
      }
      if (json.data) {
        this.items = this.items.filter((item) => item.id !== itemId);
        this.summary = json.data.summary;
        return true;
      }
      return false;
    } catch {
      this.error = "Gagal terhubung ke server";
      return false;
    } finally {
      this.setItemPending(itemId, false);
    }
  }

  async clearCart(): Promise<boolean> {
    if (this.clearing) return false;
    this.clearing = true;
    this.error = null;
    try {
      const { data, error } = await api.api.cart.delete();
      if (error) {
        this.error = extractErrorMessage(error, "Gagal mengosongkan keranjang");
        return false;
      }
      if (data?.success && "data" in data && data.data) {
        this.items = [];
        this.summary = data.data.summary;
        return true;
      }
      return false;
    } catch {
      this.error = "Gagal terhubung ke server";
      return false;
    } finally {
      this.clearing = false;
    }
  }
}

export const cartState = new CartState();
