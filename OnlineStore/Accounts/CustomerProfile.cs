using System.Net.Mail;
using System.Security.Cryptography;
using System.Text;
using OnlineStore.Models;

namespace OnlineStore.Accounts;

public sealed record CustomerProfileInput(string? Name, string? Email, string? TaxId, string? HomeAddress);

// This response is private to the account owner. Never serialize the User entity.
// Version (SCRUM-204) is what the page loaded; PUT sends it back, and the server answers 409 if the profile is no longer that.
public sealed record CustomerProfileDto(long Id, string Name, string Email, string TaxId, string HomeAddress, string Version)
{
    public static CustomerProfileDto FromUser(User user) =>
        new(user.Id, user.Name, user.Email, user.TaxId, user.HomeAddress, CustomerProfileVersion.Of(user));
}

// The version of the editable profile is a short hash of its three values. It does not depend on a database column
// that other things change too (a login, a logout) or on date precision, so a save from the page that has the
// current values never conflicts, and a page with older values always does. It is shown to the account owner only.
public static class CustomerProfileVersion
{
    public const string ChangedMessage = "Your profile was changed somewhere else at the same time. Please try again.";

    public static string Of(User user) => Of(user.Name, user.TaxId, user.HomeAddress);

    public static string Of(string name, string taxId, string homeAddress) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{name}\0{taxId}\0{homeAddress}")).AsSpan(0, 16)).ToLowerInvariant();
}

public static class CustomerProfileValidation
{
    public static Dictionary<string, string[]> Validate(CustomerProfileInput profile)
    {
        var errors = new Dictionary<string, string[]>();
        Required(profile.Name, "name", 100, errors);
        Required(profile.Email, "email", 254, errors);
        Required(profile.TaxId, "taxId", 64, errors);
        Required(profile.HomeAddress, "homeAddress", 1000, errors);

        // AES-GCM adds 28 bytes; MySQL VARBINARY limits bytes, not Unicode characters.
        foreach (var (value, field, capacity) in new[] { (profile.Email, "email", 484), (profile.TaxId, "taxId", 228), (profile.HomeAddress, "homeAddress", 2020) })
            if (value is not null && Encoding.UTF8.GetByteCount(value.Trim()) > capacity)
                errors[field] = ["This value is too long when encoded as UTF-8."];

        var email = profile.Email?.Trim();
        if (!errors.ContainsKey("email") && (!MailAddress.TryCreate(email, out var address)
            || !string.Equals(address.Address, email, StringComparison.OrdinalIgnoreCase)))
        {
            errors["email"] = ["Enter a valid email address without a display name."];
        }

        return errors;
    }

    // SCRUM-203: what a person submits through the registration form or the profile form. On top of Validate it checks
    // the TC kimlik number and requires a dot in the domain part of the email, the same rules as the browser forms.
    // A value that equals the stored one is kept as it is (demo and older accounts have tax IDs like DEMO-TAX-...),
    // so a person can still change only their name or address.
    public static Dictionary<string, string[]> ValidateSubmitted(CustomerProfileInput profile, string? currentTaxId = null, string? currentEmail = null)
    {
        var errors = Validate(profile);
        var taxId = profile.TaxId?.Trim();
        if (!errors.ContainsKey("taxId") && taxId != currentTaxId && !IsValidTcKimlik(taxId))
            errors["taxId"] = [InvalidTaxId];
        var email = profile.Email?.Trim();
        if (!errors.ContainsKey("email") && email != currentEmail && !HasDomainWithDot(email))
            errors["email"] = [InvalidEmail];
        return errors;
    }

    public const string InvalidTaxId = "Enter a valid 11-digit TC kimlik number.";
    public const string InvalidEmail = "Enter a valid email address.";

    // 11 digits, the first is not 0, the 10th digit is (7 x the sum of the digits at the odd places minus the sum at
    // the even places) mod 10 and the 11th is the sum of the first ten digits mod 10.
    public static bool IsValidTcKimlik(string? value)
    {
        if (value is null || value.Length != 11 || value[0] == '0' || !value.All(char.IsAsciiDigit)) return false;
        var d = value.Select(c => c - '0').ToArray();
        var odd = d[0] + d[2] + d[4] + d[6] + d[8];
        var even = d[1] + d[3] + d[5] + d[7];
        return d[9] == (((odd * 7 - even) % 10) + 10) % 10 && d[10] == (odd + even + d[9]) % 10;
    }

    private static bool HasDomainWithDot(string? email)
    {
        var domain = email?[(email.LastIndexOf('@') + 1)..];
        return !string.IsNullOrEmpty(domain) && domain.Contains('.') && !domain.StartsWith('.') && !domain.EndsWith('.')
            && !domain.Contains("..");
    }

    public static void Apply(User user, CustomerProfileInput profile)
    {
        if (Validate(profile).Count != 0)
            throw new ArgumentException("A complete, valid customer profile is required.", nameof(profile));

        user.Name = profile.Name!.Trim();
        user.Email = profile.Email!.Trim();
        user.TaxId = profile.TaxId!.Trim();
        user.HomeAddress = profile.HomeAddress!.Trim();
    }

    private static void Required(string? value, string field, int maxLength, Dictionary<string, string[]> errors)
    {
        if (string.IsNullOrWhiteSpace(value))
            errors[field] = ["This field is required."];
        else if (value.Trim().Length > maxLength)
            errors[field] = [$"Use at most {maxLength} characters."];
    }
}
