'use client';

import React, { useState, useEffect } from 'react';
import { Sidebar } from '@/components/admin/navigation/sidebar';
import { DashboardHeader } from '@/components/admin/manager/DashboardHeader';
import { KpiSummaryGrid } from '@/components/admin/manager/KpiSummaryGrid';
import { PackageApprovalQueue } from '@/components/admin/manager/PackageApprovalQueue';
import { TodayEventsCard } from '@/components/admin/manager/TodayEventsCard';
import { AlertsCard } from '@/components/admin/manager/AlertsCard';
import { CommissionCard } from '@/components/admin/manager/CommissionCard';
import {
  managerApi,
  INITIAL_COMMISSION,
  INITIAL_PACKAGES,
  INITIAL_TODAY_EVENTS,
  KpiMetrics,
  PackageItem,
  TodayEventItem,
  AlertItem,
  CommissionStats,
} from '@/services/managerApi';
import {
  getEventManagerAlerts,
  getEventManagerMetrics,
} from '@/services/eventManagerDashboardApi';

const EMPTY_KPIS: KpiMetrics = {
  liveEvents: { count: 0, subtext: 'in progress' },
  packagesToApprove: { count: 0, subtext: 'pending review' },
  vendorsToVerify: { count: 0, subtext: 'awaiting verification' },
  openDisputes: { count: 0, subtext: 'awaiting resolution' },
};

export default function EventManagerDashboardPage() {
  const [metrics, setMetrics] = useState<KpiMetrics>(EMPTY_KPIS);
  const [packages, setPackages] = useState<PackageItem[]>(INITIAL_PACKAGES);
  const [todayEvents, setTodayEvents] = useState<TodayEventItem[]>(INITIAL_TODAY_EVENTS);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [loadError, setLoadError] = useState('');
  const [commissionStats] = useState<CommissionStats>(INITIAL_COMMISSION);

  const refreshDashboardState = async () => {
    setPackages(managerApi.getPackageQueue());
    setTodayEvents(managerApi.getTodayEvents());

    const [metricsResult, alertsResult] = await Promise.allSettled([
      getEventManagerMetrics(),
      getEventManagerAlerts(),
    ] as const);

    const failures: string[] = [];
    if (metricsResult.status === 'fulfilled') {
      setMetrics(metricsResult.value);
    } else {
      failures.push('dashboard metrics');
    }

    if (alertsResult.status === 'fulfilled') {
      setAlerts(alertsResult.value);
    } else {
      failures.push('alerts');
    }
    const failure = [metricsResult, alertsResult].find(result => result.status === 'rejected');
    setLoadError(failure ? `Could not load ${failures.join(' and ')}. ${failure.reason instanceof Error ? failure.reason.message : 'Please try again.'}` : '');
  };

  useEffect(() => {
    const frame = window.requestAnimationFrame(refreshDashboardState);
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 flex font-sans antialiased">
      {/* 1. Left Navigation Sidebar */}
      <Sidebar />

      {/* 2. Main Dashboard Content Area */}
      <main className="flex-1 p-5 md:p-8 lg:p-10 max-w-7xl mx-auto space-y-6">
        {/* Top Header */}
        <DashboardHeader />
        {loadError && (
          <div role="alert" className="rounded border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            {loadError}{' '}
            <button className="underline" onClick={refreshDashboardState}>Retry</button>{' '}
            <a className="underline" href="/login">Sign in</a>
          </div>
        )}

        {/* 4 KPI Summary Grid */}
        <KpiSummaryGrid
          metrics={metrics}
          onFilterClick={() => refreshDashboardState()}
        />

        {/* Main 2-Column Content Grid matching UI Wireframe Screenshot */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column (Approx 60% Width / 7 Cols) */}
          <div className="lg:col-span-7 space-y-6">
            {/* Package Approval Queue */}
            <PackageApprovalQueue
              packages={packages}
              onPackageUpdated={refreshDashboardState}
            />

            {/* Alerts Card */}
            <AlertsCard
              alerts={alerts}
              onAlertUpdated={refreshDashboardState}
            />
          </div>

          {/* Right Column (Approx 40% Width / 5 Cols) */}
          <div className="lg:col-span-5 space-y-6">
            {/* Today's Events */}
            <TodayEventsCard events={todayEvents} />

            {/* Commission This Month */}
            <CommissionCard stats={commissionStats} />
          </div>
        </div>
      </main>
    </div>
  );
}
