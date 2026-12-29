'use client';

import React from 'react';
import Link from 'next/link';
import { PackageItem } from '@/services/managerApi';
import { CheckCircle2 } from 'lucide-react';

interface PackageApprovalQueueProps {
  packages: PackageItem[];
  loaded?: boolean;
  onPackageUpdated?: () => void;
}

export const PackageApprovalQueue: React.FC<PackageApprovalQueueProps> = ({
  packages,
  loaded = true,
}) => {
  const safePackages = Array.isArray(packages)
    ? packages.filter(
        (pkg) =>
          pkg &&
          typeof pkg.id === 'string' &&
          typeof pkg.name === 'string' &&
          typeof pkg.dateStr === 'string'
      )
    : [];

  return (
    <div className="bg-white rounded-lg p-6 border border-gray-100 shadow-2xs transition-shadow duration-200 hover:shadow-md">
      {/* Card Header */}
      <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-2">
        <h2 className="font-serif text-xl font-bold text-slate-900 tracking-tight">
          Package approval queue
        </h2>
        <Link
          href="/admin/packages"
          className="text-xs font-medium text-slate-700 hover:text-emerald-700 transition-colors"
        >
          Open queue
        </Link>
      </div>

      {/* Queue List */}
      <div className="divide-y divide-gray-100">
        {loaded && safePackages.length === 0 && (
          <p className="py-5 text-sm text-slate-500">No packages are waiting for review.</p>
        )}
        {safePackages.map((pkg, index) => {
          const isPrimary = index === 0;
          const isApproved = pkg.status === 'approved';
          const isDeclined = pkg.status === 'changes_requested';

          return (
            <div
              key={pkg.id}
              className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-medium text-[15px] text-slate-900">
                    {pkg.name}
                  </h3>
                  {isApproved && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      <CheckCircle2 size={11} /> Approved
                    </span>
                  )}
                  {isDeclined && (
                    <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                      Declined
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {pkg.dateStr}
                </p>
              </div>

              <div>
                {isApproved || isDeclined ? (
                  <span className="text-xs font-medium text-slate-400 px-4 py-2 block text-center">
                    {isApproved ? 'Completed' : 'Closed'}
                  </span>
                ) : (
                  <Link
                    href={`/admin/packages?review=${encodeURIComponent(pkg.id)}`}
                    className={`inline-block text-center w-full sm:w-auto px-5 py-2 rounded text-xs font-medium transition-all ${
                      isPrimary
                        ? 'bg-green-500 text-white hover:bg-green-600 shadow-2xs'
                        : 'border border-emerald-200 text-emerald-800 hover:border-green-500 hover:text-emerald-900 bg-white'
                    }`}
                  >
                    Review
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
