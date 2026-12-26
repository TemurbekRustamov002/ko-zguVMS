# Ko‘zgu VMS — Windows `.exe`, Fleshka (Portable) va Real CCTV/NVR Qo‘llanmasi

Ushbu loyiha real obyektda ishlash uchun zarur bo‘lgan barcha server qismlari va Windows `.exe` qadoqlash fayllari bilan jihozlangan.

## 1. Windows `.exe` (o‘rnatiluvchi va fleshka uchun) tayyorlash

1. Loyiha fayllarini Windows kompyuterga yuklab oling (Node.js LTS v20+ o‘rnatilgan bo‘lishi kerak).
2. Loyiha papkasidagi **`build-exe.bat`** faylini ikki marta bosing.
3. Yig‘ish tugagach, **`release/`** papkasida 2 ta tayyor fayl paydo bo‘ladi:
   - **`Kozgu VMS-1.0.0-x64.exe`** — oddiy kompyuterga o‘rnatish (Desktop yorlig‘i bilan).
   - **`Kozgu VMS-Portable-1.0.0-x64.exe`** — tashqi USB flesh-xotiradan o‘rnatmasdan ishga tushirish uchun.

### Fleshka (USB) va `D:\KozguVMS_Kritik\` qoidasi
- Portable `.exe` ishga tushganda barcha sozlamalar, foydalanuvchilar va kameralar bazasi fleshkaning o‘zidagi **`KozguVMS_Data\`** papkasida saqlanadi.
- Agar kompyuterda **`D:\`** diski mavjud bo‘lsa, kritik zaxira nusxalar, hisobotlar va muhim kadrlar avtomatik ravishda **`D:\KozguVMS_Kritik\`** papkasiga yoziladi (`backups`, `reports`, `snapshots`).

## 2. Kirish rejimi va xavfsizlik
- Standart holatda tizim **ochiq rejimda** ishlaydi (`KOZGU_REQUIRE_AUTH=false`) — dastur ochilganda login va parol so‘ralmaydi.
- Agar login va rollar himoyasini yoqmoqchi bo‘lsangiz, `.env` faylida `KOZGU_REQUIRE_AUTH=true` belgilang: shunda birinchi ochilishda **Administrator hisobini yaratish** oynasi chiqadi (`scrypt` + Bearer sessiya).
- Admin **`Sozlamalar -> Foydalanuvchilar`** bo‘limidan yangi **Operator** hisoblarini qo‘shishi yoki o‘chirishi mumkin.
- AI kadr qidiruvi uchun `GEMINI_API_KEY` muhit o‘zgaruvchisi server tomonida beriladi.

## 3. Real RTSP / Hikvision / Dahua kameralarni ulash
Brauzer `rtsp://` oqimini to‘g‘ridan-to‘g‘ri o‘qimaydi. Shuning uchun:
1. **`go2rtc.exe`** (yoki **`mediamtx.exe`**) dasturini yuklab olib, `.exe` yonidagi `resources\bin\` papkasiga (yoki loyiha papkasiga) joylashtiring.
2. Ilovadagi **`Sozlamalar -> RTSP / NVR va .exe`** bo‘limidan kameralaringiz ro‘yxati asosida tayyor **`go2rtc.yaml`** yoki **`mediamtx.yml`** faylini yuklab oling.
3. **`Kozgu VMS`** ochilganda agar `go2rtc.exe` yonida bo‘lsa, u avtomatik fon rejimida ishga tushadi.

## 4. Haqiqiy tarmoqni skanerlash (`10.143.33.x` / `10.144.33.x`)
- Windows da `.exe` ishga tushgach, **`Tarmoqlar`** bo‘limidagi **Haqiqiy tarmoq skaneri** kompyuteringizning haqiqiy Wi-Fi va Ethernet kartalarini (`10.143.33.8` kabi) ko‘rsatadi.
- Istalgan lokal diapazonni (`10.143.33.0/24` yoki router marshruti mavjud bo‘lsa `10.144.33.0/24`) skanerlab, **554 (RTSP), 8000 (Hikvision), 37777 (Dahua), 80/443** portlari ochiq kameralarni avtomatik topishingiz mumkin.
