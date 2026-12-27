# Ko‘zgu VMS

Bir nechta tarmoq kameralarini yagona oynada kuzatish, arxivni qayta ko‘rish, AI yordamida kadr qidirish va rangli Excel nazorat hisobotini yuklab olish tizimi.

## Asosiy imkoniyatlar
- **Jonli kuzatuv**: `1×1`, `2×2`, `3×3`, `1+5` kamera panjaralari, PTZ boshqaruv, real RTSP oqimlar (`go2rtc` orqali MP4/MJPEG)
- **Arxiv va AI qidiruv**: 24 soatlik vaqt chizig‘i, yuklangan fayllar hamda real RTSP kameralardan kadr olib Gemini asosida qidirish
- **AI boshqaruv markazi**: Interfeys orqali bir nechta Gemini API kalitini ulash, avtomatik zaxira almashish (failover), model, kunlik/daqiqalik limitlar, jonli test va so‘rovlar jurnali
- **Hodisalar jurnali**: Filtrlash, tasdiqlash va CSV eksport
- **Real LAN va NVR tekshiruvi**: Lokal tarmoq kartalarini aniqlash, RFC1918 TCP port skaneri, avtomatik `go2rtc.yaml` sinxronizatsiyasi va `mediamtx.yml` eksporti
- **Rangli Excel hisobot**: Kameralar holati va tarmoqlar xulosasi bilan `.xlsx` eksport
- **To‘liq ochiq manba (MIT)**: Login va parolsiz darhol ochiladi; xohlasangiz `.env` da `KOZGU_REQUIRE_AUTH=true` orqali login/RBAC himoyasini yoqishingiz mumkin
- **Windows `.exe` va USB Portable**: Desktop va flesh-xotiradan ishlatish uchun tayyor `electron/` sozlamalari

## Talablar
- **Node.js** 20+ (tavsiya: Node 22 LTS)
- **npm** 10+

## Lokal ishga tushirish

1. Paketlarni o‘rnating:
   ```bash
   npm install
   ```

2. `.env.example` faylidan nusxa olib `.env` yarating:
   ```bash
   copy .env.example .env
   ```
   (Linux/macOS da: `cp .env.example .env`)

   Ixtiyoriy o‘zgaruvchilar:
   - `GEMINI_API_KEY` — AI kadr qidiruvi uchun (qolgan barcha bo‘limlar API kalitsiz ham ishlaydi)
   - `KOZGU_REQUIRE_AUTH` — `false` (standart, ochiq rejim) yoki `true` (login/parol oynasini yoqish)
   - `KOZGU_DATA_DIR` / `KOZGU_BACKUP_DIR` — baza va `D:\KozguVMS_Kritik` zaxira papkalari

3. Ishlab chiqish rejimida ishga tushiring:
   ```bash
   npm run dev
   ```
   Brauzerda oching: `http://localhost:3000`

4. Ishlab chiqarish (production) yig‘ish va ishga tushirish:
   ```bash
   npm run build
   npm start
   ```

## Windows `.exe` va Real CCTV/NVR
Batafsil qo‘llanma uchun [`WINDOWS_EXE_QOLLANMA.md`](./WINDOWS_EXE_QOLLANMA.md) faylini o‘qing (`build-exe.bat`, `start-with-gateway.bat`, `go2rtc.yaml`, `mediamtx.yml`).

## Tekshirish
```bash
npm run lint
npm run build
```
