using Lamma.Api.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Lamma.Api.Migrations
{
    /// <inheritdoc />
    [DbContext(typeof(LammaDbContext))]
    [Migration("20261129150000_AddStoreTypes")]
    public partial class AddStoreTypes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(name: "StoreType", table: "Restaurants", type: "nvarchar(20)", maxLength: 20, nullable: false, defaultValue: "Restaurant");
            migrationBuilder.AddColumn<string>(name: "StoreType", table: "RestaurantApplications", type: "nvarchar(20)", maxLength: 20, nullable: false, defaultValue: "Restaurant");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "StoreType", table: "Restaurants");
            migrationBuilder.DropColumn(name: "StoreType", table: "RestaurantApplications");
        }
    }
}
