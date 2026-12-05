using Lamma.Api.Domain;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Lamma.Api.Data;

/// <summary>
/// Development-only demo data: restaurants with full menus, demo accounts for every role,
/// and two weeks of sample orders/reviews so dashboards have something to show.
/// Runs only when Seed:DemoData is true AND the database has no restaurants yet.
/// </summary>
public static class DemoDataSeeder
{
    public const string DemoPassword = "Lamma@12345";

    /// <summary>Verified Unsplash photo ids for demo dishes and restaurant covers (used to refresh older demo databases).</summary>
    private static readonly Dictionary<string, string> ProductPhotos = new()
    {
        ["كلاسيك سماش"] = "1568901346375-23c9450c58cd",
        ["دبل تشيز"] = "1572802419224-296b0aeee0d9",
        ["مشروم سويس"] = "1586190848861-99aa4a171e90",
        ["سموكي باربكيو"] = "1607013251379-e6eecfffe234",
        ["كرسبي تشيكن"] = "1705131186176-1c7cdb830815",
        ["سبايسي ناشفيل"] = "1700768400970-428c50bffc11",
        ["بطاطس ويدجز"] = "1630384060421-cb20d0e0649d",
        ["حلقات بصل"] = "1639024471283-03518883512d",
        ["تشيز فرايز"] = "1585109649139-366815a0d713",
        ["كولا"] = "1629186235045-80d4147d90dc",
        ["ليمون نعناع"] = "1555949366-819808d99159",
        ["مارجريتا"] = "1574071318508-1cdbab80d002",
        ["بيبروني"] = "1534308983496-4fabb1a015ee",
        ["خضروات"] = "1593560708920-61dd98c46a4e",
        ["فور تشيز"] = "1513104890138-7c749659a591",
        ["تشيكن رانش"] = "1604382354936-07c5d9983bd3",
        ["عيش بالثوم"] = "1556008531-57e6eefc7be4",
        ["ربع كيلو كباب"] = "1603360946369-dc9bb6258143",
        ["ربع كيلو كفتة"] = "1777891257717-6a83ac8e0bac",
        ["نص فرخة مشوية"] = "1777891258069-454e66f8bedc",
        ["ريش ضاني"] = "1766589152485-9aafd9812a19",
        ["طحينة"] = "1637949385162-e416fb15b2ce",
        ["بابا غنوج"] = "1771574206132-74f127909c02",
        ["شاورما فراخ عربي"] = "1529006557810-274b9b2fc783",
        ["شاورما لحم صاج"] = "1778168199427-4e839943d20f",
        ["وجبة شاورما عائلية"] = "1530469912745-a215c6b256ea",
        ["فتة شاورما"] = "1786174045055-1eb50942e273",
        ["حمص"] = "1637949385133-3de79e927ef3",
        ["كشري وسط"] = "1775181180462-18b20da9340e",
        ["كشري جامبو"] = "1779592639268-acee1edc1133",
        ["كشري باللحمة"] = "1775181934230-a5b02e6fa1b4",
        ["أرز بلبن"] = "1768203635611-c8542d3d1c6f",
        ["أم علي"] = "1515544645059-de313dd20a58",
        ["كاليفورنيا رول"] = "1579584425555-c3ce17fd4351",
        ["سالمون نيجيري"] = "1611143669185-af224c5e3252",
        ["رامين فراخ"] = "1569718212165-3a8278d5f624",
        ["كنافة نابلسية"] = "1778447812923-88a9e3e6b567",
        ["بسبوسة بالقشطة"] = "1761828122856-8703baac8e86",
        ["تشيز كيك لوتس"] = "1759303380841-55c09244fd2b",
        ["براونيز"] = "1606313564200-e75d5e30476c",
        ["لاتيه"] = "1541167760496-1628856ab772",
        ["كابتشينو"] = "1512568400610-62da28bc8a13",
        ["قهوة تركي"] = "1774529233247-d3f34ed11994",
        ["آيس سبانيش لاتيه"] = "1461023058943-07fcbe16d735",
        ["سموذي مانجو"] = "1623065422902-30a2d299bbe4",
    };
    private static readonly Dictionary<string, string> CoverPhotos = new()
    {
        ["برجر هاوس"] = "1547584370-2cc98b8b8dc8",
        ["بيتزا كورنر"] = "1565299624946-b28f40a0ae38",
        ["مشويات الحاتي"] = "1771285119318-b342c3ecc51c",
        ["شاورما الشام"] = "1530469912745-a215c6b256ea",
        ["كشري التحرير"] = "1779592639268-acee1edc1133",
        ["سوشي توكيو"] = "1553621042-f6e147245754",
        ["حلواني السعادة"] = "1783199352933-1cbbc176eb0c",
        ["كافيه بُن"] = "1511920170033-f8396924c348",
    };

    private static string Img(string id, int w = 900) => $"https://images.unsplash.com/photo-{id}?w={w}&q=80&auto=format&fit=crop";

    private sealed record P(string Name, string Description, decimal Price, string Image, bool Popular = false);
    private sealed record Section(string Name, P[] Items);
    private sealed record R(string Name, string NameEn, string Category, string Description, string Cover, string Address,
        int Minutes, decimal Fee, decimal MinOrder, bool Open, bool Featured, Section[] Menu, double Lat, double Lng);

    public static async Task SeedAsync(LammaDbContext db, ILogger logger, CancellationToken ct = default)
    {
        if (await db.Restaurants.AnyAsync(ct)) return;
        var hasher = new PasswordHasher<User>();
        User MakeUser(string name, string email, string role, string phone)
        {
            var u = new User { FullName = name, Email = email, Role = role, PhoneNumber = phone, CreatedAtUtc = DateTime.UtcNow.AddDays(-30) };
            u.PasswordHash = hasher.HashPassword(u, DemoPassword);
            return u;
        }

        var admin = await db.Users.FirstOrDefaultAsync(x => x.Role == Roles.Admin, ct);
        if (admin is null) { admin = MakeUser("مدير لَمّة", "admin@lamma.local", Roles.Admin, "01000000001"); db.Users.Add(admin); }
        var owner = MakeUser("أحمد صاحب المطعم", "restaurant@lamma.local", Roles.Restaurant, "01000000002");
        var courier1 = MakeUser("محمود المندوب", "courier@lamma.local", Roles.Courier, "01000000003");
        var courier2 = MakeUser("كريم سامي", "courier2@lamma.local", Roles.Courier, "01000000004");
        var customer = MakeUser("سارة محمد", "customer@lamma.local", Roles.Customer, "01000000005");
        courier1.IsOnShift = true;
        db.Users.AddRange(owner, courier1, courier2, customer);

        var data = new[]
        {
            new R("برجر هاوس", "Burger House", "برجر", "برجر سماش طازة على الفحم وصوصات بيتي", Img("1547584370-2cc98b8b8dc8", 1200), "مدينة نصر، عباس العقاد",
                25, 15, 100, true, true, [
                    new Section("برجر لحم", [
                        new P("كلاسيك سماش", "قطعتين لحم سماش، شيدر، بصل مكرمل وصوص هاوس", 175, Img("1568901346375-23c9450c58cd"), true),
                        new P("دبل تشيز", "دبل لحم، دبل شيدر، مخلل وصوص خاص", 215, Img("1572802419224-296b0aeee0d9"), true),
                        new P("مشروم سويس", "لحم أنجس، مشروم سوتيه وجبنة سويسري", 225, Img("1586190848861-99aa4a171e90")),
                        new P("سموكي باربكيو", "لحم، بيكون بقري، حلقات بصل وصوص باربكيو", 235, Img("1607013251379-e6eecfffe234")) ]),
                    new Section("برجر فراخ", [
                        new P("كرسبي تشيكن", "صدور فراخ مقرمشة، كول سلو وصوص رانش", 160, Img("1705131186176-1c7cdb830815"), true),
                        new P("سبايسي ناشفيل", "فراخ حارة على الطريقة الأمريكية مع مخلل", 170, Img("1700768400970-428c50bffc11")) ]),
                    new Section("جانبي", [
                        new P("بطاطس ويدجز", "بطاطس بالقشر وتتبيلة الهاوس", 55, Img("1630384060421-cb20d0e0649d")),
                        new P("حلقات بصل", "8 قطع مع صوص رانش", 60, Img("1639024471283-03518883512d")),
                        new P("تشيز فرايز", "بطاطس مغطاة بصوص الشيدر والهالبينو", 75, Img("1585109649139-366815a0d713")) ]),
                    new Section("مشروبات", [
                        new P("كولا", "كانز 330 مل", 25, Img("1629186235045-80d4147d90dc")),
                        new P("ليمون نعناع", "فريش", 45, Img("1555949366-819808d99159")) ])
                ], 30.0626, 31.3300),
            new R("بيتزا كورنر", "Pizza Corner", "بيتزا", "عجينة إيطالي مخمّرة 48 ساعة في فرن حطب", Img("1565299624946-b28f40a0ae38", 1200), "مدينة نصر، مكرم عبيد",
                35, 10, 120, true, true, [
                    new Section("بيتزا كلاسيك", [
                        new P("مارجريتا", "صوص طماطم، موتزاريلا فريش وريحان", 145, Img("1574071318508-1cdbab80d002"), true),
                        new P("بيبروني", "بيبروني بقري ومزيج أجبان", 195, Img("1534308983496-4fabb1a015ee"), true),
                        new P("خضروات", "فلفل ألوان، زيتون، مشروم وبصل", 160, Img("1593560708920-61dd98c46a4e")) ]),
                    new Section("بيتزا سبيشال", [
                        new P("فور تشيز", "موتزاريلا، شيدر، بارميزان ورومي", 210, Img("1513104890138-7c749659a591")),
                        new P("تشيكن رانش", "فراخ مشوية، صوص رانش وهالبينو", 205, Img("1604382354936-07c5d9983bd3")) ]),
                    new Section("مقبلات", [
                        new P("عيش بالثوم", "6 قطع بالجبنة", 55, Img("1556008531-57e6eefc7be4")) ])
                ], 30.0561, 31.3437),
            new R("مشويات الحاتي", "El Hatty Grill", "مشويات", "كباب وكفتة على الفحم من 1975", Img("1771285119318-b342c3ecc51c", 1200), "وسط البلد، شارع عماد الدين",
                40, 20, 200, true, false, [
                    new Section("مشويات", [
                        new P("ربع كيلو كباب", "مع عيش وسلطات وطحينة", 320, Img("1603360946369-dc9bb6258143"), true),
                        new P("ربع كيلو كفتة", "كفتة ضاني مع سلطات", 260, Img("1777891257717-6a83ac8e0bac"), true),
                        new P("نص فرخة مشوية", "على الفحم مع أرز", 210, Img("1777891258069-454e66f8bedc")),
                        new P("ريش ضاني", "ربع كيلو ريش مع سلطة", 390, Img("1766589152485-9aafd9812a19")) ]),
                    new Section("سلطات وأطباق جانبية", [
                        new P("طحينة", "طبق وسط", 25, Img("1637949385162-e416fb15b2ce")),
                        new P("بابا غنوج", "طبق وسط", 35, Img("1771574206132-74f127909c02")) ])
                ], 30.0505, 31.2445),
            new R("شاورما الشام", "Al Sham Shawarma", "سوري", "شاورما سوري أصلي بخبز الصاج", Img("1530469912745-a215c6b256ea", 1200), "الدقي، شارع التحرير",
                20, 10, 80, true, false, [
                    new Section("شاورما", [
                        new P("شاورما فراخ عربي", "مقطعة مع ثومية ومخلل وبطاطس", 120, Img("1529006557810-274b9b2fc783"), true),
                        new P("شاورما لحم صاج", "لحم بقري مع طحينة وبقدونس", 150, Img("1778168199427-4e839943d20f"), true),
                        new P("وجبة شاورما عائلية", "4 سندوتشات + بطاطس + ثومية", 420, Img("1530469912745-a215c6b256ea")) ]),
                    new Section("مقبلات", [
                        new P("فتة شاورما", "عيش محمص، شاورما وثومية", 140, Img("1786174045055-1eb50942e273")),
                        new P("حمص", "بزيت الزيتون", 40, Img("1637949385133-3de79e927ef3")) ])
                ], 30.0385, 31.2120),
            new R("كشري التحرير", "Koshary El Tahrir", "مصري", "أشهر كشري في مصر، وصلصة على أصولها", Img("1779592639268-acee1edc1133", 1200), "المهندسين، شارع شهاب",
                20, 0, 50, true, true, [
                    new Section("كشري", [
                        new P("كشري وسط", "مع صلصة ودقة وشطة", 55, Img("1775181180462-18b20da9340e"), true),
                        new P("كشري جامبو", "طبق كبير", 75, Img("1779592639268-acee1edc1133")),
                        new P("كشري باللحمة", "مع قطع لحمة مسبكة", 110, Img("1775181934230-a5b02e6fa1b4")) ]),
                    new Section("حلو", [
                        new P("أرز بلبن", "بالمكسرات", 35, Img("1768203635611-c8542d3d1c6f")),
                        new P("أم علي", "سخنة بالمكسرات", 45, Img("1515544645059-de313dd20a58")) ])
                ], 30.0533, 31.1990),
            new R("سوشي توكيو", "Tokyo Sushi", "آسيوي", "سوشي ورامين طازة يوميًا", Img("1553621042-f6e147245754", 1200), "التجمع الخامس، شارع التسعين",
                45, 25, 250, false, false, [
                    new Section("سوشي", [
                        new P("كاليفورنيا رول", "8 قطع كابوريا وأفوكادو", 220, Img("1579584425555-c3ce17fd4351"), true),
                        new P("سالمون نيجيري", "4 قطع", 260, Img("1611143669185-af224c5e3252")) ]),
                    new Section("رامين", [
                        new P("رامين فراخ", "مرقة غنية وبيض منقوع", 240, Img("1569718212165-3a8278d5f624")) ])
                ], 30.0074, 31.4913),
            new R("حلواني السعادة", "Saada Sweets", "حلويات", "كنافة وبسبوسة وتورت مناسبات", Img("1783199352933-1cbbc176eb0c", 1200), "مصر الجديدة، الكوربة",
                30, 15, 100, true, false, [
                    new Section("شرقي", [
                        new P("كنافة نابلسية", "بالجبنة - قطعة", 85, Img("1778447812923-88a9e3e6b567"), true),
                        new P("بسبوسة بالقشطة", "علبة نص كيلو", 120, Img("1761828122856-8703baac8e86")) ]),
                    new Section("غربي", [
                        new P("تشيز كيك لوتس", "قطعة", 95, Img("1759303380841-55c09244fd2b"), true),
                        new P("براونيز", "4 قطع", 110, Img("1606313564200-e75d5e30476c")) ])
                ], 30.0908, 31.3236),
            new R("كافيه بُن", "Bunn Café", "قهوة", "قهوة مختصة ومشروبات باردة", Img("1511920170033-f8396924c348", 1200), "الزمالك، شارع 26 يوليو",
                25, 10, 60, true, false, [
                    new Section("قهوة ساخنة", [
                        new P("لاتيه", "دبل شوت إسبريسو مع لبن", 75, Img("1541167760496-1628856ab772"), true),
                        new P("كابتشينو", "رغوة غنية", 70, Img("1512568400610-62da28bc8a13")),
                        new P("قهوة تركي", "محوج", 45, Img("1774529233247-d3f34ed11994")) ]),
                    new Section("مشروبات باردة", [
                        new P("آيس سبانيش لاتيه", "بالحليب المكثف", 90, Img("1461023058943-07fcbe16d735"), true),
                        new P("سموذي مانجو", "مانجو فريش", 80, Img("1623065422902-30a2d299bbe4")) ])
                ], 30.0626, 31.2197),
        };

        var restaurants = new List<Restaurant>();
        var allProducts = new List<Product>();
        for (var i = 0; i < data.Length; i++)
        {
            var d = data[i];
            var r = new Restaurant
            {
                Name = d.Name, NameEn = d.NameEn, Category = d.Category, Description = d.Description, ImageUrl = d.Cover, Address = d.Address,
                Phone = $"0100000{1000 + i}", DeliveryMinutes = d.Minutes, DeliveryFee = d.Fee, MinOrderAmount = d.MinOrder, IsOpen = d.Open,
                IsFeatured = d.Featured, Latitude = (decimal)d.Lat, Longitude = (decimal)d.Lng, OwnerUserId = i < 2 ? owner.Id : null,
                CreatedAtUtc = DateTime.UtcNow.AddDays(-60 + i * 5)
            };
            var sort = 0;
            foreach (var section in d.Menu)
            {
                var category = new MenuCategory { RestaurantId = r.Id, Name = section.Name, SortOrder = sort++ };
                r.MenuCategories.Add(category);
                var productSort = 0;
                foreach (var p in section.Items)
                {
                    var product = new Product
                    {
                        RestaurantId = r.Id, MenuCategoryId = category.Id, Name = p.Name, Description = p.Description, Price = p.Price,
                        ImageUrl = p.Image, IsPopular = p.Popular, SortOrder = productSort++
                    };
                    r.Products.Add(product);
                    allProducts.Add(product);
                }
            }
            restaurants.Add(r);
        }
        db.Restaurants.AddRange(restaurants);

        var home = new CustomerAddress
        {
            UserId = customer.Id, Label = "البيت", Area = "مدينة نصر", Street = "شارع مكرم عبيد", Building = "12", Floor = "4", Apartment = "8",
            Landmark = "جنب سيتي ستارز", Phone = customer.PhoneNumber, Latitude = 30.0590m, Longitude = 31.3380m, IsDefault = true
        };
        var work = new CustomerAddress
        {
            UserId = customer.Id, Label = "الشغل", Area = "الدقي", Street = "شارع التحرير", Building = "40", Floor = "2", Apartment = "5",
            Phone = customer.PhoneNumber, Latitude = 30.0380m, Longitude = 31.2100m
        };
        db.CustomerAddresses.AddRange(home, work);
        var wallet = new WalletAccount { UserId = customer.Id, Balance = 500 };
        db.WalletAccounts.Add(wallet);
        db.WalletTransactions.Add(new WalletTransaction { WalletAccount = wallet, Type = "Credit", Amount = 500, BalanceAfter = 500, Description = "رصيد ترحيبي (بيانات تجريبية)" });

        var now = DateTime.UtcNow;
        db.Coupons.AddRange(
            new Coupon { Code = "LAMMA20", Description = "خصم 20% على أول طلب", DiscountType = "Percentage", DiscountValue = 20, MaxDiscountAmount = 60, FirstOrderOnly = true, PerUserLimit = 1, IsPublic = true, StartsAtUtc = now.AddDays(-1), ExpiresAtUtc = now.AddMonths(6) },
            new Coupon { Code = "BURGER50", Description = "خصم 50 جنيه على 300+", DiscountType = "Fixed", DiscountValue = 50, MinOrderAmount = 300, PerUserLimit = 3, IsPublic = true, RestaurantId = restaurants[0].Id, StartsAtUtc = now.AddDays(-1), ExpiresAtUtc = now.AddMonths(3) },
            new Coupon { Code = "PIZZA15", Description = "خصم 15% على البيتزا", DiscountType = "Percentage", DiscountValue = 15, MaxDiscountAmount = 80, PerUserLimit = 5, IsPublic = true, RestaurantId = restaurants[1].Id, StartsAtUtc = now.AddDays(-1), ExpiresAtUtc = now.AddMonths(3) });

        // Two weeks of sample orders so dashboards, charts and reviews have real data.
        var random = new Random(42);
        var comments = new[] { "الأكل وصل سخن وطعمه تحفة", "التوصيل سريع جدًا", "حلو بس الكمية قليلة شوية", "أحسن برجر جربته", "التغليف ممتاز", null, null };
        var sequence = 100000;
        var reviewsByRestaurant = new Dictionary<Guid, List<int>>();
        foreach (var r in restaurants.Where(x => x.IsOpen))
        {
            var products = allProducts.Where(p => p.RestaurantId == r.Id).ToList();
            var count = r.IsFeatured ? 14 : 7;
            for (var n = 0; n < count; n++)
            {
                var created = now.AddDays(-random.Next(0, 14)).AddHours(-random.Next(0, 10)).AddMinutes(-random.Next(0, 59));
                var status = n == 0 && r == restaurants[0] ? OrderStatuses.Pending
                    : n == 1 && r == restaurants[0] ? OrderStatuses.Preparing
                    : n == 0 && r == restaurants[1] ? OrderStatuses.ReadyForPickup
                    : random.NextDouble() < 0.1 ? OrderStatuses.Cancelled : OrderStatuses.Delivered;
                if (!OrderStatuses.IsClosed(status)) created = now.AddMinutes(-random.Next(5, 40));
                var order = new Order
                {
                    OrderNumber = $"LM-{created:yyMMdd}-{sequence++}", CustomerId = customer.Id, RestaurantId = r.Id, CreatedAtUtc = created,
                    DeliveryAddress = home.ToSingleLine(), CustomerPhone = customer.PhoneNumber, DeliveryLatitude = home.Latitude, DeliveryLongitude = home.Longitude,
                    Status = status, DeliveryFee = r.DeliveryFee, EstimatedDeliveryMinutes = r.DeliveryMinutes, PaymentMethod = "CashOnDelivery"
                };
                foreach (var p in products.OrderBy(_ => random.Next()).Take(random.Next(1, 4)))
                {
                    var qty = random.Next(1, 3);
                    order.Items.Add(new OrderItem { ProductId = p.Id, ProductName = p.Name, ImageUrl = p.ImageUrl, UnitPrice = p.Price, Quantity = qty, CreatedAtUtc = created });
                    order.Subtotal += p.Price * qty;
                }
                order.Total = order.Subtotal + order.DeliveryFee;
                order.PlatformCommissionAmount = decimal.Round(order.Subtotal * order.RestaurantCommissionRate, 2);
                order.RestaurantPayoutAmount = order.Subtotal - order.PlatformCommissionAmount;
                order.DeliveryRevenue = order.DeliveryFee;
                order.StatusHistory.Add(new OrderStatusHistory { Status = OrderStatuses.Pending, CreatedAtUtc = created });
                if (status == OrderStatuses.Delivered)
                {
                    order.AcceptedAtUtc = created.AddMinutes(3);
                    order.AssignedCourierId = random.Next(2) == 0 ? courier1.Id : courier2.Id;
                    order.AssignedAtUtc = created.AddMinutes(10);
                    order.DeliveredAtUtc = created.AddMinutes(r.DeliveryMinutes + random.Next(-5, 10));
                    order.PaymentStatus = "Paid";
                    foreach (var (s, m) in new[] { (OrderStatuses.Accepted, 3), (OrderStatuses.Preparing, 5), (OrderStatuses.ReadyForPickup, 15), (OrderStatuses.OutForDelivery, 18) })
                        order.StatusHistory.Add(new OrderStatusHistory { Status = s, CreatedAtUtc = created.AddMinutes(m) });
                    order.StatusHistory.Add(new OrderStatusHistory { Status = OrderStatuses.Delivered, CreatedAtUtc = order.DeliveredAtUtc.Value });
                    if (random.NextDouble() < 0.7)
                    {
                        var rating = random.NextDouble() < 0.75 ? 5 : random.Next(3, 5);
                        db.Reviews.Add(new Review { OrderId = order.Id, RestaurantId = r.Id, CustomerId = customer.Id, Rating = rating, Comment = comments[random.Next(comments.Length)], CreatedAtUtc = order.DeliveredAtUtc.Value.AddMinutes(20) });
                        (reviewsByRestaurant.TryGetValue(r.Id, out var list) ? list : reviewsByRestaurant[r.Id] = []).Add(rating);
                    }
                }
                else if (status == OrderStatuses.Cancelled)
                {
                    order.CancelledAtUtc = created.AddMinutes(4);
                    order.CancellationReason = "المطعم زحمة جدًا";
                    order.StatusHistory.Add(new OrderStatusHistory { Status = OrderStatuses.Cancelled, CreatedAtUtc = order.CancelledAtUtc.Value, Note = order.CancellationReason });
                }
                else
                {
                    if (status != OrderStatuses.Pending) { order.AcceptedAtUtc = created.AddMinutes(2); order.StatusHistory.Add(new OrderStatusHistory { Status = OrderStatuses.Accepted, CreatedAtUtc = created.AddMinutes(2) }); }
                    if (status is OrderStatuses.Preparing or OrderStatuses.ReadyForPickup) order.StatusHistory.Add(new OrderStatusHistory { Status = OrderStatuses.Preparing, CreatedAtUtc = created.AddMinutes(3) });
                    if (status == OrderStatuses.ReadyForPickup) order.StatusHistory.Add(new OrderStatusHistory { Status = OrderStatuses.ReadyForPickup, CreatedAtUtc = created.AddMinutes(12) });
                }
                db.Orders.Add(order);
            }
        }
        foreach (var r in restaurants)
        {
            if (!reviewsByRestaurant.TryGetValue(r.Id, out var ratings) || ratings.Count == 0) continue;
            r.Rating = decimal.Round((decimal)ratings.Average(), 2);
            r.RatingCount = ratings.Count;
        }

        await db.SaveChangesAsync(ct);
        logger.LogWarning("LAMMA demo data seeded. Demo accounts (password {Password}): admin@lamma.local, restaurant@lamma.local, courier@lamma.local, customer@lamma.local", DemoPassword);
    }

    private sealed record G(string Name, int Min, int Max, (string Name, decimal Price)[] Options);

    /// <summary>
    /// Adds opening hours, delivery zones and product options to the demo restaurants.
    /// Idempotent: each part only runs when that kind of data does not exist yet, so it also upgrades older demo databases.
    /// </summary>
    public static async Task EnrichAsync(LammaDbContext db, ILogger logger, CancellationToken ct = default)
    {
        var restaurants = await db.Restaurants.Include(x => x.MenuCategories).Include(x => x.Products).ToListAsync(ct);
        if (restaurants.Count == 0) return;
        var byName = restaurants.ToDictionary(x => x.Name);
        var areas = await db.DeliveryAreas.ToDictionaryAsync(x => x.Name, ct);
        var changed = false;

        if (!await db.HomeBanners.AnyAsync(ct))
        {
            db.HomeBanners.AddRange(
                new HomeBanner { Title = "خصم 20% على أول طلب", Subtitle = "استخدم الكود LAMMA20 من أي مطعم", ImageUrl = Img("1565299624946-b28f40a0ae38", 1600), LinkUrl = "/search", ButtonText = "اطلب دلوقتي", SortOrder = 0 },
                new HomeBanner { Title = "مشويات على الفحم لحد باب البيت", Subtitle = "أشهر مطاعم المشويات في منطقتك", ImageUrl = Img("1771285119318-b342c3ecc51c", 1600), LinkUrl = "/search?q=مشويات", ButtonText = "شوف المطاعم", SortOrder = 1 });
            changed = true;
        }

        if (!await db.RestaurantOpeningHours.AnyAsync(ct))
        {
            var schedule = new Dictionary<string, (string Open, string Close)>
            {
                ["كافيه بُن"] = ("08:00", "00:00"), ["حلواني السعادة"] = ("10:00", "01:00"), ["كشري التحرير"] = ("09:00", "03:00"), ["سوشي توكيو"] = ("13:00", "23:00"),
            };
            foreach (var r in restaurants)
            {
                var (open, close) = schedule.GetValueOrDefault(r.Name, ("11:00", "02:00"));
                for (var day = 0; day < 7; day++)
                    db.RestaurantOpeningHours.Add(new RestaurantOpeningHour { RestaurantId = r.Id, DayOfWeek = day, OpensAt = TimeOnly.Parse(open), ClosesAt = TimeOnly.Parse(close) });
            }
            changed = true;
        }

        if (!await db.RestaurantDeliveryZones.AnyAsync(ct))
        {
            void Zone(string restaurant, string area, decimal fee, decimal? min, int? minutes)
            {
                if (byName.TryGetValue(restaurant, out var r) && areas.TryGetValue(area, out var a))
                    db.RestaurantDeliveryZones.Add(new RestaurantDeliveryZone { RestaurantId = r.Id, AreaId = a.Id, DeliveryFee = fee, MinOrderAmount = min, DeliveryMinutes = minutes });
            }
            Zone("برجر هاوس", "مدينة نصر", 15, 100, 25); Zone("برجر هاوس", "مصر الجديدة", 20, 120, 35);
            Zone("برجر هاوس", "التجمع الخامس", 35, 200, 50); Zone("برجر هاوس", "الرحاب", 30, 180, 45);
            Zone("بيتزا كورنر", "مدينة نصر", 10, 120, 30); Zone("بيتزا كورنر", "مصر الجديدة", 15, 120, 40); Zone("بيتزا كورنر", "العباسية", 20, 150, 40);
            changed = true;
        }

        // Refresh demo photos (older demo databases used placeholder image ids).
        foreach (var r in restaurants)
        {
            if (CoverPhotos.TryGetValue(r.Name, out var cover) && r.ImageUrl != Img(cover, 1200)) { r.ImageUrl = Img(cover, 1200); changed = true; }
            foreach (var p in r.Products)
                if (ProductPhotos.TryGetValue(p.Name, out var photo) && p.ImageUrl != Img(photo)) { p.ImageUrl = Img(photo); changed = true; }
        }

        var unlinked = await db.CustomerAddresses.Where(x => x.AreaId == null && x.Area != "").ToListAsync(ct);
        foreach (var address in unlinked)
            if (areas.TryGetValue(address.Area.Trim(), out var area)) { address.AreaId = area.Id; changed = true; }

        if (!await db.ProductOptionGroups.AnyAsync(ct))
        {
            var burgerExtras = new G("إضافات", 0, 3, [("جبنة شيدر", 20), ("بيكون بقري", 35), ("هالبينو", 10), ("بيضة", 15)]);
            var combo = new G("اعمله وجبة", 0, 1, [("بطاطس + كولا", 65), ("ويدجز + ليمون نعناع", 85)]);
            var rules = new (string Restaurant, string Category, G[] Groups)[]
            {
                ("برجر هاوس", "برجر لحم", [new G("الحجم", 1, 1, [("سنجل", 0), ("دبل", 60)]), burgerExtras, combo]),
                ("برجر هاوس", "برجر فراخ", [new G("الحجم", 1, 1, [("عادي", 0), ("كبير", 40)]), burgerExtras, combo]),
                ("بيتزا كورنر", "بيتزا كلاسيك", [new G("الحجم", 1, 1, [("صغير", 0), ("وسط", 40), ("كبير", 80)]), new G("العجينة", 1, 1, [("رفيعة", 0), ("سميكة", 0), ("أطراف محشية جبنة", 35)])]),
                ("بيتزا كورنر", "بيتزا سبيشال", [new G("الحجم", 1, 1, [("صغير", 0), ("وسط", 40), ("كبير", 80)]), new G("العجينة", 1, 1, [("رفيعة", 0), ("سميكة", 0), ("أطراف محشية جبنة", 35)])]),
                ("شاورما الشام", "شاورما", [new G("الحجم", 1, 1, [("عادي", 0), ("سوبر", 35)]), new G("الصوص", 0, 2, [("ثومية", 0), ("طحينة", 0), ("حار", 0)])]),
                ("كافيه بُن", "قهوة ساخنة", [new G("الحجم", 1, 1, [("صغير", 0), ("وسط", 15), ("كبير", 25)]), new G("اللبن", 0, 1, [("لبن شوفان", 20), ("لبن لوز", 25)])]),
                ("كافيه بُن", "مشروبات باردة", [new G("الحجم", 1, 1, [("وسط", 0), ("كبير", 20)])]),
            };
            foreach (var (restaurantName, categoryName, groups) in rules)
            {
                if (!byName.TryGetValue(restaurantName, out var r)) continue;
                var category = r.MenuCategories.FirstOrDefault(c => c.Name == categoryName);
                if (category is null) continue;
                foreach (var product in r.Products.Where(p => p.MenuCategoryId == category.Id))
                {
                    if (product.Name.Contains("عائلية")) continue;
                    var sort = 0;
                    foreach (var g in groups)
                    {
                        var group = new ProductOptionGroup { ProductId = product.Id, Name = g.Name, MinSelect = g.Min, MaxSelect = g.Max, SortOrder = sort++ };
                        var optionSort = 0;
                        foreach (var (name, price) in g.Options) group.Options.Add(new ProductOption { GroupId = group.Id, Name = name, PriceDelta = price, SortOrder = optionSort++ });
                        db.ProductOptionGroups.Add(group);
                    }
                }
            }
            changed = true;
        }

        if (changed)
        {
            await db.SaveChangesAsync(ct);
            logger.LogInformation("Demo data enriched with opening hours, delivery zones and product options.");
        }
    }
}
