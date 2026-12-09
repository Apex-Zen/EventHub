
'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Sidebar } from '../../components/navigation/sidebar';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { INITIAL_PACKAGES, PackageRecord } from '../../services/packagesApi';
import { managerApi } from '../../services/managerApi';
import { PackageListTable } from '../../components/packages/PackageListTable';
import { PackageDetailPanel } from '../../components/packages/PackageDetailPanel';
import { RejectPackageModal } from '../../components/packages/RejectPackageModal';

export default function PackageApprovalsPage() {
  const [packages, setPackages] = useState<PackageRecord[]>(INITIAL_PACKAGES);
  const [activeTab, setActiveTab] = useState<'waiting' | 'approved' | 'rejected'>('waiting');
  const [selectedId, setSelectedId] = useState<string>('pkg-01');

  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('Documents do not match the business name');
  const [rejectDetails, setRejectDetails] = useState(
    'The BRN certificate is for "Lens and Light (Pvt) Ltd". Please upload the'
  );
  const [toastMessage, setToastMessage] = useState<{ message: string; isError: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reviewedId = useRef<string | null>(null);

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
    const frame = window.requestAnimationFrame(() => {
      const storedPackages = managerApi.getPackageQueue();
      setPackages((current) =>
        current.filter((pkg) => storedPackages.some((stored) => stored.id === pkg.id))
          .map((pkg) => {
            const stored = storedPackages.find((item) => item.id === pkg.id);
            if (!stored) return pkg;
            const status = stored.status === 'pending'
              ? 'waiting'
              : stored.status === 'approved'
                ? 'approved'
                : 'rejected';
            return {
              ...pkg,
              status,
              rejectionReason: status === 'rejected' ? stored.statusNote || 'Declined' : undefined,
            };
          })
      );
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const reviewId = new URLSearchParams(window.location.search).get('review');
      if (!reviewId || reviewedId.current === reviewId) return;
      reviewedId.current = reviewId;

      const target = packages.find((pkg) => pkg.id === reviewId);
      if (!target) {
        showToast('That package could not be found. The current queue is unchanged.', true);
        return;
      }

      setActiveTab(target.status);
      setSelectedId(target.id);
      showToast(`Reviewing ${target.name}`);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [packages, showToast]);

  const waitingPackages = packages.filter((p) => p.status === 'waiting');
  const approvedPackages = packages.filter((p) => p.status === 'approved');
  const rejectedPackages = packages.filter((p) => p.status === 'rejected');

  const currentTabPackages =
    activeTab === 'waiting'
      ? waitingPackages
      : activeTab === 'approved'
      ? approvedPackages
      : rejectedPackages;

  const selectedPackage =
    packages.find((p) => p.id === selectedId) ||
    currentTabPackages[0] ||
    null;

  const handleApprove = (pkgId: string) => {
    const target = packages.find((p) => p.id === pkgId);
    if (!target || target.status !== 'waiting') {
      showToast('This package is no longer waiting for approval.', true);
      return;
    }
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const updated = packages.map((p) =>
      p.id === pkgId ? { ...p, status: 'approved' as const, approvedAt: `Today at ${now}` } : p
    );
    managerApi.approvePackage(pkgId);
    setPackages(updated);
    showToast(`Package for "${target?.name || 'Event'}" approved! Vendors notified.`);
    const remainingWaiting = updated.filter((p) => p.status === 'waiting');
    if (remainingWaiting.length > 0) {
      setSelectedId(remainingWaiting[0].id);
    }
  };

  const handleConfirmReject = () => {
    if (!selectedPackage || selectedPackage.status !== 'waiting') {
      showToast('This package is no longer waiting for review.', true);
      return;
    }
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const updated = packages.map((p) =>
      p.id === selectedPackage.id
        ? {
            ...p,
            status: 'rejected' as const,
            rejectionReason: rejectReason,
            rejectionDetails: rejectDetails,
            rejectedAt: `Today at ${now}`,
          }
        : p
    );
    managerApi.declinePackage(selectedPackage.id, `${rejectReason}: ${rejectDetails}`);
    setPackages(updated);
    setIsRejectModalOpen(false);
    showToast(`Package for "${selectedPackage.name}" rejected. Logged to audit log.`);
    const remainingWaiting = updated.filter((p) => p.status === 'waiting');
    if (remainingWaiting.length > 0) {
      setSelectedId(remainingWaiting[0].id);
    }
  };

  const handleReopen = (pkgId: string, pkgName: string) => {
    if (!packages.some((pkg) => pkg.id === pkgId)) {
      showToast('This package is no longer available.', true);
      return;
    }
    const updated = packages.map((p) =>
      p.id === pkgId ? { ...p, status: 'waiting' as const } : p
    );
    managerApi.setPackageStatus(pkgId, 'pending');
    setPackages(updated);
    setActiveTab('waiting');
    showToast(`Re-opened "${pkgName}" into Waiting queue.`);
  };

  const handleRemove = (pkgId: string, pkgName: string) => {
    if (!window.confirm(`Remove "${pkgName}" from package approvals?`)) return;
    managerApi.removePackage(pkgId);
    const updated = packages.filter((pkg) => pkg.id !== pkgId);
    setPackages(updated);
    if (selectedId === pkgId) setSelectedId(updated[0]?.id ?? '');
    showToast(`Removed "${pkgName}" from package approvals.`);
  };

  return (
    <div className="min-h-screen bg-[#f8faf9] flex font-sans antialiased text-slate-800">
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
            Stage 1: the client paid 20%. Approve before vendors are told the booking is confirmed.
          </p>
        </div>

        <div className="flex items-center gap-6 border-b border-gray-200 text-sm pt-2">
          <button
            type="button"
            onClick={() => {
              setActiveTab('waiting');
              if (waitingPackages.length > 0) setSelectedId(waitingPackages[0].id);
            }}
            className={`pb-3 font-medium transition-colors cursor-pointer relative ${
              activeTab === 'waiting'
                ? 'text-emerald-700 border-b-2 border-emerald-600 font-semibold'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Waiting ({waitingPackages.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('approved');
              if (approvedPackages.length > 0) setSelectedId(approvedPackages[0].id);
            }}
            className={`pb-3 font-medium transition-colors cursor-pointer relative ${
              activeTab === 'approved'
                ? 'text-emerald-700 border-b-2 border-emerald-600 font-semibold'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Approved {approvedPackages.length > 0 && `(${approvedPackages.length})`}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('rejected');
              if (rejectedPackages.length > 0) setSelectedId(rejectedPackages[0].id);
            }}
            className={`pb-3 font-medium transition-colors cursor-pointer relative ${
              activeTab === 'rejected'
                ? 'text-emerald-700 border-b-2 border-emerald-600 font-semibold'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Rejected (log) {rejectedPackages.length > 0 && `(${rejectedPackages.length})`}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <PackageListTable
            packages={currentTabPackages}
            activeTab={activeTab}
            selectedId={selectedPackage?.id}
            onSelectPackage={setSelectedId}
            onReviewPackage={(pkg) => showToast(`Reviewing ${pkg.name}`)}
          />

          <PackageDetailPanel
            selectedPackage={selectedPackage}
            onApprove={handleApprove}
            onOpenRejectModal={() => setIsRejectModalOpen(true)}
            onReopen={handleReopen}
            onRemove={handleRemove}
          />
        </div>
      </main>

      <RejectPackageModal
        isOpen={isRejectModalOpen && Boolean(selectedPackage)}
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