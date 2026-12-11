// Exact original words used to generate the bundled Persian speech.
import type { MusicSector } from "./circuitMusic";
import type { RadioBeat } from "./circuitRadio";
export const RADIO_CAPTIONS: Record<MusicSector, Record<RadioBeat, string>> = {
  "city": {
    "intro": "ارتباط شهر قطع شده. گرهٔ اول را دوباره روشن کن.",
    "brief": "یک خط برق مانده. درمانگاه یا خط تولید؟",
    "chapter2": "پیام شهر: از لبه‌ها فاصله بگیر؛ گله‌ها راه خروج را می‌برند.",
    "chapter5": "نوبت شبح شبکه است. از جناحِ باز وارد شو."
  },
  "foundry": {
    "intro": "خط کوره تنها مسیر رساندن برق به آزمایشگاه است.",
    "brief": "انرژی را به خنک‌کن‌ها بدهیم یا دستگاه پرس؟",
    "chapter2": "گرما بالا رفته؛ با فاصله از دود حرکت کن.",
    "chapter5": "قلب کوره بین دو چرخه خنک می‌شود؛ همان موقع ضربه بزن."
  },
  "lab": {
    "intro": "منشأ آلودگی همین‌جاست. شبکهٔ قرنطینه را پس بگیر.",
    "brief": "بازمانده‌ها را تخلیه کنیم یا شبکه را دوباره راه بیندازیم؟",
    "chapter2": "حسگرها نوسان دارند؛ به قطع‌کن‌های برق نزدیک شو.",
    "chapter5": "ترتیب قطع تثبیت‌کننده‌ها حملهٔ آخر را تغییر می‌دهد."
  }
};
export function radioCaption(sector: MusicSector, beat: RadioBeat): string { return RADIO_CAPTIONS[sector][beat]; }
