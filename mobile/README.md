# تطبيق لَمّة للموبايل (Android و iOS)

تطبيق واحد للعميل والمندوب، مبني بـ React Native و Expo (SDK 58). بيفتح على حسب نوع الحساب:
- **العميل:** الرئيسية والبانرات والعروض، البحث، المطعم والمنيو بالإضافات وملاحظة لكل صنف، السلة (جدولة، بقشيش، نقاط، كوبون، كاش/محفظة/كارت/محفظة موبايل)، تتبع الطلب لحظة بلحظة على الخريطة، كود التسليم، التقييم وتقييم المندوب، الإبلاغ عن مشكلة، العناوين بدبوس على الخريطة، المحفظة، النقاط والدعوات، الإشعارات.
- **المندوب:** بدء/إنهاء الوردية، عرض الطلب الجديد بعداد وقبول/اعتذار، الاتجاهات بخرائط جوجل/أبل، الاتصال بالمطعم والعميل، كود التسليم، الأرباح والكاش، و**مشاركة الموقع في الخلفية** حتى لو التطبيق مقفول.

كل حاجة فيه مجانية: الخرائط OpenStreetMap من غير مفتاح جوجل، والعناوين بتتملى من الـ geocoder بتاع الموبايل نفسه، والإشعارات عن طريق خدمة Expo Push المجانية.

## التشغيل على موبايلك (للتجربة)

1. شغّل الباك إند (`dotnet run`) وخليه يسمع على كل الشبكة:
   ```cmd
   cd backend\src\Lamma.Api
   dotnet run --urls http://0.0.0.0:5001
   ```
2. اعرف IP جهازك على الواي فاي (`ipconfig` على ويندوز)، وانسخ `.env.example` لـ `.env` وحط الـ IP:
   ```
   EXPO_PUBLIC_API_URL=http://192.168.1.10:5001/api/v1
   ```
3. ثبّت وشغّل:
   ```cmd
   cd mobile
   npm install
   npx expo start
   ```
4. نزّل تطبيق **Expo Go** على الموبايل وامسح الـ QR اللي ظهر. الموبايل والكمبيوتر لازم يكونوا على نفس الواي فاي.

حسابات التجربة: سجّل برقمك (الكود بيظهر على الشاشة في بيئة التطوير)، أو «البريد وكلمة السر» بـ `courier@lamma.local` / `Lamma@12345` عشان تشوف شاشة المندوب.

> **Expo Go للتجربة السريعة بس.** الموقع في الخلفية للمندوب والإشعارات محتاجين «development build» (الخطوة الجاية). باقي التطبيق كله شغال في Expo Go.

## نسخة كاملة (Development build) — مجانية
محتاج حساب مجاني على expo.dev:
```cmd
npm install -g eas-cli
eas login
eas init                      :: بيحط projectId في app.json (لازم للإشعارات)
eas build --profile development --platform android
```
هيطلعلك لينك APK تنزّله على الموبايل، وبعدها `npx expo start` وافتحه منه. الخطة المجانية فيها عدد بناءات شهري كافي للتطوير.

**للإشعارات على أندرويد** ارفع ملف `google-services.json` من Firebase (مجاني) في إعدادات المشروع على expo.dev → Credentials → FCM V1. على آيفون محتاج حساب Apple Developer (مدفوع من Apple).

## النشر على المتاجر
```cmd
eas build --profile production --platform android   :: AAB لجوجل بلاي
eas build --profile production --platform ios       :: محتاج حساب Apple Developer
eas submit --platform android
```
قبل النشر:
- غيّر `extra.apiUrl` و `extra.siteUrl` في `app.json` (أو `EXPO_PUBLIC_API_URL` / `EXPO_PUBLIC_SITE_URL`) لعناوين https الحقيقية.
- غيّر `android.package` و `ios.bundleIdentifier` لو عندك دومين تاني.
- سياسة جوجل بلاي بتطلب فيديو وشرح لاستخدام «الموقع في الخلفية» (للمندوبين بس). اكتب إنه بيتشارك مع العميل طول ما الطلب في الطريق ويقف بعد التسليم.
- بلاطات OpenStreetMap العامة للاستخدام الخفيف. مع ضغط كبير استخدم مزود بلاطات بخطة مجانية (MapTiler / Stadia) وغيّر الرابط في `src/components/OsmMap.jsx`.

## هيكل المشروع
```
src/app/                 الشاشات (Expo Router: كل ملف = صفحة)
  (tabs)/                الرئيسية، البحث، السلة، طلباتي، حسابي
  restaurant/[id].jsx    المطعم والمنيو
  order/[id].jsx         تتبع الطلب
  courier/index.jsx      شاشة المندوب
  login, address, addresses, wallet, rewards, notifications, favorites
src/components/          ui.jsx (أزرار، حقول، شيت...)، store.jsx، OsmMap.jsx
src/context/app.jsx      الدخول، السلة، المنطقة، التنبيهات
src/lib/                 api.js (نفس endpoints الموقع)، storage (Keychain/Keystore)، push، format، theme
src/tasks/location.js    مهمة الموقع في الخلفية
```
الواجهة عربي بالكامل ومن اليمين للشمال (`forcesRTL`)، والوضع الليلي بيتبع إعداد الموبايل.

## فحوصات
```cmd
npx eslint src
npx expo export --platform android   :: يتأكد إن التطبيق كله بيتبني
```
