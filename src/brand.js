// One place to rename or recolour the brand. The 3D liveries read from here too.
export const BRAND = {
  name: 'Bhejo',
  wordmark: 'bhejo',
  domain: 'bhejo.in',
  city: 'Bengaluru',
  // Where bookings go. With a WhatsApp business number (country code and number, digits only, like 919876543210)
  // the booking opens as a WhatsApp message to it; left empty, it opens as an email to hello@ the domain.
  whatsapp: '',
  // The app's store pages. Until they are filled in, Google Play opens the web app at /app/ and the App Store
  // button opens the App Store home page.
  apps: {
    android: '', // e.g. https://play.google.com/store/apps/details?id=in.bhejo.app
    ios: '', // e.g. https://apps.apple.com/in/app/bhejo/id0000000000
  },
  accent: '#e03a12',
  font: '"Archivo Variable", "Helvetica Neue", Arial, sans-serif',
};
