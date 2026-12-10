import { notFound } from 'next/navigation';
import PackageRequestDetail from '../request-detail';
import { initialPackageRequests } from '../request-data';

export function generateStaticParams() {
  return initialPackageRequests.map((request) => ({ requestId: request.id }));
}

export default async function VendorPackageRequestPage({ params }: { params: Promise<{ requestId: string }> }) {
  const { requestId } = await params;
  const request = initialPackageRequests.find((entry) => entry.id === requestId);

  if (!request) notFound();

  return <PackageRequestDetail initialRequest={request} />;
}
