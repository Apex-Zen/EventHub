export interface PackageVendor {
  id: string;
  name: string;
  category: string;
  image: string;
  serviceId: string;
  services: Array<{ id: string; name: string; basePrice: number }>;
  quantityDisplay: string;
  price: number;
}

