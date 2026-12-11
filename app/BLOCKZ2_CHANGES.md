# BlockZ II — نسخهٔ توسعه‌یافته

اجرا: `npm install` سپس `npm run dev` (یا `npm run build`).
تست بدون مرورگر: `npm run headless -- shots|fuzz|perf|bot` (اسکرین‌شات چیدمان، شبیه‌سازی طولانی، بنچمارک، ربات بالانس).

## نقاط تنظیم سختی (src/game/data.ts)
- `waveScale()` رشد جان/سرعت/آسیب زامبی‌ها  ·  `waveSize()` تعداد زامبی هر موج
- `DIFFICULTIES` ضرایب عادی/سخت/کابوس  ·  `BOSSES[].hp / damage / attacks`
- ضرایب بازسازی جان: `regenRate()` و `medkitPower()` در game.ts، قیمت درمان `healCost()`

## بستهٔ نهایی روی پلتفرم‌ها
خروجی وب است (Vite). پیشنهاد: ویندوز با Tauri/Electron، اندروید و iOS با Capacitor (`npx cap add android ios`).
safe-area (ناچ) و viewport-fit=cover از قبل آماده است؛ لرزش با `navigator.vibrate` (روی iOS کار نمی‌کند).
