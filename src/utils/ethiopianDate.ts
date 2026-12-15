const ETHIOPIAN_EPOCH = 1724221; // JDN of Meskerem 1, 1 E.C.

const ETHIOPIAN_MONTHS_EN = [
  'Meskerem',
  'Tikimt',
  'Hidar',
  'Tahsas',
  'Tir',
  'Yekatit',
  'Megabit',
  'Miazia',
  'Ginbot',
  'Sene',
  'Hamle',
  'Nehase',
  'Pagume',
];

const ETHIOPIAN_MONTHS_AM = [
  'መስከረም',
  'ጥቅምት',
  'ኅዳር',
  'ታኅሣሥ',
  'ጥር',
  'የካቲት',
  'መጋቢት',
  'ሚያዝያ',
  'ግንቦት',
  'ሰኔ',
  'ሐምሌ',
  'ነሐሴ',
  'ጳጉሜ',
];

export interface EthiopianDateInfo {
  year: number;
  month: number;
  day: number;
  month_name_en: string;
  month_name_am: string;
  display_en: string;
  display_am: string;
}

export function toEthiopianDate(dateIso: string): EthiopianDateInfo | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return null;
  const [y, m, d] = dateIso.split('-').map((n) => parseInt(n, 10));
  const a = Math.floor((14 - m) / 12);
  const yAdj = y + 4800 - a;
  const mAdj = m + 12 * a - 3;
  const jdn =
    d +
    Math.floor((153 * mAdj + 2) / 5) +
    365 * yAdj +
    Math.floor(yAdj / 4) -
    Math.floor(yAdj / 100) +
    Math.floor(yAdj / 400) -
    32045;

  const etYear = Math.floor((4 * (jdn - ETHIOPIAN_EPOCH) + 1463) / 1461);
  const yearStartJdn = ETHIOPIAN_EPOCH + 365 * (etYear - 1) + Math.floor(etYear / 4);
  const dayOfYear = jdn - yearStartJdn;
  const etMonth = Math.floor(dayOfYear / 30) + 1;
  const etDay = (dayOfYear % 30) + 1;
  const idx = Math.max(0, Math.min(etMonth - 1, ETHIOPIAN_MONTHS_EN.length - 1));

  return {
    year: etYear,
    month: etMonth,
    day: etDay,
    month_name_en: ETHIOPIAN_MONTHS_EN[idx],
    month_name_am: ETHIOPIAN_MONTHS_AM[idx],
    display_en: `${ETHIOPIAN_MONTHS_EN[idx]} ${etDay}, ${etYear} E.C.`,
    display_am: `${ETHIOPIAN_MONTHS_AM[idx]} ${etDay}፣ ${etYear} ዓ.ም.`,
  };
}
