import { createBrowserStore, isPhotoUrl, isRecord, isText } from '../browser-store';

const initialProfile = {
  form: {
    businessName: 'Lens & Light Studio',
    contactName: 'Demo Vendor',
    category: 'Photography',
    district: 'Colombo',
    age: '34',
    description:
      'Wedding and event photography since 2014. Two photographers, drone coverage on request, edited album in four weeks. Based in Nugegoda, travel anywhere in the Western Province.',
  },
  photoUrl: '/vendor-images/studioprofile.jpg',
};

export const profileStore = createBrowserStore('profile', initialProfile, (value): value is typeof initialProfile =>
  isRecord(value) && isPhotoUrl(value.photoUrl) && isRecord(value.form) &&
  isText(value.form.businessName, 120) && isText(value.form.contactName, 120) &&
  isText(value.form.category, 80) && isText(value.form.district, 80) &&
  typeof value.form.age === 'string' && /^(?:1[89]|[2-7]\d|80)$/.test(value.form.age) &&
  isText(value.form.description, 600),
{ memoryOnly: true });
