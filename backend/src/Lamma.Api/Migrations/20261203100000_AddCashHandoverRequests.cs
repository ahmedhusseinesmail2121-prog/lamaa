using Lamma.Api.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Lamma.Api.Migrations
{
    /// <inheritdoc />
    [DbContext(typeof(LammaDbContext))]
    [Migration("20261203100000_AddCashHandoverRequests")]
    public partial class AddCashHandoverRequests : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(name: "ConfirmedAtUtc", table: "CashHandovers", type: "datetime2", nullable: true);
            migrationBuilder.AddColumn<Guid>(name: "RestaurantId", table: "CashHandovers", type: "uniqueidentifier", nullable: true);
            // Existing rows were recorded by an admin who already had the money.
            migrationBuilder.AddColumn<string>(name: "Status", table: "CashHandovers", type: "nvarchar(20)", maxLength: 20, nullable: false, defaultValue: "Confirmed");
            migrationBuilder.CreateIndex(name: "IX_CashHandovers_RestaurantId_Status", table: "CashHandovers", columns: new[] { "RestaurantId", "Status" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(name: "IX_CashHandovers_RestaurantId_Status", table: "CashHandovers");
            migrationBuilder.DropColumn(name: "ConfirmedAtUtc", table: "CashHandovers");
            migrationBuilder.DropColumn(name: "RestaurantId", table: "CashHandovers");
            migrationBuilder.DropColumn(name: "Status", table: "CashHandovers");
        }
    }
}
