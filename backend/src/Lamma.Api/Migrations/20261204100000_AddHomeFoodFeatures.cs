using Lamma.Api.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Lamma.Api.Migrations
{
    /// <inheritdoc />
    [DbContext(typeof(LammaDbContext))]
    [Migration("20261204100000_AddHomeFoodFeatures")]
    public partial class AddHomeFoodFeatures : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(name: "Story", table: "Restaurants", type: "nvarchar(1000)", maxLength: 1000, nullable: false, defaultValue: "");
            migrationBuilder.AddColumn<string>(name: "SocialUrl", table: "Restaurants", type: "nvarchar(300)", maxLength: 300, nullable: false, defaultValue: "");
            migrationBuilder.AddColumn<DateOnly>(name: "DailyDate", table: "Products", type: "date", nullable: true);
            migrationBuilder.AddColumn<int>(name: "DailyPortions", table: "Products", type: "int", nullable: true);

            migrationBuilder.CreateTable(
                name: "GroupOrders",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: false),
                    RestaurantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    HostUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    IsClosed = table.Column<bool>(type: "bit", nullable: false),
                    ExpiresAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GroupOrders", x => x.Id);
                    table.ForeignKey("FK_GroupOrders_Restaurants_RestaurantId", x => x.RestaurantId, "Restaurants", "Id", onDelete: ReferentialAction.Cascade);
                    table.ForeignKey("FK_GroupOrders_Users_HostUserId", x => x.HostUserId, "Users", "Id", onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "GroupOrderItems",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    GroupOrderId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    MemberName = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: false),
                    ProductId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Quantity = table.Column<int>(type: "int", nullable: false),
                    OptionIds = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    Note = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GroupOrderItems", x => x.Id);
                    table.ForeignKey("FK_GroupOrderItems_GroupOrders_GroupOrderId", x => x.GroupOrderId, "GroupOrders", "Id", onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "BanquetRequests",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CustomerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    AreaId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EventDate = table.Column<DateOnly>(type: "date", nullable: false),
                    People = table.Column<int>(type: "int", nullable: false),
                    Budget = table.Column<decimal>(type: "decimal(12,2)", precision: 12, scale: 2, nullable: true),
                    Details = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    ContactPhone = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BanquetRequests", x => x.Id);
                    table.ForeignKey("FK_BanquetRequests_DeliveryAreas_AreaId", x => x.AreaId, "DeliveryAreas", "Id", onDelete: ReferentialAction.Restrict);
                    table.ForeignKey("FK_BanquetRequests_Users_CustomerId", x => x.CustomerId, "Users", "Id", onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "BanquetQuotes",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RestaurantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Price = table.Column<decimal>(type: "decimal(12,2)", precision: 12, scale: 2, nullable: false),
                    Note = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BanquetQuotes", x => x.Id);
                    table.ForeignKey("FK_BanquetQuotes_BanquetRequests_RequestId", x => x.RequestId, "BanquetRequests", "Id", onDelete: ReferentialAction.Cascade);
                    table.ForeignKey("FK_BanquetQuotes_Restaurants_RestaurantId", x => x.RestaurantId, "Restaurants", "Id", onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex("IX_GroupOrders_Code", "GroupOrders", "Code", unique: true);
            migrationBuilder.CreateIndex("IX_GroupOrders_HostUserId_RestaurantId", "GroupOrders", new[] { "HostUserId", "RestaurantId" });
            migrationBuilder.CreateIndex("IX_GroupOrders_RestaurantId", "GroupOrders", "RestaurantId");
            migrationBuilder.CreateIndex("IX_GroupOrderItems_GroupOrderId", "GroupOrderItems", "GroupOrderId");
            migrationBuilder.CreateIndex("IX_BanquetRequests_AreaId", "BanquetRequests", "AreaId");
            migrationBuilder.CreateIndex("IX_BanquetRequests_CustomerId_CreatedAtUtc", "BanquetRequests", new[] { "CustomerId", "CreatedAtUtc" });
            migrationBuilder.CreateIndex("IX_BanquetRequests_Status_EventDate", "BanquetRequests", new[] { "Status", "EventDate" });
            migrationBuilder.CreateIndex("IX_BanquetQuotes_RequestId_RestaurantId", "BanquetQuotes", new[] { "RequestId", "RestaurantId" }, unique: true);
            migrationBuilder.CreateIndex("IX_BanquetQuotes_RestaurantId", "BanquetQuotes", "RestaurantId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable("BanquetQuotes");
            migrationBuilder.DropTable("BanquetRequests");
            migrationBuilder.DropTable("GroupOrderItems");
            migrationBuilder.DropTable("GroupOrders");
            migrationBuilder.DropColumn("Story", "Restaurants");
            migrationBuilder.DropColumn("SocialUrl", "Restaurants");
            migrationBuilder.DropColumn("DailyDate", "Products");
            migrationBuilder.DropColumn("DailyPortions", "Products");
        }
    }
}
