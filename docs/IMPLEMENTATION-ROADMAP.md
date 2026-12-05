# Implementation roadmap

## Phase 1 — Customer ordering MVP (starter included)
- [x] React RTL storefront shell
- [x] Restaurant/product read APIs
- [x] Cart and order submission flow
- [x] Basic JWT registration/login
- [x] EF Core initial entities and seed data
- [ ] Local build, migration, and end-to-end verification on developer machine

## Phase 2 — Complete commerce workflows
- [ ] Restaurant branches, zones, addresses and category management
- [ ] Configurable delivery pricing and minimum order rules
- [ ] Order state machine, status history, cancellation rules
- [ ] Customer profile, saved addresses, reviews
- [ ] Payment gateway integration and cash reconciliation

## Phase 3 — Operations portals
- [ ] Restaurant portal: menu, availability, order acceptance, working hours
- [ ] Courier portal: shifts, assignments, pickup/drop-off, proof of delivery
- [ ] Admin portal: users, restaurants, couriers, pricing, disputes, reports
- [x] Real-time updates using SignalR

## Phase 4 — Scale and AI
- [ ] Background jobs, caching, structured logging, observability
- [ ] Refresh tokens, role/permission policies, rate limiting, audit log
- [ ] RAG document ingestion, chunking, embeddings and vector search
- [ ] AI customer support with grounded citations and safe action boundaries


## Delivered in this code iteration
- Restaurant manager accounts can be created by an Admin API endpoint.
- Restaurants can be assigned to a manager account.
- Restaurant managers can add products, update products, and soft-disable products.
- Restaurant managers and admins can view orders; status changes are validated against the order workflow.
- Orders persist a 2% platform commission, restaurant payout, and delivery revenue breakdown.
- JWT development key moved to Development-only settings; non-development startup requires a configured secret.

## Next implementation slice
1. Expand the Admin dashboard with operational reports and courier availability controls.
2. Add customer order detail and status-history endpoints.
3. Add payment provider abstraction and cash-on-delivery reconciliation.
4. Add integration tests for auth, ordering, ownership, SignalR group authorization, and order state transitions.

## المرحلة التالية المنفذة: Delivery Operations
- [x] إنشاء حسابات المندوبين بواسطة Admin.
- [x] تعيين الطلبات الجاهزة إلى مندوب محدد.
- [x] لوحة مندوب لعرض الطلبات المسندة وتحديث حالة التوصيل.
- [x] مشاركة الموقع بإذن صريح من المندوب.
- [x] Endpoint آمن للعميل لعرض حالة الطلب وآخر موقع.
- [x] SignalR للتحديث اللحظي بدل التحديث اليدوي.
- [ ] تطبيق مندوب PWA/موبايل مع Background Location وفق موافقات وسياسات الخصوصية.
- [ ] خرائط ومسارات وتقدير ETA وربط مزود خرائط.

## Delivery realtime phase

- [x] Authenticated SignalR tracking hub with per-order authorization.
- [x] Push courier location, assignment, and status updates to customer tracking clients.
- [x] Courier browser geolocation watch with throttled updates and stop-on-delivery.
- [x] Automatic load-based courier assignment (least active orders).
- [ ] Add persisted restaurant/customer coordinates and integrate a routing provider for distance and ETA.
- [ ] Add background-capable courier mobile/PWA experience, push notifications, and operational location-consent/retention policies.


## Maps, routing and geo-dispatch
- [x] Persist optional restaurant coordinates.
- [x] Persist optional customer delivery coordinates on orders.
- [x] Capture customer coordinates only after explicit browser permission.
- [x] Render courier, destination and optional restaurant pins with OpenStreetMap.
- [x] Request road route, distance and estimated duration from OSRM when both endpoints exist.
- [x] Auto-assign by least active workload, then nearest recent courier location when available.
- [ ] Replace public routing endpoint with a self-hosted routing service or commercial SLA provider before production.
- [ ] Add geofence validation, courier availability controls and stale-location monitoring.
- [ ] Add real traffic ETA and delivery-zone pricing.


## المرحلة المالية – مكتملة مبدئيًا
- لوحة إدارة مركزية `/admin`.
- ملخص الطلبات المسلّمة وعمولة المنصة ورسوم التوصيل ومستحقات المطاعم.
- سجل تسويات موحد للمطاعم والمندوبين مع حالة Pending/Paid ومرجع الدفع.
- منع تكرار تسوية النوع نفسه للطلب الواحد.
- قيمة مستحق المطعم تتحقق مقابل صافي الطلب؛ قيمة مستحق المندوب يحددها Admin يدويًا لحين اعتماد سياسة الأجور.
- لا يوجد تكامل مع بوابة دفع أو بنك في هذه المرحلة.

## Wallet and manual InstaPay funding
- Customer wallet with EGP balance and credit/debit ledger.
- Manual InstaPay funding request with transfer reference and private receipt image upload.
- Admin-only receipt review; approval credits the balance once, rejection records an admin note.
- Checkout supports Cash on Delivery and wallet debit; wallet debit and order creation share a serializable database transaction.
- Paymob, Fawry and Stripe are represented as disabled provider options only. No live gateway processing is configured.


## Marketplace upgrade (Nov 2026)
- [x] Full UI/UX redesign: design system, dark mode, mobile bottom nav, dashboards with sidebar.
- [x] Restaurant page with menu sections, popular items, in-menu search, reviews.
- [x] Saved addresses, favorites, reorder, order detail timeline, customer cancellation, ratings & restaurant replies.
- [x] Central OrderWorkflow with status history, wallet refunds on cancellation, coupon release.
- [x] Restaurant insights, menu categories, image uploads, open/close toggle, kanban order board.
- [x] Courier shifts, pickup/drop-off legs, cash-to-collect, auto location sharing.
- [x] Admin dashboard, users management, restaurant activation/featuring, coupon offers on home page.
- [x] Global error handling, rate limiting, security headers, single clean InitialCreate migration, demo seed data.

## Next
- [x] Unit tests for core rules (more integration tests still needed: order creation, wallet, hub authorization).
- [x] Paymob integration (cards + mobile wallets) with HMAC-verified webhooks and API refunds. Fawry still pending.
- [x] Restaurant opening hours & delivery zones with zone-based fees.
- [x] Product options/add-ons (sizes, extras).
- [x] Web Push notifications (VAPID, no third party). Background location still needs a native app.
- [x] Refresh tokens and audit log.


## Full feature pass (Nov 2026, phases 1–8)
- [x] Phone OTP login (SMS / WhatsApp / email fallback), rotating refresh tokens, admin permissions, audit log.
- [x] Operations automation: auto-cancel unaccepted orders, auto-dispatch with courier accept/decline, delivery code, courier fees by distance, cash handovers.
- [x] Paymob checkout + webhook + refunds; unpaid orders hidden from restaurants and auto-cancelled after 30 minutes.
- [x] Web Push (RFC 8030/8291/8292) implemented with .NET crypto, verified against an independent decryptor.
- [x] Customer: map pin address picker (OSM/Nominatim), per-item notes, scheduled orders, tips, loyalty points, referrals, issue reports, courier rating, normalized Arabic search.
- [x] Restaurant: public partner application + admin approval, team members (manager/cashier), finance page, CSV menu import.
- [x] Admin: platform settings (service fee, surge, loyalty, referral, scheduling), home banners, broadcast notifications, reports by area/hour/day/restaurant/payment/cancellation, load-more pagination.
- [x] Docker (api + nginx web + SQL Server), GitHub Actions CI, S3-compatible storage (SigV4 verified against botocore), readiness health check, xUnit tests.
- [x] Single migration `AddPhase1To8Features`, checked for multiple cascade paths.

## Still open
- [ ] Native mobile app for couriers (background location), English UI, Fawry payments.
- [ ] Integration tests against a real SQL Server (Testcontainers) for order creation, wallet and refunds.
- [ ] Self-hosted routing/geocoding for high volume.
