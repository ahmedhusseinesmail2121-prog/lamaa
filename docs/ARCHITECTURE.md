# LAMMA — Architecture Notes

## Modular monolith (initial deployment)
نبدأ بـ Modular Monolith لتقليل تعقيد التشغيل، مع فصل كل نطاق وظيفي داخل Modules مستقلة. يمكن فصل أي Module إلى خدمة مستقلة مستقبلًا عند وجود داعٍ تشغيلي.

### Planned modules
- Identity: accounts, roles, JWT, sessions, permissions.
- Catalog: restaurants, branches, categories, products, availability.
- Ordering: carts, orders, order items, order state machine.
- Delivery: couriers, assignments, delivery status, location events.
- Payments: cash, payment intents, refunds, reconciliation.
- Partner: restaurant onboarding, menu management, settlements.
- Admin: operational dashboard, moderation, configuration, reports.
- Notifications: SMS/email/push and templates.
- AI: knowledge ingestion, chunking, embeddings, retrieval, grounded responses.

## Initial database entities
Users, Restaurants, Products, Orders, OrderItems. Planned entities include RestaurantBranches, Categories, Addresses, Couriers, DeliveryAssignments, OrderStatusHistory, Payments, CommissionLedger, Settlements, Reviews, RefreshTokens, KnowledgeDocuments, KnowledgeChunks.

## Commercial rules currently agreed
- Restaurant commission: 2% of eligible food subtotal (must be defined precisely in settlement policy).
- Delivery revenue is the primary revenue stream.
- Delivery fee default in demo seed: EGP 10; production pricing must be configurable by zone/distance/time.
- Courier model: couriers employed/managed by LAMMA.

## Important order workflow
Pending -> Accepted -> Preparing -> ReadyForPickup -> PickedUp -> OnTheWay -> Delivered. Cancellation/refund transitions must be policy-controlled and audited. Do not let the client directly set arbitrary status values.

## AI/RAG boundary
The AI module must not be the source of truth for prices, stock, payments, order status, or permissions. It may answer grounded FAQs and assist support agents by retrieving approved documents. Operational actions must call validated application services and require authorization.

## Delivery module
The Delivery module owns courier accounts, assignment, delivery state transitions, and courier location history. `CourierLocation` stores the latest explicit user-approved location linked to both courier and order. Customers can only retrieve tracking data for their own orders; Admin can inspect any order. The courier starts browser geolocation sharing explicitly; updates continue only while the courier page remains active, and are not background tracking.

## Live delivery tracking

The Delivery module exposes an authenticated SignalR hub at `/hubs/tracking`. Clients invoke `JoinOrderTracking(orderId)`; the hub authorizes the customer, assigned courier, or an administrator before adding the connection to an order-scoped group. The Delivery API publishes location, assignment, and delivery-status events to that group. The browser courier dashboard uses Geolocation `watchPosition`; the customer order page listens for pushed location/status changes. Only the latest location per order is persisted to bound storage growth.

Automatic assignment currently uses least-active-orders load balancing. It is deliberately not described as nearest-courier dispatch: proximity and accurate ETA require courier/restaurant/customer coordinates and a routing provider.


## Geo delivery module
`Restaurant` stores optional branch latitude/longitude. `Order` stores optional delivery destination latitude/longitude. The courier's most recent `CourierLocation` is associated with an assigned order. The customer tracking endpoint returns destination, restaurant and latest courier coordinates to the authorized customer (or Admin). The frontend renders those points with React-Leaflet. OSRM is currently used by the browser to estimate a driving route between courier and destination; it receives coordinates only, not customer names or textual addresses. For production deployments, use a self-hosted router or a contracted provider and review map tile licensing/usage policies.

Auto-dispatch first minimizes active assignments. Among couriers tied for the lowest workload, it uses the most recent location (no older than five minutes) and chooses the nearest to the restaurant when restaurant coordinates are configured. Otherwise it falls back to workload and account creation time.
