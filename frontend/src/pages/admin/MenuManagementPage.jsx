import React, { useState, useEffect } from 'react';
import {
  Plus,
  Search,
  Edit3,
  Trash2,
  Upload,
  Sparkles,
  Check,
  X,
  Clock,
} from 'lucide-react';
import api, { resolveImageUrl } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { PLACEHOLDER_ASSETS } from '../../config/assets';
import ConfirmDialog from '../../components/ConfirmDialog';

const EMPTY_FORM = {
  categoryId: '',
  name: '',
  nameKh: '',
  description: '',
  price: '',
  imageUrl: '',
  prepTimeMinutes: 15,
  stockCount: '',
  calories: '',
  allergens: '',
  isAvailable: true,
  isPopular: false,
  variants: [],
  extras: [],
};

export default function MenuManagementPage() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const fetchData = async () => {
    setLoading(true);
    try {
      const [menuRes, catRes] = await Promise.all([
        api.get('/menu'),
        api.get('/categories?includeInactive=true'),
      ]);
      setItems(menuRes.data.data || []);
      setCategories(catRes.data.data || []);
    } catch (err) {
      console.error('Error loading menu items:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const openCreateModal = () => {
    setEditingItem(null);
    setForm({
      ...EMPTY_FORM,
      categoryId: categories[0]?.id || '',
    });
    setError('');
    setModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditingItem(item);
    setForm({
      categoryId: item.categoryId,
      name: item.name,
      nameKh: item.nameKh || '',
      description: item.description || '',
      price: item.price,
      imageUrl: item.imageUrl || '',
      prepTimeMinutes: item.prepTimeMinutes || 15,
      stockCount: item.stockCount ?? '',
      calories: item.calories || '',
      allergens: item.allergens || '',
      isAvailable: item.isAvailable,
      isPopular: item.isPopular,
      variants: (item.variants || []).map((v) => ({
        name: v.name,
        priceAdjustment: v.priceAdjustment,
        isAvailable: v.isAvailable,
      })),
      extras: (item.extras || []).map((e) => ({
        name: e.name,
        price: e.price,
        isAvailable: e.isAvailable,
      })),
    });
    setError('');
    setModalOpen(true);
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('image', file);
      const res = await api.post('/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setForm((prev) => ({ ...prev, imageUrl: res.data.data.url }));
    } catch (err) {
      setError(err.response?.data?.message || 'Image upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const payload = {
        ...form,
        price: Number(form.price),
        prepTimeMinutes: Number(form.prepTimeMinutes) || 15,
        stockCount: form.stockCount === '' ? null : Number(form.stockCount),
        calories: form.calories ? Number(form.calories) : null,
        variants: form.variants.filter((v) => v.name.trim()),
        extras: form.extras.filter((ex) => ex.name.trim()),
      };

      if (editingItem) {
        await api.put(`/menu/${editingItem.id}`, payload);
        toast.success(`Updated "${payload.name}"`);
      } else {
        await api.post('/menu', payload);
        toast.success(`Created "${payload.name}"`);
      }
      setModalOpen(false);
      fetchData();
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to save menu item.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAvailability = async (item) => {
    try {
      await api.put(`/menu/${item.id}`, { isAvailable: !item.isAvailable });
      toast.info(`${item.name} is now ${!item.isAvailable ? 'Available' : 'Sold Out'}`);
      fetchData();
    } catch (err) {
      toast.error('Failed to update availability');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/menu/${deleteTarget.id}`);
      toast.success(`Deleted "${deleteTarget.name}"`);
      setDeleteTarget(null);
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete item.');
    }
  };

  const filteredItems = items.filter((item) => {
    if (selectedCategory !== 'ALL' && item.categoryId !== selectedCategory) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        item.name.toLowerCase().includes(q) ||
        (item.nameKh || '').toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-bold text-slate-900 dark:text-[#F8F5EE]">Menu Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Create and manage dishes, pricing, availability, size variations, and extras.
          </p>
        </div>

        <button
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-xl bg-[#164B3B] px-4 py-2.5 text-xs font-extrabold text-[#F8F5EE] shadow-sm hover:bg-[#0F352A] transition"
        >
          <Plus className="h-4 w-4 text-[#C9A45C]" />
          <span>Add New Product</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search dishes by name or description..."
            className="w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] py-2 pl-10 pr-4 text-xs text-slate-900 dark:text-[#F8F5EE] focus:border-amber-600 focus:outline-none"
          />
        </div>

        <select
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
        >
          <option value="ALL">All Categories ({items.length})</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Menu Grid */}
      {loading ? (
        <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">Loading menu items...</div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((item) => (
            <div
              key={item.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] shadow-2xs"
            >
              <div className="relative h-44 w-full bg-slate-100 dark:bg-[#111714]">
                <img
                  src={resolveImageUrl(item.imageUrl)}
                  alt={item.name}
                  className="h-full w-full object-cover"
                />
                <div className="absolute left-3 top-3 flex gap-1.5">
                  <span className="rounded-full bg-slate-900/80 px-2.5 py-0.5 text-[11px] font-medium text-white">
                    {item.category?.name}
                  </span>
                  {item.isPopular && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-0.5 text-[11px] font-bold text-slate-950">
                      <Sparkles className="h-3 w-3" /> Popular
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-1 flex-col justify-between p-4 space-y-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      {item.nameKh && (
                        <p className="font-khmer-body text-xs font-bold text-[#A6833E] dark:text-[#DFC180]">
                          {item.nameKh}
                        </p>
                      )}
                      <h3 className="text-base font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
                        {item.name}
                      </h3>
                    </div>
                    <span className="text-sm font-extrabold text-[#A6833E] dark:text-[#DFC180]">
                      ${Number(item.price).toFixed(2)}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{item.description}</p>

                  <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] text-slate-500 dark:text-slate-300">
                    <span className="rounded-md bg-slate-100 dark:bg-[#111714] px-2 py-0.5">
                      {item.variants?.length || 0} Variants
                    </span>
                    <span className="rounded-md bg-slate-100 dark:bg-[#111714] px-2 py-0.5">
                      {item.extras?.length || 0} Extras
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-[#111714] px-2 py-0.5">
                      <Clock className="h-3 w-3" /> {item.prepTimeMinutes}m
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 dark:border-[#27352E] pt-3">
                  <button
                    onClick={() => handleToggleAvailability(item)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      item.isAvailable
                        ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/60 dark:text-rose-300'
                    }`}
                  >
                    {item.isAvailable ? 'Available' : 'Unavailable'}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => openEditModal(item)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#27352E] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2A25]"
                    >
                      <Edit3 className="h-3.5 w-3.5" /> Edit
                    </button>
                    <button
                      onClick={() => setDeleteTarget(item)}
                      className="rounded-lg border border-rose-200 dark:border-rose-900/60 p-1 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white dark:bg-[#18211D] border border-slate-200 dark:border-[#27352E] p-6 shadow-2xl animate-modal-in">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#27352E] pb-3">
              <h2 className="font-serif text-xl font-bold text-slate-900 dark:text-[#F8F5EE]">
                {editingItem ? `Edit Dish: ${editingItem.name}` : 'Create New Menu Item'}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1E2A25]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {error && (
              <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 p-3 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Dish Name (English) *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Dish Name (Khmer ភាសាខ្មែរ)</label>
                  <input
                    type="text"
                    value={form.nameKh}
                    onChange={(e) => setForm({ ...form, nameKh: e.target.value })}
                    placeholder="ឧ. អាម៉ុកត្រី"
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE] font-khmer-body"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Category *</label>
                  <select
                    required
                    value={form.categoryId}
                    onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
                  >
                    <option value="">Select Category</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Base Price (USD) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Prep Time (Minutes)
                  </label>
                  <input
                    type="number"
                    value={form.prepTimeMinutes}
                    onChange={(e) => setForm({ ...form, prepTimeMinutes: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Description</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
                />
              </div>

              {/* Image URL & Upload */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Food Photography (Upload or Image URL)
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    type="text"
                    value={form.imageUrl}
                    onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                    placeholder="https://images.unsplash.com/..."
                    className="flex-1 rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 dark:border-[#27352E] bg-slate-50 dark:bg-[#111714] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E2A25]">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploading ? 'Uploading...' : 'Upload File'}</span>
                    <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                  </label>
                </div>
              </div>

              {/* Toggles */}
              <div className="flex flex-wrap gap-6 pt-1">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={form.isAvailable}
                    onChange={(e) => setForm({ ...form, isAvailable: e.target.checked })}
                    className="rounded border-slate-300"
                  />
                  Available for Ordering
                </label>

                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={form.isPopular}
                    onChange={(e) => setForm({ ...form, isPopular: e.target.checked })}
                    className="rounded border-slate-300"
                  />
                  Mark as Popular / Chef Signature
                </label>
              </div>

              {/* Dynamic Variants Builder */}
              <div className="border-t border-slate-200 dark:border-[#27352E] pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Food Variations (Sizes / Preparation)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        variants: [...form.variants, { name: '', priceAdjustment: 0, isAvailable: true }],
                      })
                    }
                    className="text-xs font-semibold text-amber-600 hover:text-amber-700"
                  >
                    + Add Variant
                  </button>
                </div>
                <div className="mt-2 space-y-2">
                  {form.variants.map((v, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="Variant name (e.g. Large, Medium Rare)"
                        value={v.name}
                        onChange={(e) => {
                          const updated = [...form.variants];
                          updated[idx].name = e.target.value;
                          setForm({ ...form, variants: updated });
                        }}
                        className="flex-1 rounded-lg border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-1.5 text-xs text-slate-900 dark:text-[#F8F5EE]"
                      />
                      <input
                        type="number"
                        step="0.01"
                        placeholder="+Price"
                        value={v.priceAdjustment}
                        onChange={(e) => {
                          const updated = [...form.variants];
                          updated[idx].priceAdjustment = e.target.value;
                          setForm({ ...form, variants: updated });
                        }}
                        className="w-28 rounded-lg border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-1.5 text-xs text-slate-900 dark:text-[#F8F5EE]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            variants: form.variants.filter((_, i) => i !== idx),
                          })
                        }
                        className="text-rose-600 hover:text-rose-700 p-1"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Dynamic Extras Builder */}
              <div className="border-t border-slate-200 dark:border-[#27352E] pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Additional Toppings & Extras
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        extras: [...form.extras, { name: '', price: 0, isAvailable: true }],
                      })
                    }
                    className="text-xs font-semibold text-amber-600 hover:text-amber-700"
                  >
                    + Add Extra Topping
                  </button>
                </div>
                <div className="mt-2 space-y-2">
                  {form.extras.map((ex, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="Extra name (e.g. Truffle Butter, Extra Cheese)"
                        value={ex.name}
                        onChange={(e) => {
                          const updated = [...form.extras];
                          updated[idx].name = e.target.value;
                          setForm({ ...form, extras: updated });
                        }}
                        className="flex-1 rounded-lg border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-1.5 text-xs text-slate-900 dark:text-[#F8F5EE]"
                      />
                      <input
                        type="number"
                        step="0.01"
                        placeholder="Price"
                        value={ex.price}
                        onChange={(e) => {
                          const updated = [...form.extras];
                          updated[idx].price = e.target.value;
                          setForm({ ...form, extras: updated });
                        }}
                        className="w-28 rounded-lg border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-1.5 text-xs text-slate-900 dark:text-[#F8F5EE]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            extras: form.extras.filter((_, i) => i !== idx),
                          })
                        }
                        className="text-rose-600 hover:text-rose-700 p-1"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-200 dark:border-[#27352E] pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 dark:border-[#27352E] px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E2A25]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#164B3B] px-5 py-2 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
                >
                  {saving ? 'Saving...' : editingItem ? 'Update Dish' : 'Create Dish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.name}"?`}
        message="This product will be removed from the menu."
        confirmLabel="Delete Product"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
