// Phones get a light landing page and a notice instead of the studio; tablets and computers get the
// full site. Decided from the User-Agent in the middleware, so the full landing never ships to a
// phone and the light one never ships to a desktop with a narrow window.
//
// Tablets are excluded first: an iPad in its default (desktop) mode reports as a Mac, an iPad in
// mobile mode says "iPad", and Android tablets omit "Mobile" (Firefox says "Tablet").

const TABLET = /iPad|Tablet|PlayBook|Kindle|Silk/i;
const PHONE = /iPhone|iPod|Android.+Mobile|Windows Phone|BlackBerry|Opera Mini|IEMobile|Mobi/i;

export function isPhoneUserAgent(ua: string | null | undefined): boolean {
  if (!ua) return false;
  if (TABLET.test(ua)) return false;
  return PHONE.test(ua);
}
