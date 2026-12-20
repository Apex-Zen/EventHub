import { BadgeVariant } from '@/components/client/dashboard/types';

export interface HoldVendorItem {
  id: string;
  name: string;
  subtitle: string;
  statusText: string;
  statusVariant: BadgeVariant;
}
