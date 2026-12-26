import { notFound } from 'next/navigation';
import { requireUuid } from '@/lib/server/validation';
import PackageRequestDetail from '../request-detail';

export default async function VendorPackageRequestPage({ params }: { params: Promise<{ requestId: string }> }) {
  const { requestId } = await params;
  try {
    requireUuid(requestId, 'requestId');
  } catch {
    notFound();
  }
  return <PackageRequestDetail requestId={requestId.toLowerCase()} />;
}
