
'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Sidebar } from '@/components/admin/navigation/sidebar';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { getManagerPackage, getManagerPackages, type PackageListItem, type PackageRecord } from '@/services/packagesApi';
import { PackageListTable } from '@/components/admin/packages/PackageListTable';
import { PackageDetailPanel } from '@/components/admin/packages/PackageDetailPanel';
import { RejectPackageModal } from '@/components/admin/packages/RejectPackageModal';

export default function PackageApprovalsPage() {
  const [packages, setPackages] = useState<PackageListItem[]>([]);
  const [activeTab, setActiveTab] = useState<'waiting' | 'approved' | 'rejected'>('waiting');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedPackage, setSelectedPackage] = useState<PackageRecord | null>(null);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('Other operational concern');
  const [rejectDetails, setRejectDetails] = useState('');
  const [toastMessage, setToastMessage] = useState<{ message: string; isError: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string, isError = false) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToastMessage({ message, isError });
    toastTimer.current = setTimeout(() => setToastMessage(null), 3200);
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setLoadError('');
    setTotalCount(0);
    setPackages([]);
    setSelectedId(null);
    setSelectedPackage(null);
    const status = activeTab === 'waiting' ? 'pending_review' : activeTab;
    getManagerPackages({ page, limit: 20, status })
      .then((result) => {
        if (cancelled) return;
        setPackages(result.packages);
        setTotalCount(result.pagination.total);
        setTotalPages(result.pagination.totalPages);
        const reviewId = new URLSearchParams(window.location.search).get('review');
        const target = reviewId ? result.packages.find((pkg) => pkg.id === reviewId) : undefined;
        setSelectedId((current) =>
          (target?.id ?? (current && result.packages.some((pkg) => pkg.id === current) ? current : undefined) ?? result.packages[0]?.id) ?? null,
        );
      })
      .catch(() => {
        if (!cancelled) setLoadError('Packages could not be loaded. Please try again.');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => { cancelled = true; };
  }, [activeTab, page]);

  useEffect(() => {
    if (!selectedId) {
      setSelectedPackage(null);
      setDetailError('');
      setIsDetailLoading(false);
      return;
    }
    let cancelled = false;
    setIsDetailLoading(true);
    setDetailError('');
    getManagerPackage(selectedId)
      .then((detail) => { if (!cancelled) setSelectedPackage(detail); })
      .catch(() => { if (!cancelled) setDetailError('Package details could not be loaded. Please try again.'); })
      .finally(() => { if (!cancelled) setIsDetailLoading(false); });
    return () => { cancelled = true; };
  }, [selectedId]);

  const currentTabPackages = packages;
  const visiblePackage = selectedPackage?.id === selectedId ? selectedPackage : null;

  const handleApprove = (_pkgId: string) => {
    showToast('Package review actions are not available yet.', true);
  };

  const handleConfirmReject = () => {
    setIsRejectModalOpen(false);
    showToast('Package review actions are not available yet.', true);
  };

  const handleReopen = (_pkgId: string, _pkgName: string) => {
    showToast('Package review actions are not available yet.', true);
  };

  const handleRemove = (_pkgId: string, _pkgName: string) => {
    showToast('Package removal is not available yet.', true);
  };

  return (
    <div className="min-h-screen bg-[var(--background)] flex font-sans antialiased text-slate-800">
      <Sidebar />

      <main className="flex-1 p-6 md:p-8 lg:p-10 max-w-7xl mx-auto space-y-6">
        {toastMessage && (
          <div
            role={toastMessage.isError ? 'alert' : 'status'}
            aria-live="polite"
            className={`fixed top-5 right-6 z-50 border text-xs px-4 py-3 rounded-lg shadow-lg flex items-center gap-2 animate-fade-in ${
              toastMessage.isError
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            {toastMessage.isError ? (
              <AlertCircle size={16} className="text-rose-600 shrink-0" />
            ) : (
              <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            )}
            <span className="font-medium">{toastMessage.message}</span>
          </div>
        )}

        <div className="space-y-1">
          <h1 className="font-serif text-3xl md:text-4xl font-bold tracking-tight text-slate-900">
            Package approvals
          </h1>
          <p className="text-slate-500 text-sm">
            Review package details, vendor responses, and event information.
          </p>
        </div>

        <div className="flex items-center gap-6 border-b border-gray-200 text-sm pt-2">
          <button
            type="button"
            onClick={() => {
              setActiveTab('waiting');
              setPage(1);
              setSelectedId(null);
            }}
            className={`pb-3 font-medium transition-colors cursor-pointer relative ${
              activeTab === 'waiting'
                ? 'text-emerald-700 border-b-2 border-green-500 font-semibold'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Waiting {activeTab === 'waiting' && `(${totalCount})`}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('approved');
              setPage(1);
              setSelectedId(null);
            }}
            className={`pb-3 font-medium transition-colors cursor-pointer relative ${
              activeTab === 'approved'
                ? 'text-emerald-700 border-b-2 border-green-500 font-semibold'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Approved {activeTab === 'approved' && `(${totalCount})`}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('rejected');
              setPage(1);
              setSelectedId(null);
            }}
            className={`pb-3 font-medium transition-colors cursor-pointer relative ${
              activeTab === 'rejected'
                ? 'text-emerald-700 border-b-2 border-green-500 font-semibold'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Rejected (log) {activeTab === 'rejected' && `(${totalCount})`}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <PackageListTable
            packages={currentTabPackages}
            activeTab={activeTab}
            selectedId={selectedId ?? undefined}
            onSelectPackage={setSelectedId}
            onReviewPackage={(pkg) => showToast(`Reviewing ${pkg.name}`)}
            loaded={!isLoading}
            error={loadError}
            page={page}
            totalPages={totalPages}
            onPageChange={setPage}
          />

          <PackageDetailPanel
            selectedPackage={visiblePackage}
            loading={isDetailLoading}
            error={detailError}
            onApprove={handleApprove}
            onOpenRejectModal={() => setIsRejectModalOpen(true)}
            onReopen={handleReopen}
            onRemove={handleRemove}
          />
        </div>
      </main>

      <RejectPackageModal
        isOpen={isRejectModalOpen && Boolean(visiblePackage)}
        rejectReason={rejectReason}
        rejectDetails={rejectDetails}
        onReasonChange={setRejectReason}
        onDetailsChange={setRejectDetails}
        onClose={() => setIsRejectModalOpen(false)}
        onConfirm={handleConfirmReject}
      />
    </div>
  );
}
