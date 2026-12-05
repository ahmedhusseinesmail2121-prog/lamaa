using System.Globalization;
using System.Text;

namespace Lamma.Api.Common;

/// <summary>Search normalization so "برجر" matches "بيرجر"-style variants: unifies alef/yaa/taa marbuta, strips diacritics and tatweel, lowercases Latin.</summary>
public static class Arabic
{
    public static string Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return string.Empty;
        var sb = new StringBuilder(value.Length);
        foreach (var ch in value.Normalize(NormalizationForm.FormD))
        {
            var cat = CharUnicodeInfo.GetUnicodeCategory(ch);
            if (cat == UnicodeCategory.NonSpacingMark || ch == 'ـ') continue; // harakat, tatweel
            sb.Append(ch switch
            {
                'أ' or 'إ' or 'آ' or 'ٱ' => 'ا',
                'ى' => 'ي',
                'ة' => 'ه',
                'ؤ' => 'و',
                'ئ' => 'ي',
                >= '٠' and <= '٩' => (char)('0' + (ch - '٠')),
                _ => char.ToLowerInvariant(ch)
            });
        }
        // Collapse whitespace
        return string.Join(' ', sb.ToString().Normalize(NormalizationForm.FormC).Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
    }
}
