'use client';

import React, { useState, useEffect } from 'react';
import { Sidebar } from '@/components/admin/navigation/sidebar';
import { DashboardHeader } from '@/components/admin/manager/DashboardHeader';
import { KpiSummaryGrid } from '@/components/admin/manager/KpiSummaryGrid';
import { PackageApprovalQueue } from '@/components/admin/manager/PackageApprovalQueue';
import { TodayEventsCard } from '@/components/admin/manager/TodayEventsCard';
import { AlertsCard } from '@/components/admin/manager/AlertsCard';
import { CommissionCard } from '@/components/admin/manager/CommissionCard';
import type {
  AlertItem,
  CommissionStats,
  KpiMetrics,
  PackageItem,
  TodayEventItem,
} from '@/services/managerApi';
import {
  getEventManagerAlerts,
  getEventManagerDashboard,
} from '@/services/eventManagerDashboardApi';

const EMPTY_KPIS: KpiMetrics = {
  liveEvents: { count: 0, subtext: 'in progress' },
  packagesToApprove: { count: 0, subtext: 'pending review' },
  vendorsToVerify: { count: 0, subtext: 'awaiting verification' },
  openDisputes: { count: 0, subtext: 'awaiting resolution' },
};

const UNAVAILABLE_COMMISSION: CommissionStats = {
  grossBookings: 'Not available',
  commission: 'Not available',
  paidOutVendors: 'Not available',
  heldInEscrow: 'Not available',
  commissionRateText: 'Commission (not available)',
};

export default function EventManagerDashboardPage() {
  const [metrics, setMetrics] = useState<KpiMetrics>(EMPTY_KPIS);
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [todayEvents, setTodayEvents] = useState<TodayEventItem[]>([]);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [commissionStats, setCommissionStats] = useState<CommissionStats>(UNAVAILABLE_COMMISSION);
  const [managerName, setManagerName] = useState('');
  const [dateLabel, setDateLabel] = useState('');
  const [eventsThisWeek, setEventsThisWeek] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [dashboardLoaded, setDashboardLoaded] = useState(false);
  const [alertsLoaded, setAlertsLoaded] = useState(false);
  const [dashboardError, setDashboardError] = useState('');
  const [alertsError, setAlertsError] = useState('');

  const refreshDashboardState = async () => {
    setIsLoading(true);
    setDashboardError('');
    setAlertsError('');
    const [dashboardResult, alertsResult] = await Promise.allSettled([
      getEventManagerDashboard(),
      getEventManagerAlerts(),
    ] as const);

    if (dashboardResult.status === 'fulfilled') {
      const data = dashboardResult.value;
      setManagerName(data.managerName);
      setDateLabel(data.dateLabel);
      setEventsThisWeek(data.eventsThisWeek);
      setMetrics(data.metrics);
      setPackages(data.packages);
      setTodayEvents(data.todayEvents);
      setCommissionStats(data.commissionStats);
      setDashboardLoaded(true);
    } else {
      setDashboardError('Dashboard data could not be loaded. Please try again.');
    }

    if (alertsResult.status === 'fulfilled') {
      setAlerts(alertsResult.value);
      setAlertsLoaded(true);
    } else {
      setAlertsError('Alerts could not be loaded. Please try again.');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => void refreshDashboardState());
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 flex font-sans antialiased">
      <Sidebar />

      <main className="flex-1 p-5 md:p-8 lg:p-10 max-w-7xl mx-auto space-y-6">
        <DashboardHeader
          managerName={managerName || undefined}
          dateLabel={dateLabel || undefined}
          eventsThisWeek={eventsThisWeek}
        />

        {(isLoading || dashboardError || alertsError) && (
          <div
            className={`text-sm ${dashboardError || alertsError ? 'text-rose-700' : 'text-slate-500'}`}
            role={dashboardError || alertsError ? 'alert' : 'status'}
          >
            {dashboardError || alertsError || 'Loading dashboard data…'}
          </div>
        )}

        <KpiSummaryGrid
          metrics={metrics}
          onFilterClick={() => void refreshDashboardState()}
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-6">
            <PackageApprovalQueue
              packages={packages}
              loaded={dashboardLoaded}
              onPackageUpdated={() => void refreshDashboardState()}
            />
            <AlertsCard
              alerts={alerts}
              loaded={alertsLoaded}
              onAlertUpdated={() => void refreshDashboardState()}
            />
          </div>

          <div className="lg:col-span-5 space-y-6">
            <TodayEventsCard events={todayEvents} loaded={dashboardLoaded} />
            <CommissionCard stats={commissionStats} />
          </div>
        </div>
      </main>
    </div>
  );
}
