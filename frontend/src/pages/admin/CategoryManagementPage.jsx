import React, { useState, useEffect } from 'react';
import { Plus, Edit3, Trash2, Upload, X, ArrowUp, ArrowDown } from 'lucide-react';
import api, { resolveImageUrl } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { PLACEHOLDER_ASSETS } from '../../config/assets';
import ConfirmDialog from '../../components/ConfirmDialog';

export default function CategoryManagementPage() {
  const toast = useToast();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState({
    name: '',
    nameKh: '',
    description: '',
    imageUrl: '',
    sortOrder: 1,
    isActive: true,
  });
  const [uploading, setUploading] = useState(false);

  const fetchCategories = async () => {
    setLoading(true);
    try {
      const res = await api.get('/categories?includeInactive=true');
      setCategories(res.data.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  const openCreate = () => {
    setEditingCat(null);
    setForm({
      name: '',
      nameKh: '',
      description: '',
      imageUrl: '',
      sortOrder: categories.length + 1,
      isActive: true,
    });
    setModalOpen(true);
  };

  const openEdit = (cat) => {
    setEditingCat(cat);
    setForm({
      name: cat.name,
      nameKh: cat.nameKh || '',
      description: cat.description || '',
      imageUrl: cat.imageUrl || '',
      sortOrder: cat.sortOrder || 0,
      isActive: cat.isActive,
    });
    setModalOpen(true);
  };

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await api.post('/upload', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setForm((prev) => ({ ...prev, imageUrl: res.data.data.url }));
    } catch {
      toast.error('Failed to upload image');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (editingCat) {
        await api.put(`/categories/${editingCat.id}`, form);
        toast.success(`Updated category "${form.name}"`);
      } else {
        await api.post('/categories', form);
        toast.success(`Created category "${form.name}"`);
      }
      setModalOpen(false);
      fetchCategories();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error saving category');
    }
  };

  const handleToggleActive = async (cat) => {
    await api.put(`/categories/${cat.id}`, { isActive: !cat.isActive });
    toast.info(`Category "${cat.name}" ${!cat.isActive ? 'enabled' : 'disabled'}`);
    fetchCategories();
  };

  const handleChangeOrder = async (cat, delta) => {
    await api.put(`/categories/${cat.id}`, { sortOrder: (cat.sortOrder || 0) + delta });
    fetchCategories();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await api.delete(`/categories/${deleteTarget.id}`);
    toast.success(`Deleted category "${deleteTarget.name}"`);
    setDeleteTarget(null);
    fetchCategories();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-bold text-slate-900 dark:text-[#F8F5EE]">Category Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Organize menu sections, display order, images, and visibility.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-[#164B3B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-amber-600 dark:hover:bg-[#0F352A]"
        >
          <Plus className="h-4 w-4" />
          <span>New Category</span>
        </button>
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">Loading categories...</div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] shadow-2xs"
            >
              <div className="relative h-36 bg-slate-100 dark:bg-[#111714]">
                <img
                  src={resolveImageUrl(cat.imageUrl)}
                  alt={cat.name}
                  className="h-full w-full object-cover"
                />
                <div className="absolute left-3 top-3 rounded-full bg-slate-900/80 px-2.5 py-0.5 text-[11px] font-bold text-white">
                  Order #{cat.sortOrder}
                </div>
                <div className="absolute right-3 top-3">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      cat.isActive ? 'bg-emerald-600 text-white' : 'bg-slate-600 text-white'
                    }`}
                  >
                    {cat.isActive ? 'Enabled' : 'Disabled'}
                  </span>
                </div>
              </div>

              <div className="flex flex-1 flex-col justify-between p-4 space-y-4">
                <div>
                  <div className="flex items-center justify-between">
                    <div>
                      {cat.nameKh && (
                        <p className="font-khmer-body text-xs font-bold text-[#A6833E] dark:text-[#DFC180]">
                          {cat.nameKh}
                        </p>
                      )}
                      <h3 className="text-base font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
                        {cat.name}
                      </h3>
                    </div>
                    <span className="rounded-lg bg-slate-100 dark:bg-[#111714] px-2 py-0.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {cat.itemCount || 0} dishes
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{cat.description}</p>
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 dark:border-[#27352E] pt-3">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleChangeOrder(cat, -1)}
                      title="Move Up"
                      className="rounded-lg border border-slate-200 dark:border-[#27352E] p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E2A25]"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => handleChangeOrder(cat, 1)}
                      title="Move Down"
                      className="rounded-lg border border-slate-200 dark:border-[#27352E] p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E2A25]"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => handleToggleActive(cat)}
                      className="ml-1 rounded-lg border border-slate-200 dark:border-[#27352E] px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E2A25]"
                    >
                      {cat.isActive ? 'Disable' : 'Enable'}
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => openEdit(cat)}
                      className="rounded-lg border border-slate-200 dark:border-[#27352E] p-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E2A25]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => setDeleteTarget(cat)}
                      className="rounded-lg border border-rose-200 dark:border-rose-900/60 p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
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

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#18211D] border border-slate-200 dark:border-[#27352E] p-6 shadow-2xl animate-modal-in">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#27352E] pb-3">
              <h2 className="font-serif text-lg font-bold text-slate-900 dark:text-[#F8F5EE]">
                {editingCat ? 'Edit Category' : 'Create Category'}
              </h2>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Category Name (English) *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Category Name (Khmer ភាសាខ្មែរ)</label>
                <input
                  type="text"
                  value={form.nameKh}
                  onChange={(e) => setForm({ ...form, nameKh: e.target.value })}
                  placeholder="ឧ. សម្លម្ជូរ"
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE] font-khmer-body"
                />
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

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Image URL / Upload</label>
                <div className="mt-1 flex gap-2">
                  <input
                    type="text"
                    value={form.imageUrl}
                    onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                    className="flex-1 rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 dark:border-[#27352E] bg-slate-50 dark:bg-[#111714] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E2A25]">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploading ? '...' : 'Upload'}</span>
                    <input type="file" accept="image/*" onChange={handleUpload} className="hidden" />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Sort Order</label>
                  <input
                    type="number"
                    value={form.sortOrder}
                    onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={form.isActive}
                      onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                    />
                    Category Active
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 dark:border-[#27352E] px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E2A25]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#164B3B] px-5 py-2 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
                >
                  Save Category
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.name}"?`}
        message="This category and its display order entry will be removed."
        confirmLabel="Delete Category"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
