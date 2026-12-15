export const DEFAULT_SITE_URL = 'https://cosmopolitanclinic.et';

export const CLINIC_SITE_NAME = 'Cosmopolitan Internal Medicine Speciality Clinic';
export const OG_IMAGE_PATH = '/og-image.jpg';
export const OG_IMAGE_WIDTH = '1200';
export const OG_IMAGE_HEIGHT = '630';
export const OG_IMAGE_ALT =
  'Cosmopolitan Internal Medicine Speciality Clinic — Health for you and your family in Addis Ababa';

export function getSiteUrl(override) {
  const raw =
    override ||
    (typeof process !== 'undefined'
      ? process.env?.SITE_URL || process.env?.PUBLIC_SITE_URL
      : '') ||
    DEFAULT_SITE_URL;
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  return trimmed || DEFAULT_SITE_URL;
}

export const PAGE_META_BY_PATH = {
  '/': {
    title: 'Cosmopolitan Internal Medicine Speciality Clinic | Addis Ababa',
    description:
      'Open 24/7 in Kirkos, Addis Ababa. Diagnostic laboratory, internal medicine specialists, and Wafid & Bahrain LMRA visa medical exams.',
    ogTitle: 'Cosmopolitan Internal Medicine Speciality Clinic | Addis Ababa',
    ogDescription:
      'Health for you and your family. Open 24/7 diagnostic lab, internal medicine specialists, and Wafid / Bahrain LMRA visa medical exams in Addis Ababa.',
  },
  '/about': {
    title: 'About Our Doctors & Specialists | Cosmopolitan Clinic',
    description:
      'Meet our internal medicine consultants, sub-specialty clinics (Cardiology, Diabetes, Renal, Hematology, Neurology), and clinic leadership in Addis Ababa.',
    ogTitle: 'Doctors & Specialist Clinics | Cosmopolitan Clinic Addis Ababa',
    ogDescription:
      'Consultant internists and 7 medical sub-specialties dedicated to evidence-based adult and diagnostic care near St. Michael Church, Kirkos.',
  },
  '/services': {
    title: 'Clinical Services & Visa Medicals | Cosmopolitan Clinic',
    description:
      'Diagnostic laboratory, internal medicine consultations, ultrasound imaging, and authorized Wafid (GCC) & Bahrain LMRA visa medical examinations.',
    ogTitle: 'Diagnostic Lab, Internal Medicine & Wafid Visa Medicals',
    ogDescription:
      'Same-day laboratory diagnostics, internal medicine care, and approved GCC Wafid & Kingdom of Bahrain LMRA visa medical screening.',
  },
  '/booking': {
    title: 'Book an Appointment Online | Cosmopolitan Clinic Addis Ababa',
    description:
      'Schedule your internal medicine consultation, diagnostic lab test, or Wafid visa medical exam online with instant confirmation.',
    ogTitle: 'Book Your Clinic Appointment | Cosmopolitan Clinic',
    ogDescription:
      'Choose a clinical service, date, and open time slot online in English, Amharic, or Afaan Oromoo for instant confirmation.',
  },
  '/manage-booking': {
    title: 'Manage or Reschedule Booking | Cosmopolitan Clinic',
    description:
      'View your confirmed Cosmopolitan Clinic appointment details, reschedule your visit time, or cancel within clinic guidelines.',
    ogTitle: 'Manage Your Appointment | Cosmopolitan Clinic Addis Ababa',
    ogDescription:
      'Check your assigned physician, date, and time or reschedule your appointment online with your booking reference.',
  },
  '/contact': {
    title: 'Contact & 24/7 Directions | Cosmopolitan Clinic Addis Ababa',
    description:
      'Open 24/7 in Bulgaria area next to St. Michael Church, Kirkos, Addis Ababa. Call +251 91 127 7655 or message @cosmopolitanmedical on Telegram.',
    ogTitle: 'Visit or Contact Cosmopolitan Clinic (Open 24/7)',
    ogDescription:
      'Bulgaria area next to St. Michael Church, Kirkos Sub-city, Addis Ababa. Call +251 91 127 7655 or book via Telegram @cosmopolitanmedical.',
  },
  '/mini-app': {
    title: 'Book via Telegram Mini App | Cosmopolitan Clinic',
    description:
      'Fast trilingual appointment booking and visit management for Cosmopolitan Internal Medicine Speciality Clinic inside Telegram.',
    ogTitle: 'Cosmopolitan Clinic — Telegram Booking',
    ogDescription:
      'Schedule consultations, lab visits, and Wafid visa medical exams directly from Telegram with instant confirmation.',
  },
};

export const PRERENDER_ROUTES = Object.keys(PAGE_META_BY_PATH);

function escapeHtmlAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function upsertMetaTag(html, attrName, attrValue, content) {
  const safeContent = escapeHtmlAttr(content);
  const tag = `<meta ${attrName}="${attrValue}" content="${safeContent}" />`;
  const regex = new RegExp(
    `<meta\\s+${attrName}=["']${attrValue}["'][^>]*\\/?>`,
    'i',
  );
  if (regex.test(html)) {
    return html.replace(regex, tag);
  }
  return html.replace('</head>', `    ${tag}\n  </head>`);
}

function upsertCanonicalLink(html, href) {
  const safeHref = escapeHtmlAttr(href);
  const tag = `<link rel="canonical" href="${safeHref}" />`;
  const regex = /<link\s+rel=["']canonical["'][^>]*\/?>/i;
  if (regex.test(html)) {
    return html.replace(regex, tag);
  }
  return html.replace('</head>', `    ${tag}\n  </head>`);
}

export function normalizeRoutePath(rawUrl) {
  const pathname = String(rawUrl || '/').split('?')[0].split('#')[0];
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return pathname.slice(0, -1);
  }
  return pathname || '/';
}

export function applyPageMetaTags(html, rawUrl, siteUrlOverride) {
  const routePath = normalizeRoutePath(rawUrl);
  const meta = PAGE_META_BY_PATH[routePath] || PAGE_META_BY_PATH['/'];
  const siteUrl = getSiteUrl(siteUrlOverride);
  const pageUrl = routePath === '/' ? `${siteUrl}/` : `${siteUrl}${routePath}`;
  const ogImageUrl = `${siteUrl}${OG_IMAGE_PATH}`;

  let result = html.replace(
    /<title>[\s\S]*?<\/title>/i,
    `<title>${escapeHtmlText(meta.title)}</title>`,
  );

  result = upsertMetaTag(result, 'name', 'description', meta.description);
  result = upsertMetaTag(result, 'property', 'og:type', 'website');
  result = upsertMetaTag(result, 'property', 'og:site_name', CLINIC_SITE_NAME);
  result = upsertMetaTag(result, 'property', 'og:title', meta.ogTitle);
  result = upsertMetaTag(result, 'property', 'og:description', meta.ogDescription);
  result = upsertMetaTag(result, 'property', 'og:url', pageUrl);
  result = upsertMetaTag(result, 'property', 'og:image', ogImageUrl);
  result = upsertMetaTag(result, 'property', 'og:image:width', OG_IMAGE_WIDTH);
  result = upsertMetaTag(result, 'property', 'og:image:height', OG_IMAGE_HEIGHT);
  result = upsertMetaTag(result, 'property', 'og:image:alt', OG_IMAGE_ALT);
  result = upsertMetaTag(result, 'name', 'twitter:card', 'summary_large_image');
  result = upsertMetaTag(result, 'name', 'twitter:title', meta.ogTitle);
  result = upsertMetaTag(result, 'name', 'twitter:description', meta.ogDescription);
  result = upsertMetaTag(result, 'name', 'twitter:image', ogImageUrl);
  result = upsertCanonicalLink(result, pageUrl);

  return result;
}
