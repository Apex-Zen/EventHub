import { redirect } from 'next/navigation';
import { featuredRequestId, packageRequestHref } from '../../package-requests/request-data';

export default function DashboardPackageRequestPage() {
  redirect(packageRequestHref(featuredRequestId));
}
