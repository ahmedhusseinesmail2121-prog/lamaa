using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Lamma.Api.Common;
using Lamma.Api.Domain;
using Lamma.Api.Modules.Catalog;
using Lamma.Api.Modules.Notifications;
using Lamma.Api.Modules.Payments;
using Lamma.Api.Modules.Platform;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace Lamma.Api.Tests;

public sealed class CoreRulesTests
{
    [Fact]
    public void Arabic_normalization_unifies_letter_variants()
    {
        Assert.Equal("ايس كريم بالفراوله", Arabic.Normalize("آيس كريم  بالفراولة"));
        Assert.Equal("مشويات", Arabic.Normalize("مَشْويـــات"));
        Assert.Equal("burger 2", Arabic.Normalize("Burger ٢"));
        Assert.Equal(Arabic.Normalize("إسكندراني"), Arabic.Normalize("اسكندراني"));
        Assert.Equal("", Arabic.Normalize("   "));
    }

    [Fact]
    public void Egyptian_phone_numbers_are_normalized()
    {
        Assert.Equal("01012345678", Phones.Normalize("+20 101 234 5678"));
        Assert.Equal("01012345678", Phones.Normalize("201012345678"));
        Assert.Null(Phones.Normalize("0301234567"));
        Assert.Equal("201012345678", Phones.ToInternational("01012345678"));
    }

    [Fact]
    public void Opening_hours_support_overnight_slots()
    {
        var slots = new List<HourSlot> { new(5, new TimeOnly(18, 0), new TimeOnly(2, 0)) }; // Friday 6pm → Saturday 2am
        Assert.True(RestaurantRules.IsWithinHours(slots, new DateTime(2026, 11, 27, 23, 0, 0))); // Friday 11pm
        Assert.True(RestaurantRules.IsWithinHours(slots, new DateTime(2026, 11, 28, 1, 30, 0))); // Saturday 1:30am
        Assert.False(RestaurantRules.IsWithinHours(slots, new DateTime(2026, 11, 28, 3, 0, 0)));
        Assert.False(RestaurantRules.IsWithinHours(slots, new DateTime(2026, 11, 27, 17, 0, 0)));
        Assert.True(RestaurantRules.IsWithinHours([], DateTime.Now)); // no hours configured = always open
    }

    [Fact]
    public void Service_fee_respects_percent_and_cap()
    {
        var s = new PlatformSettings { ServiceFeeFixed = 2, ServiceFeePercent = 0.05m, ServiceFeeMax = 10 };
        Assert.Equal(7m, PlatformService.ServiceFee(s, 100));
        Assert.Equal(10m, PlatformService.ServiceFee(s, 1000));
        Assert.Equal(0m, PlatformService.ServiceFee(new PlatformSettings(), 500));
    }

    [Fact]
    public void Points_redemption_is_capped_at_half_the_subtotal()
    {
        var s = new PlatformSettings { PointValue = 0.05m, MinPointsToRedeem = 200 };
        Assert.Equal(0, PlatformService.RedeemablePoints(s, 150, 500));     // below minimum
        Assert.Equal(1000, PlatformService.RedeemablePoints(s, 1000, 500)); // 1000 pts = 50 EGP ≤ 250
        Assert.Equal(1000, PlatformService.RedeemablePoints(s, 5000, 100)); // cap: 50 EGP = 1000 pts
    }

    [Fact]
    public void Paymob_hmac_uses_the_documented_field_order()
    {
        const string secret = "TEST_HMAC_SECRET";
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Payments:Paymob:HmacSecret"] = secret }).Build();
        var paymob = new PaymobService(null!, config, NullLogger<PaymobService>.Instance);
        var json = """
        {"amount_cents":15000,"created_at":"2026-11-28T10:00:00.000000","currency":"EGP","error_occured":false,"has_parent_transaction":false,
         "id":192036465,"integration_id":4097558,"is_3d_secure":true,"is_auth":false,"is_capture":false,"is_refunded":false,"is_standalone_payment":true,
         "is_voided":false,"order":{"id":217503754,"merchant_order_id":"x"},"owner":302852,"pending":false,
         "source_data":{"pan":"2346","sub_type":"MasterCard","type":"card"},"success":true}
        """;
        var obj = JsonDocument.Parse(json).RootElement;
        var concat = "15000" + "2026-11-28T10:00:00.000000" + "EGP" + "false" + "false" + "192036465" + "4097558" + "true" + "false" + "false"
                     + "false" + "true" + "false" + "217503754" + "302852" + "false" + "2346" + "MasterCard" + "card" + "true";
        var expected = Convert.ToHexString(HMACSHA512.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(concat))).ToLowerInvariant();
        Assert.True(paymob.VerifyHmac(obj, expected));
        Assert.True(paymob.VerifyHmac(obj, expected.ToUpperInvariant()));
        Assert.False(paymob.VerifyHmac(obj, expected[..^2] + (expected.EndsWith("00") ? "11" : "00")));
        Assert.False(paymob.VerifyHmac(obj, null));
    }

    [Fact]
    public void Web_push_payload_decrypts_like_a_browser_would()
    {
        // Act as the browser: create the subscription keys, then decrypt what the server produced (RFC 8291).
        using var browser = ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256);
        var bp = browser.ExportParameters(false);
        byte[] uaPublic = [0x04, .. bp.Q.X!, .. bp.Q.Y!];
        var auth = RandomNumberGenerator.GetBytes(16);
        var message = "طلبك في الطريق"u8.ToArray();

        var body = WebPushCrypto.Encrypt(message, B64.Encode(uaPublic), B64.Encode(auth));

        var salt = body[..16];
        var idLen = body[20];
        var asPublic = body[21..(21 + idLen)];
        var cipher = body[(21 + idLen)..^16];
        var tag = body[^16..];
        using var server = ECDiffieHellman.Create(new ECParameters { Curve = ECCurve.NamedCurves.nistP256, Q = new ECPoint { X = asPublic[1..33], Y = asPublic[33..65] } });
        var shared = browser.DeriveRawSecretAgreement(server.PublicKey);
        var ikm = HKDF.DeriveKey(HashAlgorithmName.SHA256, shared, 32, auth, [.. "WebPush: info\0"u8, .. uaPublic, .. asPublic]);
        var prk = HKDF.Extract(HashAlgorithmName.SHA256, ikm, salt);
        var cek = HKDF.Expand(HashAlgorithmName.SHA256, prk, 16, "Content-Encoding: aes128gcm\0"u8.ToArray());
        var nonce = HKDF.Expand(HashAlgorithmName.SHA256, prk, 12, "Content-Encoding: nonce\0"u8.ToArray());
        var plain = new byte[cipher.Length];
        using (var gcm = new AesGcm(cek, 16)) gcm.Decrypt(nonce, cipher, tag, plain);

        Assert.Equal(2, plain[^1]); // last-record delimiter
        Assert.Equal(message, plain[..^1]);
    }

    [Fact]
    public void Order_status_machine_blocks_invalid_moves()
    {
        Assert.True(Lamma.Api.Modules.Orders.OrderWorkflow.CanTransition(OrderStatuses.AwaitingPayment, OrderStatuses.Pending));
        Assert.True(Lamma.Api.Modules.Orders.OrderWorkflow.CanTransition(OrderStatuses.Pending, OrderStatuses.Accepted));
        Assert.False(Lamma.Api.Modules.Orders.OrderWorkflow.CanTransition(OrderStatuses.Pending, OrderStatuses.Delivered));
        Assert.False(Lamma.Api.Modules.Orders.OrderWorkflow.CanTransition(OrderStatuses.OutForDelivery, OrderStatuses.Cancelled));
        Assert.Empty(Lamma.Api.Modules.Orders.OrderWorkflow.NextStatuses(OrderStatuses.Delivered));
    }
}
