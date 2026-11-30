<script lang="ts">
  import { onMount } from "svelte";
  import { authState } from "$lib/state/auth.svelte";
  import { cartState } from "$lib/state/cart.svelte";
  import { getImageUrl } from "$lib/api";

  let confirmClear = $state(false);

  onMount(() => {
    if (authState.isAuthenticated) {
      cartState.fetchCart();
    }
  });

  function formatRupiah(amount: number): string {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      minimumFractionDigits: 0,
    }).format(amount);
  }

  async function handleClearCart() {
    const ok = await cartState.clearCart();
    if (ok) {
      confirmClear = false;
    }
  }
</script>

<svelte:head>
  <title>Keranjang Belanja | E-Commerce</title>
</svelte:head>

<div class="cart-page">
  <header class="page-header">
    <div>
      <h1>Keranjang Belanja</h1>
      <p class="page-subtitle">Periksa kembali item dan jumlah sebelum melanjutkan ke checkout.</p>
    </div>
  </header>

  {#if cartState.error}
    <div class="error-banner" role="alert">
      <span>{cartState.error}</span>
      <button
        type="button"
        class="dismiss-btn"
        onclick={() => cartState.clearError()}
        aria-label="Tutup pesan error"
      >
        Tutup
      </button>
    </div>
  {/if}

  {#if authState.loading || (authState.isAuthenticated && cartState.loading && cartState.items.length === 0)}
    <div class="cart-grid">
      <div class="cart-items-col">
        {#each [1, 2] as _}
          <div class="skeleton-card">
            <div class="skeleton-thumb"></div>
            <div class="skeleton-lines">
              <div class="skeleton-line wide"></div>
              <div class="skeleton-line medium"></div>
              <div class="skeleton-line short"></div>
            </div>
          </div>
        {/each}
      </div>
      <div class="cart-summary-col">
        <div class="skeleton-summary"></div>
      </div>
    </div>
  {:else if !authState.isAuthenticated}
    <section class="state-card">
      <h2>Masuk untuk melihat keranjang Anda</h2>
      <p>Silakan login terlebih dahulu untuk mengelola item di keranjang belanja.</p>
      <a href="/login" class="btn-primary">Masuk ke Akun</a>
    </section>
  {:else if cartState.items.length === 0}
    <section class="state-card">
      <h2>Keranjang Anda masih kosong</h2>
      <p>Belum ada produk yang ditambahkan. Jelajahi katalog untuk menemukan produk yang Anda cari.</p>
      <a href="/products" class="btn-primary">Lihat Katalog Produk</a>
    </section>
  {:else}
    <div class="cart-grid">
      <section class="cart-items-col" aria-label="Daftar item keranjang">
        {#each cartState.items as item (item.id)}
          {@const pending = cartState.isItemPending(item.id)}
          <article class="item-card" class:is-pending={pending}>
            <img
              src={getImageUrl(item.imageUrl)}
              alt={`${item.productName} - ${item.variantName}`}
              class="item-thumb"
            />

            <div class="item-body">
              <div class="item-top">
                <div>
                  <h2 class="item-title">{item.productName}</h2>
                  <p class="item-meta">
                    <span>{item.variantName}</span>
                    <span class="dot">·</span>
                    <span class="sku">SKU: {item.sku}</span>
                  </p>
                </div>
                <p class="item-subtotal num">{formatRupiah(item.subtotal)}</p>
              </div>

              <div class="item-bottom">
                <div class="price-stock">
                  <span class="unit-price num">{formatRupiah(item.unitPrice)} / pcs</span>
                  <span class="stock-note num">Stok tersedia: {item.availableStock}</span>
                </div>

                <div class="item-actions">
                  <div class="qty-control" aria-label="Atur jumlah">
                    <button
                      type="button"
                      class="qty-btn"
                      disabled={pending || item.quantity <= 1}
                      onclick={() => cartState.updateItem(item.id, item.quantity - 1)}
                      aria-label="Kurangi jumlah"
                    >
                      −
                    </button>
                    <span class="qty-value num">{item.quantity}</span>
                    <button
                      type="button"
                      class="qty-btn"
                      disabled={pending || item.quantity >= item.availableStock}
                      onclick={() => cartState.updateItem(item.id, item.quantity + 1)}
                      aria-label="Tambah jumlah"
                    >
                      +
                    </button>
                  </div>

                  <button
                    type="button"
                    class="remove-btn"
                    disabled={pending}
                    onclick={() => cartState.removeItem(item.id)}
                  >
                    {pending ? "Memproses..." : "Hapus"}
                  </button>
                </div>
              </div>
            </div>
          </article>
        {/each}
      </section>

      <aside class="cart-summary-col" aria-label="Ringkasan belanja">
        <div class="summary-card">
          <h2 class="summary-title">Ringkasan Belanja</h2>

          <dl class="summary-list">
            <div class="summary-row">
              <dt>Varian Unik</dt>
              <dd class="num">{cartState.summary.totalUniqueItems}</dd>
            </div>
            <div class="summary-row">
              <dt>Total Barang</dt>
              <dd class="num">{cartState.summary.totalItems} pcs</dd>
            </div>
            <div class="summary-divider"></div>
            <div class="summary-row total">
              <dt>Subtotal</dt>
              <dd class="num">{formatRupiah(cartState.summary.subtotal)}</dd>
            </div>
          </dl>

          <button type="button" class="btn-primary btn-full" disabled={cartState.items.length === 0}>
            Lanjut ke Checkout
          </button>

          <div class="clear-section">
            {#if !confirmClear}
              <button
                type="button"
                class="btn-ghost-danger btn-full"
                disabled={cartState.clearing}
                onclick={() => (confirmClear = true)}
              >
                Kosongkan Keranjang
              </button>
            {:else}
              <div class="confirm-box">
                <p>Hapus semua item di keranjang?</p>
                <div class="confirm-actions">
                  <button
                    type="button"
                    class="btn-danger"
                    disabled={cartState.clearing}
                    onclick={handleClearCart}
                  >
                    {cartState.clearing ? "Menghapus..." : "Ya, Kosongkan"}
                  </button>
                  <button
                    type="button"
                    class="btn-secondary"
                    disabled={cartState.clearing}
                    onclick={() => (confirmClear = false)}
                  >
                    Batal
                  </button>
                </div>
              </div>
            {/if}
          </div>
        </div>
      </aside>
    </div>
  {/if}
</div>

<style>
  .cart-page {
    max-width: 1120px;
    width: 100%;
    margin: 0 auto;
    padding: 2.5rem 1.5rem 4rem;
  }

  .page-header {
    margin-bottom: 1.75rem;
    border-bottom: 1px solid #e2e8f0;
    padding-bottom: 1.25rem;
  }

  .page-header h1 {
    margin: 0 0 0.35rem;
    font-size: 1.75rem;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: #0f172a;
  }

  .page-subtitle {
    margin: 0;
    color: #64748b;
    font-size: 0.95rem;
  }

  .num {
    font-variant-numeric: tabular-nums;
  }

  .error-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    background: #fef2f2;
    border: 1px solid #fecaca;
    color: #991b1b;
    padding: 0.85rem 1rem;
    border-radius: 8px;
    margin-bottom: 1.5rem;
    font-size: 0.9rem;
  }

  .dismiss-btn {
    background: transparent;
    border: 1px solid #fca5a5;
    color: #991b1b;
    padding: 0.25rem 0.65rem;
    border-radius: 6px;
    font-size: 0.8rem;
    font-weight: 500;
    cursor: pointer;
  }

  .state-card {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    padding: 3.5rem 1.5rem;
    text-align: center;
    max-width: 520px;
    margin: 2rem auto;
  }

  .state-card h2 {
    margin: 0 0 0.5rem;
    font-size: 1.25rem;
    color: #0f172a;
  }

  .state-card p {
    margin: 0 0 1.5rem;
    color: #64748b;
    font-size: 0.95rem;
    line-height: 1.5;
  }

  .cart-grid {
    display: grid;
    grid-template-columns: 1fr 340px;
    gap: 2rem;
    align-items: start;
  }

  .cart-items-col {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .item-card {
    display: flex;
    gap: 1.25rem;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    padding: 1.25rem;
    transition: opacity 0.15s ease;
  }

  .item-card.is-pending {
    opacity: 0.65;
  }

  .item-thumb {
    width: 96px;
    height: 96px;
    object-fit: cover;
    border-radius: 8px;
    border: 1px solid #f1f5f9;
    background: #f8fafc;
    flex-shrink: 0;
  }

  .item-body {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 1rem;
    min-width: 0;
  }

  .item-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 1rem;
  }

  .item-title {
    margin: 0 0 0.25rem;
    font-size: 1.05rem;
    font-weight: 600;
    color: #0f172a;
  }

  .item-meta {
    margin: 0;
    font-size: 0.85rem;
    color: #64748b;
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .sku {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.8rem;
  }

  .item-subtotal {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 700;
    color: #0f172a;
    white-space: nowrap;
  }

  .item-bottom {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 1rem;
    flex-wrap: wrap;
  }

  .price-stock {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .unit-price {
    font-size: 0.875rem;
    color: #334155;
    font-weight: 500;
  }

  .stock-note {
    font-size: 0.8rem;
    color: #64748b;
  }

  .item-actions {
    display: flex;
    align-items: center;
    gap: 1rem;
  }

  .qty-control {
    display: inline-flex;
    align-items: center;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    background: #ffffff;
  }

  .qty-btn {
    width: 32px;
    height: 32px;
    border: none;
    background: transparent;
    color: #0f172a;
    font-size: 1rem;
    font-weight: 600;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .qty-btn:hover:not(:disabled) {
    background: #f1f5f9;
  }

  .qty-btn:disabled {
    color: #cbd5e1;
    cursor: not-allowed;
  }

  .qty-value {
    min-width: 34px;
    text-align: center;
    font-size: 0.9rem;
    font-weight: 600;
    color: #0f172a;
  }

  .remove-btn {
    background: transparent;
    border: none;
    color: #dc2626;
    font-size: 0.85rem;
    font-weight: 500;
    cursor: pointer;
    padding: 0.25rem 0.4rem;
  }

  .remove-btn:hover:not(:disabled) {
    text-decoration: underline;
  }

  .remove-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .cart-summary-col {
    position: sticky;
    top: 5rem;
  }

  .summary-card {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    padding: 1.5rem;
  }

  .summary-title {
    margin: 0 0 1.25rem;
    font-size: 1.1rem;
    font-weight: 700;
    color: #0f172a;
  }

  .summary-list {
    margin: 0 0 1.5rem;
  }

  .summary-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 0.75rem;
    font-size: 0.925rem;
    color: #475569;
  }

  .summary-row dd {
    margin: 0;
    font-weight: 600;
    color: #0f172a;
  }

  .summary-divider {
    height: 1px;
    background: #e2e8f0;
    margin: 1rem 0;
  }

  .summary-row.total {
    font-size: 1.05rem;
    font-weight: 700;
    color: #0f172a;
    margin-bottom: 0;
  }

  .btn-primary {
    display: inline-block;
    background: #0f172a;
    color: #ffffff;
    border: 1px solid #0f172a;
    padding: 0.75rem 1.25rem;
    border-radius: 8px;
    font-size: 0.95rem;
    font-weight: 600;
    text-decoration: none;
    text-align: center;
    cursor: pointer;
    transition: background 0.15s ease;
  }

  .btn-primary:hover:not(:disabled) {
    background: #1e293b;
  }

  .btn-primary:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .btn-full {
    width: 100%;
  }

  .clear-section {
    margin-top: 0.75rem;
  }

  .btn-ghost-danger {
    background: transparent;
    color: #dc2626;
    border: 1px solid #fecaca;
    padding: 0.6rem 1rem;
    border-radius: 8px;
    font-size: 0.875rem;
    font-weight: 500;
    cursor: pointer;
  }

  .btn-ghost-danger:hover:not(:disabled) {
    background: #fef2f2;
  }

  .confirm-box {
    background: #fef2f2;
    border: 1px solid #fecaca;
    border-radius: 8px;
    padding: 0.85rem;
  }

  .confirm-box p {
    margin: 0 0 0.65rem;
    font-size: 0.85rem;
    color: #991b1b;
    font-weight: 500;
  }

  .confirm-actions {
    display: flex;
    gap: 0.5rem;
  }

  .btn-danger {
    flex: 1;
    background: #dc2626;
    color: #ffffff;
    border: none;
    padding: 0.45rem 0.75rem;
    border-radius: 6px;
    font-size: 0.825rem;
    font-weight: 600;
    cursor: pointer;
  }

  .btn-secondary {
    flex: 1;
    background: #ffffff;
    color: #334155;
    border: 1px solid #cbd5e1;
    padding: 0.45rem 0.75rem;
    border-radius: 6px;
    font-size: 0.825rem;
    font-weight: 500;
    cursor: pointer;
  }

  .skeleton-card {
    display: flex;
    gap: 1.25rem;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    padding: 1.25rem;
  }

  .skeleton-thumb {
    width: 96px;
    height: 96px;
    border-radius: 8px;
    background: #e2e8f0;
  }

  .skeleton-lines {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    justify-content: center;
  }

  .skeleton-line {
    height: 14px;
    border-radius: 4px;
    background: #e2e8f0;
  }

  .skeleton-line.wide {
    width: 65%;
  }

  .skeleton-line.medium {
    width: 45%;
  }

  .skeleton-line.short {
    width: 30%;
  }

  .skeleton-summary {
    height: 240px;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
  }

  @media (max-width: 860px) {
    .cart-grid {
      grid-template-columns: 1fr;
    }

    .cart-summary-col {
      position: static;
    }
  }
</style>
