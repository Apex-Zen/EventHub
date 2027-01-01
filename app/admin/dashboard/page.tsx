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
  KpiMetrics,
  PackageItem,
  AlertItem,
  CommissionStats,
} from '@/services/managerApi';
import {
  EventManagerTodayEvent,
  getEventManagerActivity,
  getEventManagerAlerts,
  getEventManagerCommission,
  getEventManagerMetrics,
  getEventManagerName,
  getEventManagerPackages,
} from '@/services/eventManagerDashboardApi';

export default function EventManagerDashboardPage() {
  const [managerName, setManagerName] = useState<string>();
  const [metrics, setMetrics] = useState<KpiMetrics | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [todayEvents, setTodayEvents] = useState<EventManagerTodayEvent[]>([]);
  const [dateLabel, setDateLabel] = useState<string>();
  const [eventsThisWeek, setEventsThisWeek] = useState<number>();
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [commissionStats, setCommissionStats] = useState<CommissionStats | null>(null);
  const [commissionLoading, setCommissionLoading] = useState(true);
  const [commissionError, setCommissionError] = useState<string>();

  const refreshDashboardState = async () => {
    setMetricsLoading(true);
    setCommissionLoading(true);
    setCommissionError(undefined);

    const [metricsResult, alertsResult, nameResult, packagesResult, activityResult, financeResult] = await Promise.allSettled([
      getEventManagerMetrics(),
      getEventManagerAlerts(),
      getEventManagerName(),
      getEventManagerPackages(),
      getEventManagerActivity(),
      getEventManagerCommission(),
    ] as const);

    if (nameResult.status === 'fulfilled') {
      setManagerName(nameResult.value);
    } else {
      console.error('Failed to load the Event Manager profile.', nameResult.reason);
    }

    if (metricsResult.status === 'fulfilled') {
      setMetrics(metricsResult.value);
    } else {
      setMetrics(null);
      console.error('Failed to load Event Manager dashboard metrics.', metricsResult.reason);
    }
    setMetricsLoading(false);

    if (alertsResult.status === 'fulfilled') {
      setAlerts(alertsResult.value);
    } else {
      console.error('Failed to load Event Manager alerts.', alertsResult.reason);
    }

    if (packagesResult.status === 'fulfilled') {
      setPackages(packagesResult.value);
    } else {
      console.error('Failed to load Event Manager package queue.', packagesResult.reason);
    }

    if (activityResult.status === 'fulfilled') {
      setTodayEvents(activityResult.value.todayEvents);
      setDateLabel(activityResult.value.dateLabel);
      setEventsThisWeek(activityResult.value.eventsThisWeek);
    } else {
      setTodayEvents([]);
      setDateLabel(undefined);
      setEventsThisWeek(undefined);
      console.error('Failed to load Event Manager event activity.', activityResult.reason);
    }

    if (financeResult.status === 'fulfilled') {
      setCommissionStats(financeResult.value);
    } else {
      setCommissionStats(null);
      setCommissionError('Finance summary is unavailable.');
      console.error('Failed to load Event Manager finance summary.', financeResult.reason);
    }
    setCommissionLoading(false);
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
        <DashboardHeader
          managerName={managerName}
          dateLabel={dateLabel}
          eventsThisWeek={eventsThisWeek}
        />

        {/* 4 KPI Summary Grid */}
        <KpiSummaryGrid
          metrics={metrics}
          loading={metricsLoading}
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
            <CommissionCard
              stats={commissionStats}
              loading={commissionLoading}
              error={commissionError}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
