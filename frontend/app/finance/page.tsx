import { Sidebar } from '../../components/navigation/sidebar';

export default function FinancePage() {
  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-800">
      <Sidebar />
      <main className="flex-1 p-6 md:p-8 lg:p-10">
        <div className="mx-auto max-w-7xl">
          <h1 className="font-serif text-3xl font-bold tracking-tight text-slate-900">
            Finance
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            The Finance workspace is ready for its upcoming dashboard.
          </p>
        </div>
      </main>
    </div>
  );
}
