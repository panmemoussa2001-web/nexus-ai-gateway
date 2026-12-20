import React, { useEffect, useState } from 'react';
import { Download, Plus, ShoppingBag, ShoppingCart, Trash2, X } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import { useMoneyFlow } from '../context/MoneyFlowContext';
import { MF_CATEGORIES_LIST } from '../i18n';

interface DigitalProduct {
  id: string;
  sellerName: string;
  title: string;
  description: string;
  productType: string;
  category: string;
  priceFcfa: number;
  fileName: string;
  hasFile: boolean;
}

interface CartRow {
  cart_id: string;
  product_id: string;
  title: string;
  price_fcfa: number;
  seller_name: string;
}

interface PurchaseRow {
  purchase_id: string;
  title: string;
  product_type: string;
  amount_fcfa: number;
  download_count: number;
  download_limit: number;
  file_name: string;
  has_file: number;
}

export const ShopPage: React.FC = () => {
  const { user, navigate, showToast, refreshBadges, fmt } = useMoneyFlow();
  const [tab, setTab] = useState<'catalog' | 'cart' | 'purchases'>('catalog');
  const [products, setProducts] = useState<DigitalProduct[]>([]);
  const [cart, setCart] = useState<CartRow[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRow[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [newProduct, setNewProduct] = useState({
    title: '',
    description: '',
    productType: 'pdf',
    category: 'Éducation',
    priceFcfa: 5000,
    fileName: '',
    fileMime: 'application/octet-stream',
    fileContentBase64: '',
  });

  const loadAll = async () => {
    const pRes = await apiRequest<{ products: DigitalProduct[] }>('/api/mf/products');
    if (pRes.ok && pRes.data?.products) setProducts(pRes.data.products);
    if (user) {
      const [cRes, bRes] = await Promise.all([
        apiRequest<{ items: CartRow[] }>('/api/mf/cart'),
        apiRequest<{ purchases: PurchaseRow[] }>('/api/mf/purchases'),
      ]);
      if (cRes.ok && cRes.data?.items) setCart(cRes.data.items);
      if (bRes.ok && bRes.data?.purchases) setPurchases(bRes.data.purchases);
      refreshBadges();
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 280_000) {
      showToast('Taille maximale du fichier : 280 Ko dans cette version.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setNewProduct((p) => ({
        ...p,
        fileName: file.name,
        fileMime: file.type || 'application/octet-stream',
        fileContentBase64: base64,
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest('/api/mf/products', {
      method: 'POST',
      body: JSON.stringify(newProduct),
    });
    if (!res.ok) {
      showToast(res.error || 'Échec de publication du produit.', 'error');
      return;
    }
    showToast('Produit numérique publié dans la boutique !', 'success');
    setShowAdd(false);
    setNewProduct({
      title: '',
      description: '',
      productType: 'pdf',
      category: 'Éducation',
      priceFcfa: 5000,
      fileName: '',
      fileMime: 'application/octet-stream',
      fileContentBase64: '',
    });
    loadAll();
  };

  const handleAddToCart = async (productId: string) => {
    if (!user) {
      navigate('login');
      return;
    }
    const res = await apiRequest('/api/mf/cart', {
      method: 'POST',
      body: JSON.stringify({ productId }),
    });
    if (!res.ok) {
      showToast(res.error || 'Impossible d’ajouter au panier.', 'error');
      return;
    }
    showToast('Ajouté au panier.', 'success');
    loadAll();
  };

  const handleCheckoutWallet = async () => {
    const res = await apiRequest<{ purchasedCount: number; totalFcfa: number }>(
      '/api/mf/cart/checkout-wallet',
      { method: 'POST' }
    );
    if (!res.ok) {
      showToast(res.error || 'Impossible de finaliser le panier.', 'error');
      return;
    }
    showToast(`${res.data?.purchasedCount} produit(s) acheté(s). Téléchargement disponible.`, 'success');
    setTab('purchases');
    loadAll();
  };

  const handleDownload = async (purchaseId: string) => {
    const res = await apiRequest<{ fileName: string; fileMime: string; contentBase64: string }>(
      `/api/mf/purchases/${purchaseId}/download`
    );
    if (!res.ok || !res.data) {
      showToast(res.error || 'Téléchargement impossible.', 'error');
      return;
    }
    const bin = atob(res.data.contentBase64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: res.data.fileMime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = res.data.fileName;
    a.click();
    URL.revokeObjectURL(url);
    loadAll();
  };

  const cartTotal = cart.reduce((acc, i) => acc + Number(i.price_fcfa), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#101B35] dark:text-white">
            Boutique numérique
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-300">
            PDF, ebooks, formations, documents, modèles et ressources téléchargeables.
          </p>
        </div>
        <button
          type="button"
          onClick={() => (user ? setShowAdd(true) : navigate('register'))}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#D9AD57] px-4 py-2.5 text-xs font-extrabold text-[#101B35] cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Vendre un produit
        </button>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
        {[
          { id: 'catalog', label: `Catalogue (${products.length})` },
          { id: 'cart', label: `Panier (${cart.length})` },
          { id: 'purchases', label: `Mes achats (${purchases.length})` },
        ].map((tItem) => (
          <button
            key={tItem.id}
            type="button"
            onClick={() => setTab(tItem.id as typeof tab)}
            className={`rounded-lg px-4 py-2 text-xs font-bold transition cursor-pointer ${
              tab === tItem.id
                ? 'bg-[#16C7B2] text-[#101B35]'
                : 'bg-white dark:bg-[#162344] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10'
            }`}
          >
            {tItem.label}
          </button>
        ))}
      </div>

      {tab === 'catalog' &&
        (products.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/20 bg-white dark:bg-[#162344] p-12 text-center">
            <ShoppingBag className="mx-auto h-10 w-10 text-slate-400 mb-3" />
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              Aucun produit numérique publié pour le moment.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {products.map((p) => (
              <div
                key={p.id}
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-5 flex flex-col justify-between"
              >
                <div>
                  <p className="text-[11px] font-bold uppercase text-[#16C7B2]">
                    {p.productType} · {p.category}
                  </p>
                  <h3 className="mt-1 font-display text-base font-bold text-[#101B35] dark:text-white">
                    {p.title}
                  </h3>
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 line-clamp-3">
                    {p.description}
                  </p>
                </div>
                <div className="mt-5 pt-3 border-t border-slate-100 dark:border-white/10 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] text-slate-400">{p.sellerName}</p>
                    <p className="font-display text-lg font-extrabold tabular-nums text-[#D9AD57]">
                      {p.priceFcfa === 0 ? 'Gratuit' : fmt(p.priceFcfa)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddToCart(p.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#16C7B2] px-3 py-2 text-xs font-extrabold text-[#101B35] cursor-pointer"
                  >
                    <ShoppingCart className="h-3.5 w-3.5" />
                    Panier
                  </button>
                </div>
              </div>
            ))}
          </div>
        ))}

      {tab === 'cart' && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6 space-y-4">
          {cart.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-6">Votre panier est vide.</p>
          ) : (
            <>
              {cart.map((item) => (
                <div
                  key={item.cart_id}
                  className="flex items-center justify-between border-b border-slate-100 dark:border-white/10 pb-3"
                >
                  <div>
                    <p className="text-sm font-bold">{item.title}</p>
                    <p className="text-xs text-slate-500">{item.seller_name}</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-bold tabular-nums">{fmt(item.price_fcfa)}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/mf/cart/${item.product_id}`, { method: 'DELETE' });
                        loadAll();
                      }}
                      className="text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <p className="font-display text-lg font-extrabold tabular-nums">
                  Total : {fmt(cartTotal)}
                </p>
                <button
                  type="button"
                  onClick={handleCheckoutWallet}
                  className="rounded-xl bg-[#16C7B2] px-5 py-2.5 text-sm font-extrabold text-[#101B35] cursor-pointer"
                >
                  Payer avec le portefeuille
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'purchases' && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6">
          {purchases.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-6">
              Aucun produit acheté pour le moment.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/10">
              {purchases.map((pur) => (
                <div key={pur.purchase_id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-sm">{pur.title}</p>
                    <p className="text-xs text-slate-500">
                      Téléchargements : {pur.download_count} / {pur.download_limit}
                    </p>
                  </div>
                  {pur.has_file ? (
                    <button
                      type="button"
                      onClick={() => handleDownload(pur.purchase_id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#16C7B2] px-3 py-1.5 text-xs font-extrabold text-[#101B35] cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Télécharger
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400">Fichier non attaché</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleCreateProduct}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#162344] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold">Publier un produit numérique</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              required
              placeholder="Titre du produit"
              value={newProduct.title}
              onChange={(e) => setNewProduct((p) => ({ ...p, title: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={newProduct.productType}
                onChange={(e) => setNewProduct((p) => ({ ...p, productType: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              >
                <option value="pdf">PDF</option>
                <option value="ebook">Ebook</option>
                <option value="course">Formation</option>
                <option value="document">Document</option>
                <option value="template">Modèle / Template</option>
                <option value="resource">Ressource</option>
              </select>
              <select
                value={newProduct.category}
                onChange={(e) => setNewProduct((p) => ({ ...p, category: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              >
                {MF_CATEGORIES_LIST.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <input
              required
              type="number"
              min={0}
              placeholder="Prix (FCFA, 0 = gratuit)"
              value={newProduct.priceFcfa}
              onChange={(e) =>
                setNewProduct((p) => ({ ...p, priceFcfa: Number(e.target.value) }))
              }
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
            />
            <textarea
              required
              rows={3}
              placeholder="Description du contenu, public cible..."
              value={newProduct.description}
              onChange={(e) => setNewProduct((p) => ({ ...p, description: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
            />
            <div>
              <label className="block text-xs font-bold mb-1">Fichier numérique (max 280 Ko)</label>
              <input type="file" onChange={handleFilePick} className="text-xs" />
              {newProduct.fileName && (
                <p className="text-[11px] text-[#16C7B2] mt-1">Fichier prêt : {newProduct.fileName}</p>
              )}
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-[#16C7B2] py-2.5 text-sm font-extrabold text-[#101B35] cursor-pointer"
            >
              Publier dans la boutique
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
