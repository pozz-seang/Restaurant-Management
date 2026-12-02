import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus,
  Download,
  FileText,
  Printer,
  RefreshCw,
  Power,
  Trash2,
  ExternalLink,
  X,
} from 'lucide-react';
import api, { API_BASE_URL } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import ConfirmDialog from '../../components/ConfirmDialog';

export default function QrCodeManagementPage() {
  const toast = useToast();
  const [qrCodes, setQrCodes] = useState([]);
  const [tables, setTables] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [tableId, setTableId] = useState('');
  const [label, setLabel] = useState('');
  const [printTarget, setPrintTarget] = useState(null);
  const [confirmState, setConfirmState] = useState(null);

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [qrRes, tblRes] = await Promise.all([api.get('/qr-codes'), api.get('/tables')]);
      setQrCodes(qrRes.data.data || []);
      setTables(tblRes.data.data || []);
    } catch (err) {
      toast.error('Failed to load QR codes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const handleGenerate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/qr-codes', {
        tableId: tableId || null,
        label: label.trim() || undefined,
        type: tableId ? 'TABLE' : 'RESTAURANT',
        frontendBaseUrl: window.location.origin,
      });
      toast.success('Secure QR code generated');
      setModalOpen(false);
      setTableId('');
      setLabel('');
      fetchAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to generate QR code');
    }
  };

  const handleDownloadPng = (qr) => {
    const link = document.createElement('a');
    link.href = qr.qrDataUrl;
    link.download = `${qr.table?.tableNumber || qr.code}-QR.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success(`Downloaded ${qr.label} PNG`);
  };

  const handleDownloadPdf = (qr) => {
    window.open(`${API_BASE_URL}/qr-codes/${qr.id}/pdf`, '_blank');
  };

  const executeRegenerate = async (qr) => {
    try {
      await api.put(`/qr-codes/${qr.id}`, {
        regenerate: true,
        frontendBaseUrl: window.location.origin,
      });
      toast.success('QR code & secure table token regenerated');
      setConfirmState(null);
      fetchAll();
    } catch {
      toast.error('Failed to regenerate QR code');
    }
  };

  const handleToggleActive = async (qr) => {
    try {
      await api.put(`/qr-codes/${qr.id}`, { isActive: !qr.isActive });
      toast.info(`${qr.label} ${!qr.isActive ? 'enabled' : 'disabled'}`);
      fetchAll();
    } catch {
      toast.error('Could not update QR status');
    }
  };

  const executeDelete = async (qr) => {
    try {
      await api.delete(`/qr-codes/${qr.id}`);
      toast.success('QR code deleted');
      setConfirmState(null);
      fetchAll();
    } catch {
      toast.error('Failed to delete QR code');
    }
  };

  const handlePrintQr = (qr) => {
    setPrintTarget(qr);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-bold text-slate-900 dark:text-[#F8F5EE]">
            Table QR Code Generator
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Generate unique, secure table token QR codes, preview, download PNG/PDF, print, or regenerate anytime.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#164B3B] px-4 py-2.5 text-xs font-extrabold text-[#F8F5EE] shadow-sm hover:bg-[#0F352A]"
        >
          <Plus className="h-4 w-4 text-[#C9A45C]" />
          <span>Generate QR Code</span>
        </button>
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">Loading QR codes...</div>
      ) : (
        <div className="no-print grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {qrCodes.map((qr) => {
            const simUrl = qr.table?.tableToken
              ? `/menu?table=${qr.table.tableToken}`
              : `/menu?qr=${qr.code}`;
            return (
              <div
                key={qr.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-5 shadow-2xs space-y-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        qr.type === 'RESTAURANT'
                          ? 'bg-violet-100 text-violet-900 dark:bg-violet-950/60 dark:text-violet-300'
                          : 'bg-slate-900 text-white dark:bg-[#C9A45C] dark:text-[#164B3B]'
                      }`}
                    >
                      {qr.table ? `Table ${qr.table.tableNumber}` : 'Main Menu QR'}
                    </span>

                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        qr.isActive
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                      }`}
                    >
                      {qr.isActive ? 'Active' : 'Disabled'}
                    </span>
                  </div>

                  <div className="my-4 flex justify-center">
                    <div className="rounded-2xl border border-violet-100 dark:border-[#27352E] bg-white p-3 shadow-xs">
                      <img
                        src={qr.qrDataUrl}
                        alt={qr.label}
                        className="h-44 w-44 object-contain"
                      />
                    </div>
                  </div>

                  <div className="text-center">
                    <h3 className="font-serif text-base font-bold text-slate-900 dark:text-[#F8F5EE]">{qr.label}</h3>
                    <p
                      className="mt-1 truncate rounded-lg bg-slate-50 dark:bg-[#111714] px-2 py-1 font-mono text-[10px] text-slate-500 dark:text-slate-400"
                      title={qr.targetUrl}
                    >
                      {qr.targetUrl}
                    </p>
                    <p className="mt-1.5 text-[11px] font-semibold text-violet-700 dark:text-[#DFC180]">
                      {qr.scanCount} scans
                    </p>
                  </div>
                </div>

                <div className="space-y-2 border-t border-slate-100 dark:border-[#27352E] pt-3">
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleDownloadPng(qr)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 dark:border-[#27352E] py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2A25]"
                    >
                      <Download className="h-3.5 w-3.5" /> PNG
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadPdf(qr)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 dark:border-[#27352E] py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2A25]"
                    >
                      <FileText className="h-3.5 w-3.5" /> PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePrintQr(qr)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 dark:border-[#27352E] py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2A25]"
                    >
                      <Printer className="h-3.5 w-3.5" /> Print
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-1.5">
                    <Link
                      to={simUrl}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-violet-50 dark:bg-[#164B3B]/40 border border-violet-200 dark:border-[#C9A45C]/30 py-2 text-xs font-bold text-violet-800 dark:text-[#DFC180] hover:bg-violet-100 dark:hover:bg-[#164B3B]/70"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Test Scan</span>
                    </Link>

                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          type: 'REGENERATE',
                          qr,
                          title: `Regenerate QR for "${qr.label}"?`,
                          message:
                            'Previous printed QR codes for this table will stop working immediately.',
                        })
                      }
                      title="Regenerate Secure Token"
                      className="rounded-xl border border-slate-200 dark:border-[#27352E] p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E2A25]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleActive(qr)}
                      title={qr.isActive ? 'Disable QR' : 'Enable QR'}
                      className="rounded-xl border border-slate-200 dark:border-[#27352E] p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E2A25]"
                    >
                      <Power className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          type: 'DELETE',
                          qr,
                          title: `Delete QR "${qr.label}"?`,
                          message: 'This QR code will no longer verify table scans.',
                        })
                      }
                      title="Delete QR"
                      className="rounded-xl border border-rose-200 dark:border-rose-900/60 p-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Printable QR Card View */}
      {printTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0d1630]/70 p-4 animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPrintTarget(null);
          }}
        >
          <div className="w-full max-w-sm rounded-3xl bg-white p-8 text-center shadow-2xl border-2 border-[#e5a91b] animate-modal-in">
            <div className="no-print mb-3 flex justify-end">
              <button
                type="button"
                onClick={() => setPrintTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <img
              src="/sre-khmer-logo.jpg"
              alt="SRE KHMER"
              className="mx-auto mb-2 h-16 w-16 rounded-full border-2 border-[#e5a91b] object-cover"
            />
            <p className="font-khmer-moul text-base text-[#152246]">ស្រែខ្មែរ</p>
            <p className="font-brand-serif text-xs font-extrabold uppercase tracking-widest text-[#b88310]">
              SRE KHMER RESTAURANT
            </p>
            <h2 className="mt-2 font-brand-serif text-2xl font-extrabold text-[#152246]">
              {printTarget.table ? `TABLE ${printTarget.table.tableNumber}` : 'DIGITAL MENU'}
            </h2>
            <p className="mt-1 text-xs font-semibold text-slate-500">
              Scan with your smartphone camera to view our menu and place your order
            </p>
            <img
              src={printTarget.qrDataUrl}
              alt={printTarget.label}
              className="mx-auto my-6 h-56 w-56"
            />
            <p className="font-mono text-xs text-slate-400">{printTarget.code}</p>
          </div>
        </div>
      )}

      {/* Generate QR Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 p-0 sm:p-4 backdrop-blur-xs animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#18211D] border border-slate-200 dark:border-[#27352E] p-6 shadow-2xl animate-sheet-up">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#27352E] pb-3">
              <h2 className="font-serif text-lg font-bold text-slate-900 dark:text-[#F8F5EE]">Generate Table QR Code</h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleGenerate} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Assign to Table
                </label>
                <select
                  value={tableId}
                  onChange={(e) => setTableId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2.5 text-sm text-slate-900 dark:text-[#F8F5EE]"
                >
                  <option value="">-- General Restaurant Digital Menu QR --</option>
                  {tables.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.tableNumber} — {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Label (Optional)
                </label>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="E.g. Table 03 Courtyard Stand"
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2.5 text-sm text-slate-900 dark:text-[#F8F5EE]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 dark:border-[#27352E] px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E2A25]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-violet-600 px-5 py-2 text-xs font-bold text-white hover:bg-violet-700"
                >
                  Generate QR
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title}
        message={confirmState?.message}
        confirmLabel={confirmState?.type === 'REGENERATE' ? 'Regenerate' : 'Delete'}
        variant={confirmState?.type === 'REGENERATE' ? 'primary' : 'danger'}
        onConfirm={() =>
          confirmState?.type === 'REGENERATE'
            ? executeRegenerate(confirmState.qr)
            : executeDelete(confirmState.qr)
        }
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
